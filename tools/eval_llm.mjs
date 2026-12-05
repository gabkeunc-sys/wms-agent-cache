// 에이전트 질의 명세 측정: 규칙 확정 + LLM 빈칸 채움 (node eval_llm.mjs [A|B])
// 필요: @huggingface/transformers, 로컬 모델 폴더(LLM_MODELS 환경변수)
import { AutoTokenizer, AutoModelForCausalLM, env } from '@huggingface/transformers';
import { hints, merge } from '../js/agent/rules.js';
import { toolsFor, messagesFor, parse, clean } from '../js/agent/llm-core.js';
import { QA, QB } from './agent_sets.mjs';
env.localModelPath = process.env.LLM_MODELS; env.allowRemoteModels = false;
const ID = 'onnx-community/Qwen3.5-0.8B-Text-ONNX';
const tok = await AutoTokenizer.from_pretrained(ID);
const model = await AutoModelForCausalLM.from_pretrained(ID, { dtype: process.env.DTYPE || 'q4', device: 'cpu' });
const eos = [tok.convert_tokens_to_ids('<|im_end|>'), tok.convert_tokens_to_ids('</tool_call>')].filter(x => x != null);
let ok = 0, llmCalls = 0, tokens = 0, ms = 0;
const SET = process.argv[2] === 'B' ? QB : QA;
for (const [q, cond, exp] of SET) {
  let qm = q; for (const e of (cond.match(/(공급처|납품처|품목|운송사): ([^ /]+)/g) || [])) qm = qm.replace(e.split(': ')[1], '◇');
  const h = hints(qm);
  const need = ['dataset', 'group_by', 'metric'].filter(k => h[k] === undefined);
  let fill = {};
  if (need.length) {
    llmCalls++;
    const text = tok.apply_chat_template(messagesFor(q, cond, '2026-11-28'), { tools: toolsFor(need), tokenize: false, add_generation_prompt: true, enable_thinking: false });
    const inputs = tok(text); const t0 = Date.now();
    const out = await model.generate({ ...inputs, max_new_tokens: 80, do_sample: false, eos_token_id: eos });
    tokens += out.dims[1] - inputs.input_ids.dims[1]; ms += Date.now() - t0;
    fill = clean(parse(tok.batch_decode(out.slice(null, [inputs.input_ids.dims[1], null]), { skip_special_tokens: false })[0]), need);
  }
  const a = merge(Object.assign({ dataset: 'inbound', group_by: 'none', metric: 'count' }, fill), h);
  for (const e of (cond.match(/(공급처|납품처|품목): ([^ /]+)/g) || [])) { const [k, v] = e.split(': '); a[{공급처: 'vendor', 납품처: 'customer', 품목: 'item'}[k]] = v; }
  const bad = Object.entries(exp).filter(([k, v]) => String(a[k] ?? '') !== String(v)).map(([k, v]) => k + '=' + (a[k] ?? '∅') + '(기대 ' + v + ')');
  if (a.limit && exp.limit === undefined) bad.push('불필요 limit');
  if (!bad.length) ok++;
  console.log((bad.length ? 'X ' : 'O ') + q + (need.length ? ' [LLM: ' + need.join(',') + ' → ' + JSON.stringify(fill) + ']' : ' [규칙만]') + (bad.length ? ' | ' + bad.join(', ') : ''));
}
console.log(`정답 ${ok}/${SET.length}, LLM 호출 ${llmCalls}회, 호출당 평균 ${llmCalls ? Math.round(tokens / llmCalls) : 0}토큰, CPU ${(tokens / (ms / 1000 || 1)).toFixed(1)} tok/s`);
