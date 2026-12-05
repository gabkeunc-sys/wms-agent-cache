// 자연어 명령 계층: 슬롯 추출 → 임베딩 판정 → 기존 화면·업무 함수 호출
import { DS, addDays } from '../data.js';
import { esc, num } from '../grid.js';
import { buildDict, extract, detectModifier, stripModifier, slotLabel } from './slots.js';
import * as OPS from '../ops.js';
import { Agent } from '../agent/agent.js';
import { isAnalytic } from '../agent/rules.js';

export const THRESHOLD = 0.75;   // 최고 유사도 하한 (측정값 기준)
export const MARGIN = 0.02;      // 1위와 2위 차이 하한

const IN_STATUS = ['검수중', '입고완료', '부분입고'];
const OUT_STATUS = ['피킹중', '검수완료', '출고완료', '취소'];
const SHIP_STATUS = ['집하', '간선이동', '배송중', '배송완료', '지연'];
const pick = (v, list) => (v && list.includes(v)) ? v : '';

export class NL {
  constructor(app) {
    this.app = app;
    this.ready = false;
    this.queue = null;
    this.seq = 0;
    this.pending = {};
  }

  async mount(el) {
    this.el = el;
    el.innerHTML = `
<form class="nl-row" id="nlForm" autocomplete="off">
  <label class="nl-tag" for="nlInput">자연어 명령</label>
  <input id="nlInput" list="nlList" placeholder="업무를 문장으로 입력하십시오. 예) 한빛정비에 와이퍼 30개 출고 지시">
  <datalist id="nlList"></datalist>
  <button class="btn pri" type="submit" style="height:32px;padding:0 18px">실행</button>
  <span class="nl-status"><span class="dot load" id="nlDot"></span><span id="nlState">임베딩 모델 준비 중</span></span>
  <span class="nl-status" id="llmBox"></span>
</form>
<div class="chips" id="nlChips"></div>
<div id="nlResult"></div>`;
    el.querySelector('#nlForm').onsubmit = e => { e.preventDefault(); this.run(el.querySelector('#nlInput').value); };
    const [cat, bank] = await Promise.all([fetch('data/nl/intents.json').then(r => r.json()), fetch('data/nl/intent_bank.json').then(r => r.json())]);
    // 예시 명령의 번호를 오늘 날짜 번호로 맞춘다
    const base = (DS.get('company').baseDate || '').slice(2).replace(/-/g, '');
    const cur = DS.today.slice(2).replace(/-/g, '');
    cat.intents.forEach(i => { i.demo = i.demo.map(d => d.replace(new RegExp('(OB|IN)' + base, 'g'), '$1' + cur)); });
    this.catalog = cat;
    this.byId = Object.fromEntries(cat.intents.map(i => [i.id, i]));
    this.bank = bank.intents.map(i => ({ id: i.id, vectors: i.vectors.map(v => Float32Array.from(v)) }));
    this.dict = buildDict({ items: DS.get('items'), vendors: DS.get('vendors'), customers: DS.get('customers'), carriers: DS.get('carriers') });
    const demos = cat.intents.flatMap(i => i.demo);
    el.querySelector('#nlList').innerHTML = demos.map(d => `<option value="${esc(d)}">`).join('');
    const featured = ['최근 3개월 동안 입고가 가장 많았던 날은?', '그날 공급처별 입고 수량', '이번 달 출고 수량 상위 5개 품목', '한빛정비에 와이퍼 30개 출고 지시', '지연된 배송 있어?', 'A창고 브레이크패드 재고 얼마야', '무엇을 할 수 있어?'];
    el.querySelector('#nlChips').innerHTML = '<span class="lbl">예시 명령</span>' + featured.map(t => `<button class="chip" data-cmd="${esc(t)}">${esc(t)}</button>`).join('');
    el.querySelectorAll('[data-cmd]').forEach(b => b.onclick = () => this.run(b.dataset.cmd));
    this.agent = new Agent(this.app, this);
    this.agent.mount(el.querySelector('#llmBox'));
    if (this.app.active === 'sys.help') this.app.refresh();
    this.startWorker();
  }

  startWorker() {
    this.worker = new Worker(new URL('./embed.worker.js', import.meta.url), { type: 'module' });
    this.worker.onmessage = e => this.onWorker(e.data);
    this.worker.onerror = e => this.setState('err', '임베딩 모델 오류: ' + (e.message || '워커 실행 실패'));
    this.worker.postMessage({ type: 'init' });
  }

  setState(kind, text) {
    const d = this.el.querySelector('#nlDot');
    d.className = 'dot ' + kind;
    this.el.querySelector('#nlState').textContent = text;
  }

  onWorker(m) {
    if (m.type === 'progress') this.setState('load', '임베딩 모델 내려받는 중 ' + Math.floor(m.done / m.total * 100) + '% (' + (m.total / 1048576).toFixed(0) + 'MB, 최초 1회)');
    if (m.type === 'ready') {
      this.ready = true;
      this.backend = m.backend;
      this.setState('ok', '임베딩 모델 준비 완료 · 브라우저 로컬 실행(' + m.backend + ') · ' + (m.fromCache ? '캐시 로드 ' : '로드 ') + (m.ms / 1000).toFixed(1) + '초');
      if (this.queue) { const q = this.queue; this.queue = null; this.run(q); }
    }
    if (m.type === 'vectors') { const p = this.pending[m.id]; delete this.pending[m.id]; if (p) p.resolve(m); }
    if (m.type === 'error') {
      const p = this.pending[m.id];
      if (p) { delete this.pending[m.id]; p.reject(new Error(m.message)); }
      else this.setState('err', '임베딩 모델 오류: ' + m.message);
    }
  }

  embed(text) {
    const id = ++this.seq;
    return new Promise((resolve, reject) => {
      this.pending[id] = { resolve, reject };
      this.worker.postMessage({ type: 'embed', id, texts: [text] });
    });
  }

  rank(vec) {
    const dot = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * b[i]; return s; };
    return this.bank.map(it => {
      let best = -1;
      for (const v of it.vectors) { const s = dot(vec, v); if (s > best) best = s; }
      return { id: it.id, score: best };
    }).sort((a, b) => b.score - a.score);
  }

  async run(text) {
    text = (text || '').trim();
    if (!text) return;
    const now = Date.now();
    if (this.lastRun && this.lastRun.text === text && now - this.lastRun.at < 700) return;
    this.lastRun = { text, at: now };
    this.el.querySelector('#nlInput').value = text;
    if (!this.ready) { this.queue = text; this.card('<b>명령 대기</b><span>임베딩 모델 준비가 끝나면 바로 실행합니다.</span>'); return; }
    const t0 = performance.now();
    const today = DS.today;
    const { slots, masked, spans } = extract(text, this.dict, today);
    const mod = detectModifier(text);
    const body = mod ? stripModifier(masked) : masked;
    let ranked = null, res = null;
    if (body.length > 1) { res = await this.embed(body); ranked = this.rank(res.vectors[0]); }
    const ms = Math.round(performance.now() - t0);
    const info = { text, masked: body, slots, spans, ranked, ms };
    this.last = info;
    if (mod) return this.doModifier(mod, info);
    if (this.agent.isFollowUp(text) || isAnalytic(text)) { info.gate = true; return this.agent.run(info); }
    if (!ranked) { this.card('<b>명령 해석</b><span>문장이 너무 짧습니다. 업무를 문장으로 입력하십시오.</span>', true); return; }
    const top = ranked[0], second = ranked[1];
    info.top = top; info.margin = top.score - second.score;
    if (top.score >= THRESHOLD && info.margin >= MARGIN) return this.execute(top.id, info);
    this.ambiguous(info);
  }

  slotChips(slots) {
    const L = slots._labels || {};
    const out = Object.keys(L).map(k => `<span class="slot"><i>${esc(slotLabel(k))}</i>${esc(L[k])}</span>`);
    if (slots.status) out.push(`<span class="slot"><i>상태</i>${esc(slots.status)}</span>`);
    if (slots.txType) out.push(`<span class="slot"><i>수불유형</i>${esc(slots.txType)}</span>`);
    if (slots.qty === undefined && slots._bareNum !== undefined) out.push(`<span class="slot"><i>수량 후보</i>${num(slots._bareNum)}</span>`);
    return out.join('');
  }

  head(info, id, extra = '') {
    const it = this.byId[id];
    const sc = info.top && info.top.id === id ? `<span class="nl-stat">유사도 ${info.top.score.toFixed(3)} · 마진 ${info.margin.toFixed(3)} · ${info.ms}ms</span>` : (info.forced ? '<span class="nl-stat">사용자 선택</span>' : `<span class="nl-stat">${info.ms}ms</span>`);
    return `<b>명령 해석</b><span>${esc(it.label)}</span><span class="nl-intent">${esc(id)}</span>${sc}${this.slotChips(info.slots)}${extra}`;
  }

  card(html, warn) {
    const r = this.el.querySelector('#nlResult');
    r.innerHTML = `<div class="nl-result${warn ? ' warn' : ''}" role="status">${html}<button class="nl-close" aria-label="해석 결과 닫기">×</button></div>`;
    r.querySelector('.nl-close').onclick = () => { r.innerHTML = ''; };
    return r.firstElementChild;
  }

  ambiguous(info) {
    const cands = info.ranked.slice(0, 3);
    const low = info.ranked[0].score < 0.70;
    const msg = low ? '물류 업무 명령으로 해석하지 못했습니다. 가까운 업무' : '원하는 업무를 선택하십시오';
    const el = this.card(`<b>명령 해석</b><span>판단 보류 (유사도 ${info.ranked[0].score.toFixed(3)} · 마진 ${(info.ranked[0].score - info.ranked[1].score).toFixed(3)})</span>${this.slotChips(info.slots)}<span>${msg}</span>` +
      cands.map(c => `<button class="btn sm line" data-pick="${c.id}">${esc(this.byId[c.id].label)} ${c.score.toFixed(2)}</button>`).join(''), true);
    el.querySelectorAll('[data-pick]').forEach(b => b.onclick = () => { info.forced = true; info.top = null; this.execute(b.dataset.pick, info); });
  }

  // 엑셀·인쇄: 나머지 문장으로 대상 화면을 고르고, 없으면 현재 화면에 적용
  doModifier(mod, info) {
    const label = mod === 'excel' ? '엑셀 다운로드' : '인쇄';
    let target = null;
    if (info.ranked) {
      const t = info.ranked[0];
      const it = this.byId[t.id];
      if (t.score >= THRESHOLD && it.screen && !it.confirm && !it.keyword) target = t;
    }
    const app = this.app;
    if (target) {
      const plan = this.plan(target.id, info.slots, info.text);
      if (plan.kind === 'open') app.open(plan.screen, plan.params, { reset: true });
    }
    const sc = app.handle && app.handle.exportData;
    const where = target ? this.byId[target.id].label + ' (유사도 ' + target.score.toFixed(3) + ')' : '현재 화면';
    if (!sc) { this.card(`<b>명령 해석</b><span>${label}</span><span class="nl-intent">${mod === 'excel' ? 'export.excel' : 'print.current'}</span><span>대상: ${esc(where)}</span><span>이 화면에는 내려받을 목록이 없습니다.</span>`, true); return; }
    this.card(`<b>명령 해석</b><span>${label}</span><span class="nl-intent">${mod === 'excel' ? 'export.excel' : 'print.current'}</span><span class="nl-stat">${info.ms}ms</span>${this.slotChips(info.slots)}<span>대상: ${esc(where)}</span>`);
    setTimeout(() => { if (mod === 'excel') app.exportExcel(); else app.print(); }, 50);
  }

  execute(id, info) {
    if (id === 'data.query') return this.agent.run(info);
    const p = this.plan(id, info.slots, info.text);
    const app = this.app;
    if (p.kind === 'open') {
      app.open(p.screen, p.params, { reset: true });
      this.card(this.head(info, id, `<span style="color:var(--blue);font-weight:500">${esc(p.note || '화면을 열고 조회조건을 적용했습니다')}</span>`));
      return;
    }
    if (p.kind === 'form') {
      app.open(p.screen, p.params, { reset: true });
      this.card(this.head(info, id, `<span style="font-weight:500">${esc(p.note)}</span>`), true);
      return;
    }
    if (p.kind === 'confirm') {
      const el = this.card(this.head(info, id, `<span style="font-weight:500">${esc(p.question)}</span><button class="btn sm pri" data-ok>확인</button><button class="btn sm" data-no>취소</button>`));
      el.querySelector('[data-ok]').onclick = () => {
        if (this.agent.offline && !info.replay) {
          const it = this.agent.enqueueMutation(id, info);
          this.card(this.head(info, id, `<span style="font-weight:500">서버 연결이 끊겨 대기열에 넣었습니다 (${this.agent.queue.pending().length}건 대기, 연결 복구 후 다시 확인). 번호 ${it.id}</span>`), true);
          return;
        }
        const res = app.result(p.exec());
        if (res.ok && p.after) p.after(res);
        this.card(this.head(info, id, `<span style="color:${res.ok ? 'var(--blue)' : 'var(--warn-fg)'};font-weight:500">${esc(res.msg)}</span>`), !res.ok);
      };
      el.querySelector('[data-no]').onclick = () => this.card(this.head(info, id, '<span>실행을 취소했습니다.</span>'));
      if (p.preview) app.open(p.preview.screen, p.preview.params, { reset: true });
      return;
    }
    if (p.kind === 'info') {
      if (p.screen) app.open(p.screen, p.params || {}, { reset: true });
      this.card(this.head(info, id, `<span style="font-weight:500">${esc(p.note)}</span>`), true);
    }
  }

  // 의도 + 슬롯 → 실행 계획
  plan(id, s, text) {
    const T = DS.today;
    const d = s.date;
    const app = this.app;
    const qty = s.qty !== undefined ? s.qty : s._bareNum;
    const open = (screen, params, note) => ({ kind: 'open', screen, params, note });
    switch (id) {
      case 'dashboard.open': return open('dashboard', {});
      case 'inbound.plan': return open('inbound.plan', { from: d ? d.from : T, to: d ? d.to : addDays(T, 7), vendor: s.vendor || '', item: s.item || '', status: pick(s.status, IN_STATUS) });
      case 'inbound.result': return open('inbound.result', { from: d ? d.from : addDays(T, -7), to: d ? d.to : T, vendor: s.vendor || '', item: s.item || '' });
      case 'inbound.reg': {
        const it = DS.item[s.item];
        const vendor = s.vendor || (it ? it.vendor : '');
        const planDate = d ? d.from : addDays(T, vendor ? DS.vendor[vendor].leadDays : 1);
        const params = { vendor, item: s.item || '', qty: qty ? String(qty) : '', planDate, remark: '자연어 명령 등록' };
        const miss = [!it && '품목', !qty && '수량'].filter(Boolean);
        if (miss.length) return { kind: 'form', screen: 'inbound.reg', params, note: miss.join('·') + '이(가) 문장에 없어 등록 화면을 채운 상태로 열었습니다. 나머지를 입력하고 등록을 누르십시오.' };
        return { kind: 'confirm', question: `${DS.vendor[vendor].name} / ${it.name} ${num(qty)} ${it.unit} / 입고예정일 ${planDate} 로 입고예정을 등록합니까?`,
          exec: () => OPS.registerInbound({ vendor, item: it.code, qty, planDate, remark: '자연어 명령 등록' }),
          after: res => { app.lastRef = res.ref; app.open('inbound.plan', { from: planDate, to: planDate, vendor: '', item: '', status: '' }, { reset: true }); } };
      }
      case 'inbound.confirm': {
        let list;
        if (s.inboundNo) list = DS.get('inbound').filter(r => r.inboundNo === s.inboundNo && (r.status === '예정' || r.status === '검수중'));
        else list = OPS.pendingInbound({ vendor: s.vendor, date: d ? d.from : T });
        const date = d ? d.from : T;
        const params = { from: date, to: date, vendor: s.vendor || '', item: '', status: '' };
        if (!list.length) return { kind: 'info', screen: 'inbound.plan', params, note: (s.inboundNo || (s.vendor ? DS.vendor[s.vendor].name + ' ' : '') + date) + ' 기준 확정할 입고예정 건이 없습니다.' };
        const desc = list.slice(0, 3).map(r => DS.vendor[r.vendor].name + ' ' + DS.item[r.item].name + ' ' + num(r.planQty)).join(', ') + (list.length > 3 ? ' 외 ' + (list.length - 3) + '건' : '');
        return { kind: 'confirm', question: `${list.length}건(${desc})을 입고확정합니까?`, preview: { screen: 'inbound.plan', params },
          exec: () => OPS.confirmInboundBatch(list), after: () => { app.lastRef = list[0].inboundNo; app.refresh(); } };
      }
      case 'stock.list': return open('stock.list', { wh: s.wh || '', item: s.item || '', state: /부족/.test(text) ? '부족' : '' });
      case 'stock.low': return open('stock.low', { wh: s.wh || '' });
      case 'stock.move': {
        const locs = s.locs || [];
        let from = locs.length >= 2 ? locs[0] : '', to = locs.length >= 2 ? locs[1] : (locs[0] || '');
        if (locs.length === 1 && s.item) {
          const have = DS.get('inventory').filter(x => x.item === s.item && x.qty > 0);
          if (have.some(x => x.location === locs[0]) && /에서/.test(text)) { from = locs[0]; to = ''; }
          else if (have.length === 1) from = have[0].location;
        }
        const params = { item: s.item || '', from, to, qty: qty ? String(qty) : '' };
        const miss = [!s.item && '품목', !from && '출발 로케이션', !to && '도착 로케이션', !qty && '수량'].filter(Boolean);
        if (miss.length) return { kind: 'form', screen: 'stock.move', params, note: miss.join('·') + '이(가) 문장에 없어 이동 화면을 채운 상태로 열었습니다.' };
        const it = DS.item[s.item];
        return { kind: 'confirm', question: `${it.name} ${num(qty)} ${it.unit}을 ${from} → ${to}로 이동합니까?`, preview: { screen: 'stock.move', params },
          exec: () => OPS.moveStock({ item: s.item, from, to, qty }), after: () => app.open('stock.history', { item: s.item, type: '이동', from: T, to: T }, { reset: true }) };
      }
      case 'stock.history': return open('stock.history', { from: d ? d.from : addDays(T, -7), to: d ? d.to : T, item: s.item || '', type: s.txType || '' });
      case 'outbound.list': return open('outbound.list', { from: d ? d.from : T, to: d ? d.to : addDays(T, 3), customer: s.customer || '', item: s.item || '', status: pick(s.status, OUT_STATUS) });
      case 'outbound.create': {
        const it = DS.item[s.item];
        const shipDate = d ? d.from : T;
        const params = { customer: s.customer || '', item: s.item || '', qty: qty ? String(qty) : '', shipDate, carrier: s.carrier || '', remark: '' };
        const miss = [!s.customer && '납품처', !it && '품목', !qty && '수량'].filter(Boolean);
        if (miss.length) return { kind: 'form', screen: 'outbound.reg', params, note: miss.join('·') + '이(가) 문장에 없어 출고지시 등록 화면을 채운 상태로 열었습니다.' };
        const avail = OPS.availableQty(it.code);
        return { kind: 'confirm', question: `${DS.customer[s.customer].name} / ${it.name} ${num(qty)} ${it.unit} / 출고일 ${shipDate}${s.carrier ? ' / ' + DS.carrier[s.carrier].name : ''} 출고지시를 등록합니까? (가용재고 ${num(avail)})`,
          exec: () => OPS.createOutbound({ customer: s.customer, item: it.code, qty, shipDate, carrier: s.carrier }),
          after: res => { app.lastRef = res.ref; app.open('outbound.list', { from: shipDate, to: shipDate, customer: '', item: '', status: '' }, { reset: true }); } };
      }
      case 'outbound.pick': return open('outbound.pick', { date: d ? d.from : T });
      case 'outbound.advance': {
        const r = s.outboundNo && DS.get('outbound').find(x => x.outboundNo === s.outboundNo);
        if (!r) return { kind: 'info', screen: 'outbound.pick', params: { date: T }, note: s.outboundNo ? s.outboundNo + ' 출고번호를 찾을 수 없습니다.' : '진행할 출고번호(예: OB' + T.replace(/-/g, '').slice(2) + '0001)를 함께 입력하십시오.' };
        const next = { '지시': '피킹중', '피킹중': '검수완료', '검수완료': '출고완료' }[r.status];
        if (!next) return { kind: 'info', screen: 'outbound.pick', params: { date: r.shipDate }, note: r.outboundNo + '는 ' + r.status + ' 상태라 진행할 수 없습니다.' };
        return { kind: 'confirm', question: `${r.outboundNo} (${DS.customer[r.customer].name} / ${DS.item[r.item].name} ${num(r.qty)})를 ${r.status} → ${next}로 진행합니까?`, preview: { screen: 'outbound.pick', params: { date: r.shipDate } },
          exec: () => OPS.advanceOutbound(r.outboundNo), after: () => { app.lastRef = r.outboundNo; app.refresh(); } };
      }
      case 'outbound.cancel': {
        const r = s.outboundNo && DS.get('outbound').find(x => x.outboundNo === s.outboundNo);
        if (!r) return { kind: 'info', screen: 'outbound.list', params: {}, note: s.outboundNo ? s.outboundNo + ' 출고번호를 찾을 수 없습니다.' : '취소할 출고번호를 함께 입력하십시오.' };
        return { kind: 'confirm', question: `${r.outboundNo} (${DS.customer[r.customer].name} / ${DS.item[r.item].name} ${num(r.qty)}, ${r.status})를 취소합니까?`, preview: { screen: 'outbound.list', params: { from: r.shipDate, to: r.shipDate } },
          exec: () => OPS.cancelOutbound(r.outboundNo), after: () => { app.lastRef = r.outboundNo; app.refresh(); } };
      }
      case 'ship.track':
        if (s.waybill) return open('ship.track', { waybill: s.waybill, open: '1', from: '', to: '' });
        return open('ship.track', { from: d ? d.from : addDays(T, -7), to: d ? d.to : T, customer: s.customer || '', carrier: s.carrier || '', status: pick(s.status, SHIP_STATUS), waybill: '' });
      case 'ship.delay': return open('ship.delay', { carrier: s.carrier || '' });
      case 'ship.carrier': return open('ship.carrier', { from: d ? d.from : addDays(T, -30), to: d ? d.to : T });
      case 'master.item': return open('master.item', { item: s.item || '', kw: '', category: '' });
      case 'master.partner': {
        if (s.vendor) return open('master.partner', { type: '공급처', kw: DS.vendor[s.vendor].name });
        if (s.customer) return open('master.partner', { type: '납품처', kw: DS.customer[s.customer].name });
        return open('master.partner', { type: /(공급|매입|협력)/.test(text) ? '공급처' : /(납품|고객)/.test(text) ? '납품처' : '', kw: '' });
      }
      case 'master.location': return open('master.location', { wh: s.wh || '', use: /(빈|비어|남는|남은|여유)/.test(text) ? '빈 로케이션' : /(적재율|꽉|가득)/.test(text) ? '80% 이상' : '' });
      case 'master.carrier': return open('master.carrier', {});
      case 'sys.notice': return open('sys.notice', {});
      case 'sys.user': return open('sys.user', {});
      case 'sys.help': return open('sys.help', {});
      default: return { kind: 'info', note: '처리할 수 없는 명령입니다.' };
    }
  }
}
