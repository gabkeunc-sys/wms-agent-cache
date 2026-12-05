// 의도 예시 문장 벡터 사전 계산: node tools/build_bank.mjs
// 필요 패키지: onnxruntime-node, @huggingface/tokenizers (NODE_PATH 또는 tools/node_modules)
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import ort from 'onnxruntime-node';
import { Tokenizer } from '@huggingface/tokenizers';
import { buildDict, extract } from '../js/nl/slots.js';
import { embedBatch } from '../js/nl/embed-core.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const rd = f => JSON.parse(fs.readFileSync(path.join(ROOT, f), 'utf8'));

export async function loadModel() {
  const M = path.join(ROOT, 'models/e5-ko/');
  const tok = new Tokenizer(rd('models/e5-ko/tokenizer.json'), rd('models/e5-ko/tokenizer_config.json'));
  const parts = fs.readdirSync(M).filter(f => f.startsWith('model.onnx.part')).sort().map(f => fs.readFileSync(M + f));
  const session = await ort.InferenceSession.create(Buffer.concat(parts));
  return { tok, session, embed: texts => embedBatch(texts, tok, session, ort.Tensor) };
}

export function loadDict() {
  return buildDict({ items: rd('data/items.json'), vendors: rd('data/vendors.json'), customers: rd('data/customers.json'), carriers: rd('data/carriers.json') });
}

async function main() {
  const { embed } = await loadModel();
  const dict = loadDict();
  const cat = rd('data/nl/intents.json');
  const today = rd('data/company.json').baseDate;
  const out = { model: 'multilingual-e5-small-ko-v2 (int8)', dim: 384, intents: [] };
  for (const it of cat.intents) {
    if (it.keyword) continue;
    const masked = it.examples.map(e => extract(e, dict, today).masked);
    const vecs = await embed(masked);
    out.intents.push({ id: it.id, masked, vectors: vecs.map(v => Array.from(v, x => Math.round(x * 10000) / 10000)) });
    process.stdout.write('.');
  }
  fs.writeFileSync(path.join(ROOT, 'data/nl/intent_bank.json'), JSON.stringify(out));
  console.log('\nintent_bank.json', out.intents.length, 'intents');
}

if (process.argv[1] && process.argv[1].endsWith('build_bank.mjs')) main();
