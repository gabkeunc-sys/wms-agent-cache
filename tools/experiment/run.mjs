// 두절 시뮬레이션 실험: node tools/experiment/run.mjs [--days 7,14,30] [--cloud] [--cloud-fill] [--local]
//
// 온라인 사용 로그(tools/testsets/cache_log.json)를 하루씩 재생해 캐시를 채운 뒤, 정해진 날에 통신이 끊겼다고 보고
// S1~S4를 조건별로 처리한다. 모든 조건은 같은 규칙 층(hints·period·슬롯 추출)과 같은 질의 도구(runQuery)를 쓴다.
//
// 조건
//   B1  규칙만: 빈칸은 기본값
//   B2  답변 캐시(GPTCache 방식): 원문 임베딩이 가장 가까운 로그 질문의 '답변'을 그대로 돌려줌
//   B3  로컬 소형 LLM(Qwen3.5-0.8B): --local, LLM_MODELS 환경변수에 모델 폴더 필요
//   P1  명세 캐시: 로그로 채운 캐시에서 빈칸 명세를 가져와 로컬 데이터로 다시 계산. 확신 부족이면 보류
//   P1d P1과 같되 보류 대신 기본값으로 답함
//   P2  명세 캐시 + 사전 채움: 의도 목록의 표현 틀로 캐시를 미리 채움
//   P2L P2 + 캐시 미스 때 로컬 LLM(--local일 때만)
//   UB  상한: 클라우드 LLM(Claude)이 온라인으로 빈칸을 채움(--cloud, ANTHROPIC_API_KEY 필요)
//
// 로그로 캐시를 채울 때 클라우드 LLM의 해석은 기본적으로 정답 명세로 둔다(오라클 가정). --cloud-fill이면 실제 Claude 호출 결과로 채운다.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { extract } from '../../js/nl/slots.js';
import { hints, merge, period } from '../../js/agent/rules.js';
import { normalize, runQuery } from '../../js/agent/query.js';
import { SpecCache, cacheKey, FIELDS, dot } from '../../js/agent/spec-cache.js';
import { loadModel } from '../build_bank.mjs';
import { loadBefore, makeAfter, TODAY } from './world.mjs';
import { INTENTS, PERIODS, NS } from '../testsets/intents.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const TS = path.join(HERE, '..', 'testsets');
const OUT = path.join(HERE, 'results');
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i < 0 ? d : (process.argv[i + 1] && !process.argv[i + 1].startsWith('--') ? process.argv[i + 1] : true); };
const DAYS = String(arg('days', '7,14,30')).split(',').map(Number);
const TAU_HIT = Number(arg('tau', 0.93)), TAU_LOW = Number(arg('taulow', 0.86));
const USE_CLOUD = !!arg('cloud', false), CLOUD_FILL = !!arg('cloud-fill', false), USE_LOCAL = !!arg('local', false);
const rd = f => JSON.parse(fs.readFileSync(path.join(TS, f), 'utf8'));

const LOG = rd('cache_log.json');
const SETS = { S1: rd('s1.json'), S2: rd('s2.json'), S3: rd('s3.json'), S4: rd('s4.json') };
const NEW_MASTER = rd('new_master.json');
const BEFORE = loadBefore();
const AFTER = makeAfter(BEFORE, NEW_MASTER);
const worldOf = split => split === 'S4' ? AFTER : BEFORE;

// ── 임베딩 (같은 문장은 한 번만 계산) ──
const { embed } = await loadModel();
const vecCache = new Map();
async function embedAll(texts) {
  const todo = [...new Set(texts)].filter(t => !vecCache.has(t));
  for (let i = 0; i < todo.length; i += 32) {
    const vs = await embed(todo.slice(i, i + 32));
    todo.slice(i, i + 32).forEach((t, j) => vecCache.set(t, vs[j]));
    process.stdout.write('\r임베딩 ' + Math.min(i + 32, todo.length) + '/' + todo.length);
  }
  if (todo.length) process.stdout.write('\n');
}
const V = t => vecCache.get(t);

// ── 앱과 같은 해석 절차 ──
const pad = n => String(n).padStart(2, '0');
const addDays = (s, n) => { const d = new Date(s + 'T00:00:00'); d.setDate(d.getDate() + n); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); };
const NAME_OF = { vendor: 'vendors', customer: 'customers', item: 'items', carrier: 'carriers' };
function analyze(text, world) {
  const ex = extract(text, world.dict, TODAY);
  const hintText = ex.spans.filter(sp => NAME_OF[sp.type]).sort((a, b) => b.start - a.start).reduce((t, sp) => t.slice(0, sp.start) + '◇' + t.slice(sp.end), text);
  const h = hints(hintText);
  const per = period(text, TODAY, ex.slots.date);
  const ctx = per ? { from: per.from, to: per.to } : { from: addDays(TODAY, -90), to: TODAY };
  for (const k in NAME_OF) if (ex.slots[k]) { const m = world.raw[NAME_OF[k]].find(x => x.code === ex.slots[k]); if (m) ctx[k] = m.name; }
  const need = FIELDS.filter(k => h[k] === undefined);
  return { masked: ex.masked, h, ctx, need, key: cacheKey(ex.masked, per && per.label), per };
}
function cond(a) {
  return [a.ctx.from ? '기간: ' + a.ctx.from + ' ~ ' + a.ctx.to : '기간: 현재 시점', a.ctx.vendor && '공급처: ' + a.ctx.vendor, a.ctx.customer && '납품처: ' + a.ctx.customer,
    a.ctx.item && '품목: ' + a.ctx.item, a.ctx.carrier && '운송사: ' + a.ctx.carrier].filter(Boolean).join(' / ');
}
function execSpec(world, a, fill) {
  const spec0 = merge(Object.assign({ dataset: 'inbound', group_by: 'none', metric: 'count' }, fill || {}), a.h);
  return runQuery(world.db, normalize(spec0, a.ctx).spec);
}
function execGold(world, a, gold) {
  const g = Object.assign({}, gold);
  if (!g.sort) delete g.sort;
  const ctx = Object.assign({}, a.ctx);
  for (const k of ['vendor', 'customer', 'item', 'carrier']) if (g[k]) ctx[k] = g[k]; else delete ctx[k];
  return runQuery(world.db, normalize(g, ctx).spec);
}
const sig = r => JSON.stringify([r.rows.map(x => [String(x.key), x.value]), r.spec.group_by === 'none' ? r.total : null]);

// ── 캐시 채우기 ──
const cloudMod = USE_CLOUD || CLOUD_FILL ? await import('../cloud/index.mjs') : null;
const askCloud = cloudMod ? cloudMod.askCloud : null;
const cloudMemo = new Map();
async function cloudFill(text, a) {
  const k = text + '|' + a.need.join(',');
  if (!cloudMemo.has(k)) {
    try { cloudMemo.set(k, (await askCloud({ question: text, cond: cond(a), need: a.need, today: TODAY })).args); }
    catch (e) { console.error('클라우드 실패:', e.message); cloudMemo.set(k, {}); }
  }
  return cloudMemo.get(k);
}
const pickF = (o, ks) => Object.fromEntries(ks.filter(k => o[k] !== undefined).map(k => [k, o[k]]));

// 사전 채움 문장: seen 의도 × 표현 틀 0~2 × 슬롯 8가지 (평가 문장과 겹치지 않게 시드 분리)
function prefillQuestions() {
  let s = 99; const rnd = () => { s = (s * 1103515245 + 12345) >>> 0; return s / 4294967296; };
  const pick = a => a[Math.floor(rnd() * a.length)];
  const NAMES = { V: BEFORE.raw.vendors.map(x => x.name), C: BEFORE.raw.customers.map(x => x.name), I: BEFORE.raw.items.map(x => x.name), T: BEFORE.raw.carriers.map(x => x.name) };
  const out = [];
  for (const it of INTENTS.filter(i => i.seen)) for (let ti = 0; ti < 3; ti++) for (let r = 0; r < 8; r++) {
    const f = { P: it.spec.dataset === 'inventory' ? '' : pick(PERIODS), N: pick(NS), V: pick(NAMES.V), C: pick(NAMES.C), I: pick(NAMES.I), T: pick(NAMES.T) };
    const text = it.t[ti].replace(/\{([PNVCIT])\}/g, (m, k) => String(f[k])).replace(/\s+/g, ' ').trim();
    out.push({ text, fields: pickF(it.spec, FIELDS) });
  }
  return out;
}

// ── 로컬 LLM (선택) ──
let local = null;
if (USE_LOCAL) {
  const { AutoTokenizer, AutoModelForCausalLM, env } = await import('@huggingface/transformers');
  const { toolsFor, messagesFor, parse, clean } = await import('../../js/agent/llm-core.js');
  env.localModelPath = process.env.LLM_MODELS || path.join(HERE, '..', '..', 'models'); env.allowRemoteModels = false;
  const ID = 'onnx-community/Qwen3.5-0.8B-Text-ONNX';
  const tok = await AutoTokenizer.from_pretrained(ID);
  const model = await AutoModelForCausalLM.from_pretrained(ID, { dtype: process.env.DTYPE || 'q4', device: 'cpu' });
  const eos = [tok.convert_tokens_to_ids('<|im_end|>'), tok.convert_tokens_to_ids('</tool_call>')].filter(x => x != null);
  const memo = new Map();
  local = async (text, a) => {
    const k = text + '|' + a.need.join(',');
    if (memo.has(k)) return memo.get(k);
    const p = tok.apply_chat_template(messagesFor(text, cond(a), TODAY), { tools: toolsFor(a.need), tokenize: false, add_generation_prompt: true, enable_thinking: false });
    const inputs = tok(p);
    const out = await model.generate({ ...inputs, max_new_tokens: 80, do_sample: false, eos_token_id: eos });
    const r = clean(parse(tok.batch_decode(out.slice(null, [inputs.input_ids.dims[1], null]), { skip_special_tokens: false })[0]), a.need);
    memo.set(k, r);
    return r;
  };
}

// ── 준비: 분석·임베딩 ──
const logA = LOG.map(q => Object.assign({}, q, { a: analyze(q.text, BEFORE) }));
const pre = prefillQuestions().map(q => Object.assign(q, { a: analyze(q.text, BEFORE) }));
const evalQ = [];
for (const [split, qs] of Object.entries(SETS)) for (const q of qs) evalQ.push(Object.assign({}, q, { split, a: analyze(q.text, worldOf(split)) }));
await embedAll([...logA.map(q => q.a.key), ...pre.map(q => q.a.key), ...evalQ.map(q => q.a.key), ...logA.map(q => q.text), ...evalQ.map(q => q.text)]);

// 로그 질문의 '클라우드 해석'과 '답변'(두절 전 데이터 기준)
for (const q of logA) {
  q.fill = CLOUD_FILL && q.a.need.length ? await cloudFill(q.text, q.a) : pickF(q.gold, q.a.need);
  q.answer = sig(execSpec(BEFORE, q.a, q.fill));
}

function buildSpecCache(D, withPrefill, tauHit = TAU_HIT) {
  const c = new SpecCache({ tauHit, tauLow: TAU_LOW });
  if (withPrefill) for (const p of pre) if (p.a.need.length) c.put(p.a.key, V(p.a.key), p.fields, 'prefill', 0);
  for (const q of logA) if (q.day <= D && q.a.need.length) c.put(q.a.key, V(q.a.key), q.fill, 'cloud', q.day);
  return c;
}
function answerCacheLookup(D, text, tau) {
  let best = null, score = -1;
  const v = V(text);
  for (const q of logA) if (q.day <= D) { const s = dot(v, V(q.text)); if (s > score) { score = s; best = q; } }
  return score >= tau ? { answer: best.answer, score } : null;
}

// ── 한 조건 실행 ──
async function runCond(name, D, opts = {}) {
  const tau = opts.tau ?? TAU_HIT;
  const cache = opts.cache;
  const rows = [];
  for (const q of evalQ) {
    const w = worldOf(q.split), a = q.a;
    const truth = sig(execGold(w, a, q.gold));
    let held = false, fill = {}, answer = null, via = 'rule';
    if (name === 'B2') {
      const hit = answerCacheLookup(D, q.text, tau);
      if (hit) { answer = hit.answer; via = 'answer-cache'; } else held = true;
    } else if (a.need.length) {
      if (cache) {
        const look = cache.lookup(V(a.key), a.need);
        if (look.decision === 'hit') { fill = look.fields; via = 'cache'; }
      }
      if (via !== 'cache') {
        if (name === 'UB') { fill = await cloudFill(q.text, a); via = 'cloud'; }
        else if (name === 'B3' || (name === 'P2L')) { fill = await local(q.text, a); via = 'local'; }
        else if (name === 'P1' || name === 'P2') held = true;
        else via = 'default';
      }
    }
    if (!held && answer === null) answer = sig(execSpec(w, a, fill));
    const fieldsOk = a.need.every(k => fill[k] === q.gold[k]);
    rows.push({ split: q.split, kind: q.kind || null, need: a.need.length > 0, held, correct: !held && answer === truth, fieldsOk: !held && fieldsOk, via, text: q.text });
  }
  return rows;
}

function summarize(rows) {
  const s = a => {
    const n = a.length, held = a.filter(r => r.held).length, ans = n - held, ok = a.filter(r => r.correct).length;
    return { n, answered: ans, held, correct: ok, wrong: ans - ok, acc: n ? ok / n : 0, ans_rate: n ? ans / n : 0, prec: ans ? ok / ans : 0 };
  };
  const out = { all: s(rows), need: s(rows.filter(r => r.need)) };
  for (const sp of ['S1', 'S2', 'S3', 'S4']) out[sp] = s(rows.filter(r => r.split === sp));
  out.S4_new_name = s(rows.filter(r => r.kind === 'new_name'));
  out.S4_data_update = s(rows.filter(r => r.kind === 'data_update'));
  return out;
}
function bootstrapCI(rows, B = 1000) {
  let s = 12345; const rnd = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  const accs = [];
  for (let b = 0; b < B; b++) { let ok = 0; for (let i = 0; i < rows.length; i++) if (rows[Math.floor(rnd() * rows.length)].correct) ok++; accs.push(ok / rows.length); }
  accs.sort((x, y) => x - y);
  return [accs[Math.floor(B * 0.025)], accs[Math.floor(B * 0.975)]];
}
// McNemar 정확 검정 (양측)
function mcnemar(a, b) {
  let b01 = 0, b10 = 0;
  a.forEach((r, i) => { if (r.correct && !b[i].correct) b10++; if (!r.correct && b[i].correct) b01++; });
  const n = b01 + b10, k = Math.min(b01, b10);
  let p = 0, c = 1;
  for (let i = 0; i <= n; i++) { if (i > 0) c = c * (n - i + 1) / i; if (i <= k) p += c; }
  return { a_only: b10, b_only: b01, p: n ? Math.min(1, 2 * p / Math.pow(2, n)) : 1 };
}

// ── 실행 ──
fs.mkdirSync(OUT, { recursive: true });
const results = { today: TODAY, tauHit: TAU_HIT, tauLow: TAU_LOW, cloud: USE_CLOUD, cloudModel: cloudMod ? cloudMod.PROVIDER + ':' + cloudMod.MODEL : null, cloudFill: CLOUD_FILL, local: USE_LOCAL, days: {} };
const CONDS = ['B1', 'B2', 'P1', 'P1d', 'P2'].concat(USE_LOCAL ? ['B3', 'P2L'] : []).concat(USE_CLOUD ? ['UB'] : []);
for (const D of DAYS) {
  const byCond = {};
  for (const c of CONDS) {
    const cache = c === 'P1' || c === 'P1d' ? buildSpecCache(D, false) : c === 'P2' || c === 'P2L' ? buildSpecCache(D, true) : null;
    const rows = await runCond(c, D, { cache });
    byCond[c] = { summary: summarize(rows), ci95: bootstrapCI(rows), rows };
    if (cache) byCond[c].cacheEntries = cache.entries.length;
    console.log(`D${D} ${c.padEnd(4)} 정답 ${(byCond[c].summary.all.acc * 100).toFixed(1)}%  응답 ${(byCond[c].summary.all.ans_rate * 100).toFixed(1)}%  오답 ${byCond[c].summary.all.wrong}  보류 ${byCond[c].summary.all.held}`);
  }
  const tests = {};
  for (const [x, y] of [['P2', 'B2'], ['P2', 'B1'], ['P1', 'B2'], ['P1d', 'B1']]) tests[x + '_vs_' + y] = mcnemar(byCond[x].rows, byCond[y].rows);
  results.days[D] = { conds: Object.fromEntries(Object.entries(byCond).map(([k, v]) => [k, { summary: v.summary, ci95: v.ci95, cacheEntries: v.cacheEntries }])), mcnemar: tests };
  if (D === DAYS[DAYS.length - 1]) fs.writeFileSync(path.join(OUT, 'rows_D' + D + '.json'), JSON.stringify(Object.fromEntries(Object.entries(byCond).map(([k, v]) => [k, v.rows]))));
}
// τ에 따른 정확도·응답률 곡선 (마지막 날 기준)
const Dl = DAYS[DAYS.length - 1];
results.sweep = [];
for (let t = 0.80; t <= 0.981; t += 0.02) {
  const tau = Math.round(t * 100) / 100;
  const p2 = summarize(await runCond('P2', Dl, { cache: buildSpecCache(Dl, true, tau) }));
  const b2 = summarize(await runCond('B2', Dl, { tau }));
  results.sweep.push({ tau, P2: { acc: p2.all.acc, ans_rate: p2.all.ans_rate, prec: p2.all.prec }, B2: { acc: b2.all.acc, ans_rate: b2.all.ans_rate, prec: b2.all.prec } });
}
fs.writeFileSync(path.join(OUT, 'results.json'), JSON.stringify(results, null, 1));
console.log('결과:', path.relative(process.cwd(), path.join(OUT, 'results.json')));
