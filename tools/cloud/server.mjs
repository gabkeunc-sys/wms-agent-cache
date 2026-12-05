// 브라우저 앱용 클라우드 해석 엔드포인트: node tools/cloud/server.mjs [포트=8787]
// 앱 주소에 ?cloud=http://localhost:8787 을 붙이면 agent.js가 POST {question, cond, need, today} → {args}로 호출한다.
import http from 'node:http';
import { askCloud as askClaude, MODEL } from './index.mjs';
const PORT = Number(process.argv[2]) || 8787;
http.createServer(async (req, res) => {
  res.setHeader('access-control-allow-origin', '*');
  res.setHeader('access-control-allow-headers', 'content-type');
  if (req.method === 'OPTIONS') return res.end();
  if (req.method !== 'POST') { res.statusCode = 405; return res.end(); }
  let body = '';
  for await (const c of req) body += c;
  try {
    const q = JSON.parse(body);
    const out = await askClaude(q);
    res.setHeader('content-type', 'application/json');
    res.end(JSON.stringify({ args: out.args, ms: out.ms, model: MODEL }));
  } catch (e) {
    res.statusCode = 502;
    res.end(JSON.stringify({ error: String(e.message || e) }));
  }
}).listen(PORT, () => console.log('클라우드 해석 엔드포인트', 'http://localhost:' + PORT, MODEL));
