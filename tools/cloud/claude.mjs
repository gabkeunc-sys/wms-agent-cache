// 클라우드 LLM 해석기 (상한 조건): 규칙이 못 채운 빈칸(dataset·group_by·metric)을 Claude가 채운다.
// 인증: ANTHROPIC_API_KEY 또는 `ant auth login`. 모델: CLOUD_MODEL (기본 claude-sonnet-5-5).
import Anthropic from '@anthropic-ai/sdk';
import { SYS, toolsFor, clean } from '../../js/agent/llm-core.js';

export const MODEL = process.env.CLOUD_MODEL || 'claude-sonnet-5-5';
let client = null;

function toolFor(need) {
  const f = toolsFor(need)[0].function;
  return { name: f.name, description: f.description, strict: true, input_schema: Object.assign({}, f.parameters, { additionalProperties: false }) };
}

export async function askClaude({ question, cond, need, today }) {
  client = client || new Anthropic();
  const t0 = Date.now();
  const r = await client.beta.messages.create({
    model: MODEL,
    max_tokens: 1024,
    output_config: { effort: process.env.CLOUD_EFFORT || 'low' },
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    system: SYS + '\n오늘은 ' + today + '이다. 반드시 query_data 도구를 한 번 호출해 답한다.',
    tools: [toolFor(need)],
    messages: [{ role: 'user', content: question + '\n[확정 조건] ' + cond }]
  });
  if (r.stop_reason === 'refusal') throw new Error('refusal');
  const call = r.content.find(b => b.type === 'tool_use');
  return { args: clean(call ? call.input : {}, need), ms: Date.now() - t0, usage: r.usage };
}
