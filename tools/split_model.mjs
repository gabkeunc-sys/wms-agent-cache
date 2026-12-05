// 큰 모델 파일을 GitHub 100MB 한도 아래 조각으로 나눈다.
// 사용: node tools/split_model.mjs <폴더> [조각MB=90]
// 90MB를 넘는 파일 X마다 X.part0, X.part1, ...과 X.parts.json을 만들고 원본 X는 지운다.
// 브라우저에서는 js/agent/llm.worker.js의 env.fetch가 조각을 이어 붙인다.
import fs from 'node:fs';
import path from 'node:path';
const dir = process.argv[2];
const size = (Number(process.argv[3]) || 90) * 1024 * 1024;
if (!dir) { console.error('사용: node tools/split_model.mjs <폴더> [조각MB]'); process.exit(1); }
const walk = d => fs.readdirSync(d, { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]);
for (const f of walk(dir)) {
  if (/\.part\d+$|\.parts\.json$/.test(f)) continue;
  const st = fs.statSync(f);
  if (st.size <= size) continue;
  const fd = fs.openSync(f, 'r');
  const parts = [];
  for (let off = 0, i = 0; off < st.size; off += size, i++) {
    const n = Math.min(size, st.size - off);
    const buf = Buffer.alloc(n);
    fs.readSync(fd, buf, 0, n, off);
    const name = path.basename(f) + '.part' + i;
    fs.writeFileSync(path.join(path.dirname(f), name), buf);
    parts.push({ file: name, size: n });
  }
  fs.closeSync(fd);
  fs.writeFileSync(f + '.parts.json', JSON.stringify({ file: path.basename(f), size: st.size, parts }, null, 1));
  fs.unlinkSync(f);
  console.log(f, (st.size / 1048576).toFixed(1) + 'MB →', parts.length, '조각');
}
