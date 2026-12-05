// 데이터 질의 에이전트: 규칙으로 조건 확정 → LLM이 빈칸 채움 → query_data 실행 → 근거와 함께 답변
import { DS, addDays } from '../data.js';
import { esc, num } from '../grid.js';
import { prepare, normalize, runQuery, describe, DATASETS, GROUPS, METRICS } from './query.js';
import { period, hints, merge } from './rules.js';
import { SpecCache, cacheKey, idbStore } from './spec-cache.js';
import { MutationQueue } from './mutation-queue.js';

const LLM_KEY = 'gapcoding-wms:llm';
const LLM_TIMEOUT = Number(new URLSearchParams(location.search).get('llmtimeout')) || 90000;
const Q = new URLSearchParams(location.search);
const CLOUD_URL = Q.get('cloud');   // 클라우드 LLM 해석 엔드포인트: POST {question, cond, need, today} → {args}
const CLOUD_TIMEOUT = Number(Q.get('cloudtimeout')) || 15000;
const FOLLOW_RE = /(그날|그 날|그 달|그달|그 품목|그 부품|그 공급처|그 거래처|그 납품처|그 운송사|그 분류|그 창고|그때|거기)/;

export class Agent {
  constructor(app, nl) {
    this.app = app;
    this.nl = nl;
    this.llm = { state: 'off' };
    this.last = null;
    this.seq = 0;
    this.pending = {};
    this.cache = new SpecCache();
    this.queue = new MutationQueue();
    this.forcedOffline = Q.get('offline') === '1';
    this.held = [];   // 오프라인에서 보류한 질의 (연결 복구 후 처리)
    idbStore.get('state').then(v => { if (v) { this.cache.load(v.cache); this.queue.load(v.queue); } }).catch(() => {});
    if (typeof window !== 'undefined') {
      window.addEventListener('online', () => this.onReconnect());
      window.addEventListener('offline', () => this.paintNet());
    }
  }

  // 클라우드 연결 상태: 브라우저 온라인이고, 실험용 강제 단절이 아니고, 엔드포인트가 설정된 경우
  get offline() { return this.forcedOffline || (typeof navigator !== 'undefined' && navigator.onLine === false); }
  get cloudReady() { return !!CLOUD_URL && !this.offline; }
  save() { clearTimeout(this._saveT); this._saveT = setTimeout(() => idbStore.set('state', { cache: this.cache.toJSON(), queue: this.queue.toJSON() }).catch(() => {}), 500); }

  setOffline(v) { const was = this.offline; this.forcedOffline = v; this.paintNet(); if (was && !this.offline) this.onReconnect(); }
  paintNet() {
    const b = this.el && this.el.querySelector('#netBtn');
    if (b) b.textContent = this.offline ? '클라우드 단절 (캐시 모드)' : CLOUD_URL ? '클라우드 연결됨' : '클라우드 미설정';
  }

  // 연결 복구: 보류한 질의를 다시 처리하고, 대기열의 쓰기 명령은 하나씩 확인을 받아 실행한다
  onReconnect() {
    this.paintNet();
    const held = this.held.splice(0);
    for (const info of held) this.run(info);
    const items = this.queue.pending();
    if (items.length) this.nl.card(`<b>연결 복구</b><span>오프라인 동안 대기열에 넣은 명령 ${items.length}건을 다시 확인합니다.</span>`);
    for (const it of items) { it.state = 'replayed'; this.nl.execute(it.intent, { text: it.text, slots: it.slots, spans: [], ms: 0, replay: true }); }
    this.save();
  }

  // nl.execute의 확인 단계에서 오프라인이면 실행 대신 대기열에 넣는다
  enqueueMutation(intent, info) {
    const it = this.queue.enqueue({ intent, slots: info.slots, text: info.text });
    this.save();
    return it;
  }

  askCloud(question, cond, need) {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), CLOUD_TIMEOUT);
    return fetch(CLOUD_URL, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ question, cond, need, today: DS.today }), signal: ctl.signal })
      .then(r => { if (!r.ok) throw new Error('클라우드 응답 ' + r.status); return r.json(); })
      .then(j => this.pick(j.args || j, need))
      .finally(() => clearTimeout(timer));
  }

  // NL 바에 LLM 상태 표시와 켜기 버튼을 붙인다
  mount(el) {
    this.el = el;
    el.innerHTML = `<span class="dot" id="llmDot"></span><span id="llmState">LLM 에이전트 꺼짐</span><button class="btn sm" id="llmBtn" type="button">켜기 (약 500MB)</button>`;
    el.insertAdjacentHTML('beforeend', `<button class="btn sm line" id="netBtn" type="button" title="실험용: 클라우드 단절을 흉내 냅니다"></button>`);
    el.querySelector('#netBtn').onclick = () => this.setOffline(!this.forcedOffline);
    this.paintNet();
    el.querySelector('#llmBtn').onclick = () => this.startLLM();
    let saved = null;
    try { saved = localStorage.getItem(LLM_KEY); } catch (e) { saved = null; }
    if (saved === 'on') this.startLLM();
  }

  setLLM(state, text, kind) {
    this.llm.state = state;
    this.el.querySelector('#llmDot').className = 'dot ' + (kind || '');
    this.el.querySelector('#llmState').textContent = text;
    this.el.querySelector('#llmBtn').style.display = state === 'off' || state === 'error' ? '' : 'none';
  }

  startLLM() {
    if (this.worker) return;
    if (!navigator.gpu) { this.setLLM('error', 'LLM 에이전트는 WebGPU가 필요합니다 (규칙 모드로 동작)', 'err'); return; }
    try { localStorage.setItem(LLM_KEY, 'on'); } catch (e) { /* 무시 */ }
    this.setLLM('loading', 'LLM 에이전트 준비 중', 'load');
    this.worker = new Worker(new URL('./llm.worker.js', import.meta.url), { type: 'module' });
    this.worker.onmessage = e => this.onWorker(e.data);
    this.worker.onerror = e => { this.setLLM('error', 'LLM 에이전트 오류: ' + (e.message || '워커 실행 실패'), 'err'); this.worker = null; };
    const q = new URLSearchParams(location.search);
    const host = q.get('llmhost');
    this.worker.postMessage({ type: 'init', host: host ? new URL(host, location.href).href : null, device: q.get('llmdevice'), dtype: q.get('llmdtype') });
  }

  onWorker(m) {
    if (m.type === 'progress') this.setLLM('loading', 'LLM 에이전트 내려받는 중 ' + Math.floor(m.done / m.total * 100) + '% (' + Math.round(m.total / 1048576) + 'MB, 최초 1회)', 'load');
    if (m.type === 'ready') { this.llm.info = m; this.setLLM('ready', 'LLM 에이전트 준비 완료 · Qwen3.5-0.8B · ' + (m.device === 'webgpu' ? 'WebGPU' : 'WASM(CPU)') + ' ' + m.dtype + ' · ' + (m.ms / 1000).toFixed(1) + '초', 'ok'); }
    if (m.type === 'filled') { const p = this.pending[m.id]; delete this.pending[m.id]; if (p) p.resolve(m); }
    if (m.type === 'error') {
      const p = this.pending[m.id];
      if (p) { delete this.pending[m.id]; p.reject(new Error(m.message)); }
      else { this.setLLM('error', 'LLM 에이전트 꺼짐: ' + m.message, 'err'); this.worker.terminate(); this.worker = null; try { localStorage.removeItem(LLM_KEY); } catch (e) { /* 무시 */ } }
    }
  }

  askLLM(question, cond, need) {
    const id = ++this.seq;
    return new Promise((resolve, reject) => {
      this.pending[id] = { resolve, reject };
      this.worker.postMessage({ type: 'fill', id, question, cond, need, today: DS.today });
      setTimeout(() => { if (this.pending[id]) { delete this.pending[id]; reject(new Error('응답 시간 ' + LLM_TIMEOUT / 1000 + '초 초과')); } }, LLM_TIMEOUT);
    });
  }

  isFollowUp(text) { return !!(this.last && FOLLOW_RE.test(text)); }
  isFollowUpText(text) { return FOLLOW_RE.test(text); }

  db() {
    if (!this._db || this._dbChanged !== DS.changed) {
      this._db = prepare({ inbound: DS.get('inbound'), outbound: DS.get('outbound'), shipments: DS.get('shipments'), inventory: DS.get('inventory'),
        items: DS.get('items'), vendors: DS.get('vendors'), customers: DS.get('customers'), carriers: DS.get('carriers') });
      this._dbChanged = DS.changed;
      const names = new Set([...DS.get('items'), ...DS.get('vendors'), ...DS.get('customers'), ...DS.get('carriers')].flatMap(x => [x.name, ...(x.aliases || [])]));
      if (this._names) { const added = [...names].filter(n => !this._names.has(n)); if (added.length && this.cache.invalidateNames(added)) this.save(); }
      this._names = names;
    }
    return this._db;
  }

  // info: nl.run이 만든 { text, slots, spans, ms, top, margin }
  async run(info) {
    const t0 = performance.now();
    const text = info.text;
    const s = info.slots;
    const steps = [];
    const follow = this.isFollowUp(text) ? this.last : null;

    // 1. 규칙으로 조건 확정
    const hintText = (info.spans || []).filter(sp => ['item', 'vendor', 'customer', 'carrier'].includes(sp.type)).sort((a, b) => b.start - a.start).reduce((t, sp) => t.slice(0, sp.start) + '◇' + t.slice(sp.end), text);
    const h = hints(hintText);
    const ctx = {};
    const per = period(text, DS.today, s.date);
    if (per) { ctx.from = per.from; ctx.to = per.to; }
    const names = { vendor: s.vendor && DS.vendor[s.vendor].name, customer: s.customer && DS.customer[s.customer].name, item: s.item && DS.item[s.item].name, carrier: s.carrier && DS.carrier[s.carrier].name };
    for (const k in names) if (names[k]) ctx[k] = names[k];
    if (follow) this.applyFollow(follow, ctx, h, text, steps);
    if (!ctx.from && !follow) { ctx.from = addDays(DS.today, -90); ctx.to = DS.today; ctx.defaultPeriod = true; }
    const fixed = Object.assign({}, h, ctx);
    delete fixed.defaultPeriod;
    steps.push({ who: '규칙', what: '조건 확정', detail: this.fmtSpec(fixed) + (ctx.defaultPeriod ? ' (기간 언급 없음: 최근 3개월 적용)' : '') });

    // 2. 빈칸이 있으면 해석 캐시 → 클라우드 LLM → 로컬 LLM 순으로 채운다 (Stale-While-Revalidate)
    const need = ['dataset', 'group_by', 'metric'].filter(k => h[k] === undefined);
    let llmArgs = null;
    if (need.length) {
      const cond = [ctx.from ? '기간: ' + ctx.from + ' ~ ' + ctx.to : '기간: 현재 시점', ctx.vendor && '공급처: ' + ctx.vendor, ctx.customer && '납품처: ' + ctx.customer, ctx.item && '품목: ' + ctx.item, ctx.carrier && '운송사: ' + ctx.carrier].filter(Boolean).join(' / ');
      const key = cacheKey(info.masked || text, per && per.label);
      let vec = null, look = { decision: 'miss' };
      try { vec = (await this.nl.embed(key)).vectors[0]; look = this.cache.lookup(vec, need); } catch (e) { /* 임베딩 실패 시 캐시 건너뜀 */ }
      if (look.decision === 'hit') {
        llmArgs = look.fields;
        steps.push({ who: '캐시', what: '해석 재사용', detail: this.fmtSpec(look.fields), meta: '유사도 ' + look.score.toFixed(3) + (this.offline ? ' · 오프라인' : '') });
        if (this.cloudReady) this.revalidate(look.entry, text, cond, need);
      } else if (this.cloudReady) {
        try {
          const t1 = performance.now();
          llmArgs = await this.askCloud(text, cond, need);
          if (vec) { this.cache.put(key, vec, llmArgs, 'cloud'); this.save(); }
          steps.push({ who: '클라우드 LLM', what: '빈칸 채움', detail: this.fmtSpec(llmArgs) || '유효한 값 없음', meta: ((performance.now() - t1) / 1000).toFixed(1) + '초 · 캐시에 저장' });
        } catch (e) {
          steps.push({ who: '클라우드 LLM', what: '실패', detail: e.message });
        }
      }
      if (!llmArgs && this.llm.state === 'ready') {
        this.nl.card(`<b>에이전트</b><span>LLM이 질의를 구성하는 중입니다 (빈칸: ${need.map(k => this.fieldLabel(k)).join(', ')})</span>`);
        try {
          const r = await this.askLLM(text, cond, need);
          llmArgs = this.pick(r.args, need);
          if (vec && Object.keys(llmArgs).length === need.length) { this.cache.put(key, vec, llmArgs, 'local'); this.save(); }
          steps.push({ who: 'LLM', what: '빈칸 채움', detail: Object.keys(llmArgs).length ? this.fmtSpec(llmArgs) + (Object.keys(llmArgs).length < need.length ? ' (나머지는 기본값)' : '') : '유효한 값이 없어 기본값 사용', meta: r.tokens + '토큰 · ' + (r.ms / 1000).toFixed(1) + '초' });
        } catch (e) {
          steps.push({ who: 'LLM', what: '실패', detail: e.message + ', 기본값 사용' });
        }
      }
      if (!llmArgs && this.offline && CLOUD_URL) {
        // 오프라인에서 확신할 근거가 없으면 추측하지 않고 보류한다
        this.held.push(info);
        this.nl.card(`<b>에이전트</b><span>클라우드 연결이 끊겨 이 질문은 해석할 근거가 부족합니다${look.decision === 'grey' ? ' (가장 비슷한 저장 해석 유사도 ' + look.score.toFixed(3) + ')' : ''}. 연결이 복구되면 자동으로 처리합니다.</span>`, true);
        return;
      }
      if (!llmArgs) steps.push({ who: '기본값', what: '빈칸 채움', detail: need.map(k => this.fieldLabel(k)).join(', ') + ' → 기본값 (해석 캐시·LLM 모두 사용할 수 없음)' });
    }
    const defaults = { dataset: follow ? follow.spec.dataset : 'inbound', group_by: 'none', metric: 'count' };
    const spec0 = merge(Object.assign({}, defaults, follow && follow.carry, llmArgs || {}), h);
    const { spec } = normalize(spec0, ctx);

    // 3. 질의 실행
    const res = runQuery(this.db(), spec);
    steps.push({ who: '도구', what: 'query_data 실행', detail: this.fmtSpec(spec), meta: res.records.toLocaleString('ko-KR') + '건 집계' });

    // 4. 답변 (숫자는 실행 결과에서만 가져온다)
    const answer = describe(this.db(), res);
    steps.push({ who: '에이전트', what: '답변 작성', detail: '실행 결과 기반' });
    this.last = { spec, res, text };
    this.render(info, answer, res, steps, Math.round(performance.now() - t0) + info.ms);
  }

  // 캐시로 먼저 답한 뒤 클라우드 LLM으로 다시 해석해 비교한다. 다르면 캐시를 고치고 알린다.
  revalidate(entry, text, cond, need) {
    this.askCloud(text, cond, need).then(fresh => {
      const r = this.cache.revalidate(entry, fresh, need);
      this.save();
      if (!r.agree) this.nl.card(`<b>해석 재검증</b><span>"${esc(text)}"의 해석이 클라우드 LLM과 달라 저장 해석을 고쳤습니다 (${r.diff.map(k => this.fieldLabel(k)).join(', ')}). 다시 물으면 고친 해석으로 답합니다.</span>`, true);
    }).catch(() => { /* 재검증 실패는 다음 기회에 */ });
  }

  // 후속 질문: 직전 결과의 1위 항목을 조건으로 이어받는다
  applyFollow(last, ctx, h, text, steps) {
    const top = last.res.rows[0];
    const g = last.spec.group_by;
    if (!top) return;
    if (g === 'date') { ctx.from = top.key; ctx.to = top.key; }
    else if (g === 'month') {
      const [y, mo] = top.key.split('-').map(Number);
      ctx.from = top.key + '-01';
      ctx.to = top.key + '-' + String(new Date(y, mo, 0).getDate()).padStart(2, '0');
    }
    else {
      if (last.spec.from) { ctx.from = last.spec.from; ctx.to = last.spec.to; }
      if (g === 'vendor') ctx.vendor = top.label;
      if (g === 'customer') ctx.customer = top.label;
      if (g === 'item') ctx.item = top.label;
      if (g === 'carrier') ctx.carrier = top.label;
      if (g === 'category') ctx.category = top.key;
      if (g === 'warehouse') ctx.warehouse = top.key;
    }
    for (const k of ['vendor', 'customer', 'item', 'carrier', 'category', 'warehouse']) if (last.spec[k] && !ctx[k]) ctx[k] = last.spec[k];
    if (!h.dataset) h.dataset = last.spec.dataset;
    if (!h.metric) h.metric = last.spec.metric;
    steps.push({ who: '규칙', what: '앞 질문 이어받기', detail: '"' + last.text + '"의 결과 ' + top.label + ' 기준' });
  }

  pick(o, keys) { const r = {}; for (const k of keys) if (o && o[k] !== undefined && o[k] !== '') r[k] = o[k]; return r; }
  fieldLabel(k) { return { dataset: '데이터', group_by: '묶음 기준', metric: '집계 기준', sort: '정렬', limit: '개수' }[k] || k; }

  fmtSpec(s) {
    const out = [];
    if (s.dataset) out.push('데이터=' + DATASETS[s.dataset].label);
    if (s.from) out.push('기간=' + s.from + '~' + s.to);
    if (s.group_by) out.push('묶음=' + GROUPS[s.group_by]);
    if (s.metric) out.push('집계=' + METRICS[s.metric]);
    if (s.sort) out.push('정렬=' + (s.sort === 'desc' ? '많은 순' : '적은 순'));
    if (s.limit) out.push('개수=' + s.limit);
    for (const k of ['vendor', 'customer', 'item', 'carrier', 'category', 'status']) if (s[k]) out.push(k === 'status' ? '상태=' + s[k] : s[k]);
    if (s.warehouse) out.push(s.warehouse + '창고');
    return out.join(', ');
  }

  render(info, answer, res, steps, ms) {
    const s = res.spec;
    const unit = s.metric === 'count' ? '건' : s.metric === 'sum_amount' ? '원' : '';
    const rows = s.group_by === 'none' ? [] : res.rows.slice(0, 10);
    const max = Math.max(1, ...rows.map(r => r.value));
    const table = rows.length ? `<table class="g agent-table"><thead><tr><th>순번</th><th>${esc(GROUPS[s.group_by])}</th><th>${esc(METRICS[s.metric])}</th><th class="no-print"></th></tr></thead><tbody>${rows.map((r, i) =>
      `<tr><td class="c">${i + 1}</td><td>${esc(r.label)}</td><td class="r">${num(r.value)}${unit}</td><td class="bar-cell no-print"><span class="bar" style="width:${Math.max(2, Math.round(r.value / max * 100))}%"></span></td></tr>`).join('')}</tbody></table>` +
      (res.rows.length > 10 ? `<div class="agent-more">외 ${res.rows.length - 10}개 (엑셀로 전체 확인)</div>` : '') : '';
    const trace = `<ol class="trace">${steps.map(st => `<li><b>${esc(st.who)}</b> ${esc(st.what)}: ${esc(st.detail)}${st.meta ? ' <span class="nl-stat">(' + esc(st.meta) + ')</span>' : ''}</li>`).join('')}</ol>`;
    const head = info.gate ? (this.isFollowUpText(info.text) ? '후속 질문 · ' : '분석 표현 감지 · ') : info.top ? `유사도 ${info.top.score.toFixed(3)} · 마진 ${info.margin.toFixed(3)} · ` : '';
    const el = this.nl.card(`<div class="agent-card"><div class="agent-head"><b>에이전트 답변</b><span class="nl-intent">data.query</span><span class="nl-stat">${head}${(ms / 1000).toFixed(1)}초</span></div>
<div class="agent-answer">${esc(answer)}</div>${table}
<details class="agent-trace"><summary>처리 과정 ${steps.length}단계</summary>${trace}</details>
<div class="btns"><button class="btn sm line" data-a="screen">근거 화면 열기</button><button class="btn sm" data-a="excel">결과 엑셀로 받기</button></div></div>`);
    el.querySelector('[data-a="screen"]').onclick = () => this.openEvidence(res);
    el.querySelector('[data-a="excel"]').onclick = () => this.exportResult(res);
  }

  openEvidence(res) {
    const s = res.spec;
    const id = s => s && (DS.get('vendors').concat(DS.get('customers')).find(x => x.name === s) || {}).code;
    const itemCode = s.item && (DS.get('items').find(x => x.name === s.item || x.aliases.includes(s.item)) || {}).code;
    let from = s.from, to = s.to;
    const top = res.rows[0];
    if (top && s.group_by === 'date' && s.limit === 1) { from = top.key; to = top.key; }
    if (s.dataset === 'inbound') this.app.open('inbound.result', { from, to, vendor: id(s.vendor) || (s.group_by === 'vendor' && top && s.limit === 1 ? top.key : '') || '', item: itemCode || '' }, { reset: true });
    else if (s.dataset === 'outbound') this.app.open('outbound.list', { from, to, customer: id(s.customer) || (s.group_by === 'customer' && top && s.limit === 1 ? top.key : '') || '', item: itemCode || '', status: '' }, { reset: true });
    else if (s.dataset === 'shipments') this.app.open('ship.track', { from, to, waybill: '', customer: id(s.customer) || '', carrier: (s.group_by === 'carrier' && top && s.limit === 1 ? top.key : '') || '', status: s.status || '' }, { reset: true });
    else this.app.open('stock.list', { item: itemCode || '' }, { reset: true });
  }

  exportResult(res) {
    const s = res.spec;
    const aoa = [[DS.get('company').name + ' 에이전트 질의 결과'], ['질문: ' + (this.last ? this.last.text : '')], ['조건: ' + this.fmtSpec(s)], [],
      [GROUPS[s.group_by], METRICS[s.metric]], ...res.rows.map(r => [r.label, r.value])];
    const ws = XLSX.utils.aoa_to_sheet(aoa);
    ws['!cols'] = [{ wch: 24 }, { wch: 16 }];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, '질의 결과');
    const fname = 'WMS-AG_질의결과_' + DS.today.replace(/-/g, '') + '.xlsx';
    XLSX.writeFile(wb, fname);
    this.app.toast(fname + ' 다운로드 (' + res.rows.length + '행)');
  }
}
