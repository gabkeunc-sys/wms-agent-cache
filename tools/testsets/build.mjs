// 평가셋 생성: node tools/testsets/build.mjs
// 출력: tools/testsets/{cache_log,s1,s2,s3,s4}.json, summary.json
// 같은 시드면 같은 결과가 나온다.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { INTENTS, PERIODS, NS, NEW_MASTER } from './intents.mjs';
import { buildDict, extract } from '../../js/nl/slots.js';
import { hints } from '../../js/agent/rules.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(HERE, '..', '..');
const TODAY = '2026-11-28';
const SEED = Number(process.env.SEED || 20261205);
const LOG_DAYS = 30, LOG_PER_DAY = 50;
const SIZES = { s1: 150, s2: 200, s3: 150, s4_new_name: 50, s4_data_update: 50 };

// 재현 가능한 난수
let st = SEED >>> 0;
const rnd = () => { st = (st + 0x6D2B79F5) >>> 0; let t = st; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const pick = a => a[Math.floor(rnd() * a.length)];

const load = f => JSON.parse(fs.readFileSync(path.join(ROOT, 'data', f + '.json'), 'utf8'));
const master = { items: load('items'), vendors: load('vendors'), customers: load('customers'), carriers: load('carriers') };
const masterNew = Object.fromEntries(Object.keys(master).map(k => [k, master[k].concat(NEW_MASTER[k])]));
const dictOld = buildDict(master), dictNew = buildDict(masterNew);
const names = m => ({ V: m.vendors.map(x => x.name), C: m.customers.map(x => x.name), I: m.items.map(x => x.name), T: m.carriers.map(x => x.name) });
const OLD = names(master), NEW = names(NEW_MASTER);

// 받침에 맞춰 조사 고르기
const hasBatchim = w => { const c = w.charCodeAt(w.length - 1); if (c < 0xAC00 || c > 0xD7A3) return /[0-9LMNlmn]$/.test(w); return (c - 0xAC00) % 28 !== 0; };
const isRieul = w => { const c = w.charCodeAt(w.length - 1); return c >= 0xAC00 && c <= 0xD7A3 && (c - 0xAC00) % 28 === 8; };
function josa(word, j) {
  const b = hasBatchim(word);
  if (j === '가') return b ? '이' : '가';
  if (j === '는') return b ? '은' : '는';
  if (j === '를') return b ? '을' : '를';
  if (j === '로') return b && !isRieul(word) ? '으로' : '로';
  return j;
}

const ENT_KEY = { V: 'vendor', C: 'customer', I: 'item', T: 'carrier' };
function realize(intent, ti, pool) {
  const fill = { P: intent.spec.dataset === 'inventory' ? '' : pick(PERIODS), N: pick(NS) };
  for (const k of 'VCIT') if (intent.t[ti].includes('{' + k + '}')) fill[k] = pick(pool[k]);
  let text = intent.t[ti].replace(/\{([VCIT])\}(가|는|를|로)(?![가-힣])/g, (m, k, j) => '{' + k + '}' + josa(fill[k], j));
  text = text.replace(/\{([PNVCIT])\}/g, (m, k) => String(fill[k] ?? '')).replace(/\s+/g, ' ').trim();
  const gold = {};
  for (const [k, v] of Object.entries(intent.spec)) {
    if (v === null) continue;
    gold[k] = v === '{N}' ? fill.N : typeof v === 'string' && /^\{[VCIT]\}$/.test(v) ? fill[v[1]] : v;
  }
  if (!gold.sort) gold.limit = 0;
  return { text, gold, intent: intent.id, template: ti, period: fill.P || null };
}

// 규칙으로 못 정하는 빈칸(need)과 마스킹 문장(캐시 키 원문)을 붙인다
function annotate(q, dict) {
  // agent.run과 같은 방식: 캐시 키는 마스킹 문장, 규칙 힌트는 개체 이름만 ◇로 바꾼 문장
  const { masked, spans } = extract(q.text, dict, TODAY);
  const hintText = spans.filter(sp => ['item', 'vendor', 'customer', 'carrier'].includes(sp.type)).sort((a, b) => b.start - a.start)
    .reduce((t, sp) => t.slice(0, sp.start) + '◇' + t.slice(sp.end), q.text);
  const h = hints(hintText);
  q.masked = masked;
  q.rule = h;
  q.rule_wrong = ['dataset', 'group_by', 'metric', 'sort', 'limit', 'status'].filter(k => h[k] !== undefined && String(h[k]) !== String(q.gold[k] ?? (k === 'limit' ? 0 : '')));
  q.need = ['dataset', 'group_by', 'metric'].filter(k => h[k] === undefined);
  return q;
}

const seen = INTENTS.filter(i => i.seen), unseen = INTENTS.filter(i => !i.seen);
const uniq = (n, gen, avoid = new Set()) => {
  const out = [], used = new Set(avoid);
  for (let tries = 0; out.length < n && tries < n * 200; tries++) { const q = gen(); if (!used.has(q.text)) { used.add(q.text); out.push(q); } }
  if (out.length < n) throw new Error('문항 부족: ' + out.length + '/' + n);
  return out;
};

// 1. 온라인 사용 로그 (캐시를 채우는 쪽): seen 의도 × 표현 틀 0~2
const log = [];
for (let d = 1; d <= LOG_DAYS; d++) for (let k = 0; k < LOG_PER_DAY; k++) {
  const it = pick(seen);
  log.push(Object.assign({ day: d }, annotate(realize(it, Math.floor(rnd() * 3), OLD), dictOld)));
}
const logTexts = new Set(log.map(q => q.text));

// 2. S1: 같은 표현 틀, 로그에 없는 슬롯 값 조합
const s1 = uniq(SIZES.s1, () => annotate(realize(pick(seen), Math.floor(rnd() * 3), OLD), dictOld), logTexts);
// 3. S2: 같은 의도, 처음 보는 표현 틀 3~5
const s2 = uniq(SIZES.s2, () => annotate(realize(pick(seen), 3 + Math.floor(rnd() * 3), OLD), dictOld), logTexts);
// 4. S3: 캐시에 없는 의도(조합)
const s3 = uniq(SIZES.s3, () => { const it = pick(unseen); return annotate(realize(it, Math.floor(rnd() * it.t.length), OLD), dictNew); }, logTexts);
// 5. S4: (a) 새로 추가된 기준정보 이름을 쓰는 질문, (b) 데이터 갱신 뒤 로그와 똑같은 질문
const withEnt = seen.filter(i => i.t.some(t => /\{[VCIT]\}/.test(t)));
const s4a = uniq(SIZES.s4_new_name, () => {
  const it = pick(withEnt);
  const tis = it.t.map((t, i) => i).filter(i => /\{[VCIT]\}/.test(it.t[i]));
  return Object.assign(annotate(realize(it, pick(tis), NEW), dictNew), { kind: 'new_name' });
});
const s4b = [];
for (const q of [...log].sort(() => rnd() - 0.5)) {
  if (s4b.length >= SIZES.s4_data_update) break;
  if (!s4b.some(x => x.text === q.text)) s4b.push(Object.assign({}, q, { day: undefined, kind: 'data_update' }));
}
const s4 = s4a.concat(s4b);

const write = (f, v) => fs.writeFileSync(path.join(HERE, f), JSON.stringify(v, null, 1));
write('cache_log.json', log);
for (const [k, v] of Object.entries({ s1, s2, s3, s4 })) write(k + '.json', v);
write('new_master.json', NEW_MASTER);

const stat = a => ({ n: a.length, needs_llm: a.filter(q => q.need.length).length, rule_wrong: a.filter(q => q.rule_wrong.length).length, intents: new Set(a.map(q => q.intent)).size });
const summary = { seed: SEED, today: TODAY, log: Object.assign(stat(log), { days: LOG_DAYS, per_day: LOG_PER_DAY, unique_texts: logTexts.size }),
  s1: stat(s1), s2: stat(s2), s3: stat(s3), s4: Object.assign(stat(s4), { new_name: s4a.length, data_update: s4b.length }) };
write('summary.json', summary);
console.log(JSON.stringify(summary, null, 1));
