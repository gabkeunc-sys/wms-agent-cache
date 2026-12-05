// 처음 보는 문장 세트로 일반화 성능 측정 (예시 문장과 겹치지 않음)
import fs from 'fs';
import { loadModel, loadDict } from './build_bank.mjs';
import { extract, detectModifier, stripModifier } from '../js/nl/slots.js';
const bank = JSON.parse(fs.readFileSync(new URL('../data/nl/intent_bank.json', import.meta.url)));
const SET = process.argv[2] === 'A' ? (await import('./eval_sets.mjs')).A : (await import('./eval_sets.mjs')).B;
const { embed } = await loadModel(); const dict = loadDict();
const dot = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * b[i]; return s; };
const T = Number(process.env.T || 0.75), M = Number(process.env.M || 0.02);
let n = 0, acc = 0, accepted = 0, wrongAccepted = 0, oosAccepted = 0, oosN = 0;
for (const [text, exp] of SET) {
  const mod = detectModifier(text);
  let m = extract(text, dict, '2026-11-28').masked;
  if (mod) m = stripModifier(m);
  let got = mod === 'excel' ? 'export.excel' : mod === 'print' ? 'print.current' : null, s = 1, mg = 1, target = '';
  if (m.length > 1) {
    const [v] = await embed([m]);
    const sc = bank.intents.map(it => ({ id: it.id, s: Math.max(...it.vectors.map(x => dot(v, x))) })).sort((a, b) => b.s - a.s);
    if (!got) { got = sc[0].id; s = sc[0].s; mg = sc[0].s - sc[1].s; } else target = sc[0].id + ' ' + sc[0].s.toFixed(3);
  }
  const pass = s >= T && mg >= M;
  if (exp === null) { oosN++; if (pass) oosAccepted++; console.log('OOS', pass ? 'ACCEPT' : 'reject', text, got, s.toFixed(3), mg.toFixed(3)); continue; }
  n++; if (got === exp) acc++;
  if (pass) { accepted++; if (got !== exp) wrongAccepted++; }
  if (got !== exp || !pass) console.log(got === exp ? 'LOW ' : 'MISS', text, '|', m, '| 기대', exp, '결과', got, s.toFixed(3), mg.toFixed(3), target);
  else if (target) console.log('  ok', text, '→ 대상', target);
}
console.log(`top1 ${acc}/${n}, 자동실행 ${accepted}/${n}, 자동실행 오답 ${wrongAccepted}, 범위밖 자동실행 ${oosAccepted}/${oosN} (T=${T}, M=${M})`);
