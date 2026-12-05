// 임베딩 계산 핵심: 토큰화 → 모델 실행 → 평균 풀링 → 정규화
// 브라우저 워커(onnxruntime-web)와 Node 도구(onnxruntime-node)가 같은 코드를 쓴다.
export const PREFIX = 'query: ';
export const MAX_LEN = 128;

export async function embedBatch(texts, tok, session, Tensor) {
  const enc = texts.map(t => {
    const e = tok.encode(PREFIX + t);
    let ids = e.ids, mask = e.attention_mask;
    if (ids.length > MAX_LEN) { ids = ids.slice(0, MAX_LEN - 1).concat(ids[ids.length - 1]); mask = mask.slice(0, MAX_LEN); }
    return { ids, mask };
  });
  const L = Math.max(...enc.map(e => e.ids.length));
  const B = enc.length;
  const ids = new BigInt64Array(B * L), am = new BigInt64Array(B * L);
  enc.forEach((e, b) => e.ids.forEach((v, i) => { ids[b * L + i] = BigInt(v); am[b * L + i] = BigInt(e.mask[i]); }));
  const feeds = { input_ids: new Tensor('int64', ids, [B, L]), attention_mask: new Tensor('int64', am, [B, L]) };
  if (session.inputNames.includes('token_type_ids')) feeds.token_type_ids = new Tensor('int64', new BigInt64Array(B * L), [B, L]);
  const out = (await session.run(feeds))[session.outputNames[0]];
  const D = out.dims[2], data = out.data;
  const vecs = [];
  for (let b = 0; b < B; b++) {
    const v = new Float32Array(D);
    let n = 0;
    for (let i = 0; i < L; i++) {
      if (am[b * L + i] === 0n) continue;
      n++;
      const off = (b * L + i) * D;
      for (let j = 0; j < D; j++) v[j] += data[off + j];
    }
    let norm = 0;
    for (let j = 0; j < D; j++) { v[j] /= n; norm += v[j] * v[j]; }
    norm = Math.sqrt(norm);
    for (let j = 0; j < D; j++) v[j] /= norm;
    vecs.push(v);
  }
  return vecs;
}
