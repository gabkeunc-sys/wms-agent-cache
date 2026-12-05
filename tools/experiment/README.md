# 두절 시뮬레이션 실험

```bash
cd tools && npm install && cd ..
node tools/testsets/build.mjs          # 평가셋 (이미 저장소에 있음)
node tools/experiment/run.mjs           # B1, B2, P1, P1d, P2 (약 30초, 인터넷 불필요)
node tools/experiment/run.mjs --local   # + B3, P2L: Qwen3.5-0.8B 가중치가 models/ 또는 LLM_MODELS에 있어야 함
node tools/experiment/run.mjs --cloud   # + UB: 클라우드 상한. OPENAI_API_KEY(또는 tools/cloud/.env.local)가 있으면 OpenAI gpt-6.2-astra, 없으면 Claude
node tools/experiment/run.mjs --cloud-fill  # 로그로 캐시를 채울 때 정답 대신 실제 Claude 해석 사용
```

결과는 `tools/experiment/results/results.json`(요약, τ 곡선, McNemar)과 `rows_D30.json`(문항별)에 저장된다.

브라우저 앱에서 클라우드 상한을 쓰려면 `node tools/cloud/server.mjs`를 띄우고 앱 주소에 `?cloud=http://localhost:8787`을 붙인다. `?offline=1`이나 화면의 토글로 두절을 흉내 낸다.

## 조건

| 조건 | 내용 |
| --- | --- |
| B1 | 규칙만. 빈칸은 기본값 |
| B2 | 답변 캐시(GPTCache 방식). 원문 임베딩이 가장 가까운 로그 질문의 답변을 그대로 돌려줌 |
| B3 | 로컬 Qwen3.5-0.8B가 빈칸을 채움 (`--local`) |
| P1 | 명세 캐시. 확신 부족이면 보류 |
| P1d | 명세 캐시. 확신 부족이면 기본값 |
| P2 | 명세 캐시 + 의도 목록 사전 채움 |
| P2L | P2 + 캐시 미스 때 로컬 LLM (`--local`) |
| UB | 클라우드 LLM 상한 (`--cloud`) |

정답 판정은 답변 기준이다. 예측 명세와 정답 명세를 같은 데이터에 실행해 결과 행이 같으면 정답이다. S4는 기준정보·입출고가 바뀐 뒤의 데이터(`world.mjs`의 `makeAfter`)로 판정한다.

## 가정

- 로그로 캐시를 채울 때 클라우드 LLM이 정답 명세를 냈다고 본다(오라클). `--cloud-fill`로 실제 해석을 쓸 수 있다.
- P2의 사전 채움은 LLM 의역이 아니라 의도 목록의 표현 틀(0~2)로 만든 문장이다.
