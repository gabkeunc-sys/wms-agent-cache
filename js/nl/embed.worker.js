// 임베딩 워커: 모델을 내려받아(브라우저 캐시 저장) 문장 벡터를 계산한다
import * as ort from '../../vendor/ort/ort.wasm.min.mjs';
import { Tokenizer } from '../../vendor/tokenizers.min.mjs';
import { embedBatch } from './embed-core.js';

const BASE = new URL('../../', import.meta.url).href;
const MODEL_DIR = BASE + 'models/e5-ko/';
const CACHE = 'gapcoding-wms-model-v1';

ort.env.wasm.wasmPaths = BASE + 'vendor/ort/';
ort.env.wasm.numThreads = 1;

let tok = null, session = null;

async function fetchCached(url, onBytes) {
  let cache = null;
  try { cache = await caches.open(CACHE); } catch (e) { cache = null; }
  if (cache) {
    const hit = await cache.match(url);
    if (hit) { const b = await hit.arrayBuffer(); onBytes(b.byteLength, true); return b; }
  }
  const res = await fetch(url);
  if (!res.ok) throw new Error(url.split('/').pop() + ' ' + res.status);
  const reader = res.body.getReader();
  const chunks = [];
  let got = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value); got += value.length; onBytes(value.length, false);
  }
  const buf = new Uint8Array(got);
  let off = 0;
  for (const c of chunks) { buf.set(c, off); off += c.length; }
  if (cache) { try { await cache.put(url, new Response(buf.slice())); } catch (e) { /* 저장 실패 시 다음에 다시 받음 */ } }
  return buf.buffer;
}

async function init() {
  const t0 = performance.now();
  const manifest = await fetch(MODEL_DIR + 'manifest.json').then(r => r.json());
  const total = manifest.parts.reduce((a, p) => a + p.size, 0);
  let done = 0, fromCache = true;
  const prog = (n, cached) => { done += n; if (!cached) fromCache = false; postMessage({ type: 'progress', done, total }); };
  const [tj, tc] = await Promise.all([fetch(MODEL_DIR + 'tokenizer.json').then(r => r.json()), fetch(MODEL_DIR + 'tokenizer_config.json').then(r => r.json())]);
  tok = new Tokenizer(tj, tc);
  const bufs = [];
  for (const p of manifest.parts) bufs.push(new Uint8Array(await fetchCached(MODEL_DIR + p.file + '?v=' + p.size, prog)));
  const model = new Uint8Array(bufs.reduce((a, b) => a + b.length, 0));
  let off = 0;
  for (const b of bufs) { model.set(b, off); off += b.length; }
  session = await ort.InferenceSession.create(model, { executionProviders: ['wasm'], graphOptimizationLevel: 'all' });
  await embedBatch(['준비'], tok, session, ort.Tensor);
  postMessage({ type: 'ready', ms: Math.round(performance.now() - t0), fromCache, backend: 'WASM' });
}

onmessage = async e => {
  const m = e.data;
  try {
    if (m.type === 'init') await init();
    if (m.type === 'embed') {
      const t0 = performance.now();
      const vecs = await embedBatch(m.texts, tok, session, ort.Tensor);
      postMessage({ type: 'vectors', id: m.id, vectors: vecs, ms: Math.round(performance.now() - t0) });
    }
  } catch (err) {
    postMessage({ type: 'error', id: m.id, message: String(err && err.message || err) });
  }
};
