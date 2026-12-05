// 에이전트 LLM 워커: Qwen3.5-0.8B를 브라우저에서 실행하고, 질의 명세의 빈칸을 도구 호출로 채운다.
// 저장소의 vendor/tjs/transformers.min.js를 쓴다. 파일이 아직 없으면 같은 버전을 CDN에서 읽는다 (임시 대비).
import { toolsFor, messagesFor, parse, clean } from './llm-core.js';
let AutoTokenizer, AutoModelForCausalLM, env;
const libReady = import('../../vendor/tjs/transformers.min.js')
  .catch(() => import('https://cdn.jsdelivr.net/npm/@huggingface/transformers@4.3.2/dist/transformers.min.js'))
  .then(m => { ({ AutoTokenizer, AutoModelForCausalLM, env } = m); setupEnv(); });

const BASE = new URL('../../', import.meta.url).href;
const MODEL_ID = 'onnx-community/Qwen3.5-0.8B-Text-ONNX';
function setupEnv() {
  env.backends.onnx.wasm.wasmPaths = BASE + 'vendor/tjs/';
  // 모델은 저장소의 models/ 폴더에서 먼저 읽는다.
  // GitHub 100MB 한도 때문에 큰 파일은 <파일>.parts.json 매니페스트와 조각 파일(.part0, .part1, ...)로 나눠 저장하고, 여기서 이어 붙인다.
  env.allowLocalModels = true;
  env.allowRemoteModels = true;   // 저장소에 가중치가 없을 때만 Hugging Face에서 읽는다 (임시 대비)
  env.localModelPath = BASE + 'models/';
  const plainFetch = env.fetch || fetch;
  env.fetch = async (url, init) => {
    const u = String(url);
    if (/\.onnx(_data)?(\?|$)/.test(u)) {
      const m = await plainFetch(u.split('?')[0] + '.parts.json', init);
      if (m.ok) {
        const man = await m.json();
        const bufs = [];
        for (const p of man.parts) {
          const r = await plainFetch(new URL(p.file, u).href, init);
          if (!r.ok) throw new Error('모델 조각을 읽지 못했습니다: ' + p.file);
          bufs.push(await r.arrayBuffer());
        }
        const blob = new Blob(bufs);
        return new Response(blob, { status: 200, headers: { 'content-type': 'application/octet-stream', 'content-length': String(blob.size) } });
      }
    }
    return plainFetch(url, init);
  };
}

let tok = null, model = null, eos = [];

// WebGPU + 4비트 양자화 모델. f16 연산을 지원하는 GPU는 q4f16(약 470MB), 그 밖에는 q4(약 550MB)
// WASM 실행기는 이 모델의 양자화 임베딩 연산(GatherBlockQuantized)을 지원하지 않으므로 WebGPU가 필수다.
async function pickDevice() {
  const a = navigator.gpu ? await navigator.gpu.requestAdapter() : null;
  if (!a) throw new Error('이 브라우저에서 WebGPU를 사용할 수 없습니다 (규칙 모드로 동작)');
  return { device: 'webgpu', dtype: a.features.has('shader-f16') ? 'q4f16' : 'q4' };
}

async function init(opt) {
  await libReady;
  const t0 = performance.now();
  const pick = opt.device ? { device: opt.device, dtype: opt.dtype } : await pickDevice();
  const files = {};
  const progress_callback = p => {
    if (p.status === 'progress' && p.total) {
      files[p.file] = [p.loaded, p.total];
      const done = Object.values(files).reduce((s, f) => s + f[0], 0), total = Object.values(files).reduce((s, f) => s + f[1], 0);
      postMessage({ type: 'progress', done, total });
    }
  };
  tok = await AutoTokenizer.from_pretrained(MODEL_ID, { progress_callback });
  model = await AutoModelForCausalLM.from_pretrained(MODEL_ID, { device: pick.device, dtype: pick.dtype, progress_callback });
  eos = [tok.convert_tokens_to_ids('<|im_end|>'), tok.convert_tokens_to_ids('</tool_call>')].filter(x => x != null);
  postMessage({ type: 'ready', device: pick.device, dtype: pick.dtype, ms: Math.round(performance.now() - t0) });
}

async function fill({ id, question, cond, today, need }) {
  const t0 = performance.now();
  const text = tok.apply_chat_template(messagesFor(question, cond, today), { tools: toolsFor(need), tokenize: false, add_generation_prompt: true, enable_thinking: false });
  const inputs = tok(text);
  const out = await model.generate({ ...inputs, max_new_tokens: 80, do_sample: false, eos_token_id: eos });
  const n = out.dims[1] - inputs.input_ids.dims[1];
  const raw = tok.batch_decode(out.slice(null, [inputs.input_ids.dims[1], null]), { skip_special_tokens: false })[0];
  postMessage({ type: 'filled', id, args: clean(parse(raw), need), raw, tokens: n, ms: Math.round(performance.now() - t0) });
}

onmessage = async e => {
  const m = e.data;
  try {
    if (m.type === 'init') await init(m);
    if (m.type === 'fill') await fill(m);
  } catch (err) {
    postMessage({ type: 'error', id: m.id, message: String(err && err.message || err) });
  }
};
