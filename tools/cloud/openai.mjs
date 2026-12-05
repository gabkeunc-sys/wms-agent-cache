// 클라우드 LLM 해석기 (OpenAI): 규칙이 못 채운 빈칸(dataset·group_by·metric)을 함수 호출로 채운다.
// 키: OPENAI_API_KEY 환경변수 또는 tools/cloud/.env.local (OPENAI_API_KEY=...; git에 올리지 않음)
// 모델: OPENAI_MODEL (기본 gpt-6.2-astra)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import OpenAI from 'openai';
import { SYS, toolsFor, clean } from '../../js/agent/llm-core.js';

const LOCAL = path.join(path.dirname(fileURLToPath(import.meta.url)), '.env.local');
if (!process.env.OPENAI_API_KEY && fs.existsSync(LOCAL)) {
  for (const l of fs.readFileSync(LOCAL, 'utf8').split('\n')) { const m = l.match(/^\s*([A-Z_]+)\s*=\s*(.+)\s*$/); if (m && !process.env[m[1]]) process.env[m[1]] = m[2]; }
}
export const MODEL = process.env.OPENAI_MODEL || 'gpt-6.2-astra';
let client = null;

export async function askOpenAI({ question, cond, need, today }) {
  client = client || new OpenAI();
  const f = toolsFor(need)[0].function;
  const t0 = Date.now();
  const r = await client.responses.create({
    model: MODEL,
    instructions: SYS + '\n오늘은 ' + today + '이다. 반드시 query_data 함수를 한 번 호출해 답한다.',
    input: question + '\n[확정 조건] ' + cond,
    tools: [{ type: 'function', name: f.name, description: f.description, strict: true,
      parameters: Object.assign({}, f.parameters, { additionalProperties: false }) }],
    tool_choice: { type: 'function', name: f.name }
  });
  const call = (r.output || []).find(o => o.type === 'function_call');
  let args = {};
  try { args = call ? JSON.parse(call.arguments) : {}; } catch (e) { args = {}; }
  return { args: clean(args, need), ms: Date.now() - t0, usage: r.usage };
}
