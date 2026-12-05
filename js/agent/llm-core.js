// LLM 프롬프트·도구 정의·출력 해석 (브라우저 워커와 Node 측정 도구 공용)

const PROPS = {
  dataset: { type: 'string', enum: ['inbound', 'outbound', 'shipments', 'inventory'], description: 'inbound=입고·납품받은, outbound=출고·나간·팔린·가져간, shipments=배송·지연·운송사, inventory=현재 재고' },
  group_by: { type: 'string', enum: ['date', 'month', 'weekday', 'vendor', 'customer', 'item', 'category', 'carrier', 'warehouse', 'none'], description: '묶는 기준. 날=date, 달·월=month, 요일=weekday, 공급처=vendor, 납품처·거래처=customer, 품목·부품=item, 분류=category, 운송사=carrier, 창고=warehouse, 합계 하나=none' },
  metric: { type: 'string', enum: ['count', 'sum_qty', 'sum_amount'], description: '건수=count, 수량·많이 팔린·많이 납품한=sum_qty, 금액·매출=sum_amount' }
};

export const SYS = `너는 물류센터 WMS 데이터 분석 에이전트다. 사용자의 질문에서 [확정 조건]에 없는 빈칸만 query_data 도구 호출로 채운다.
규칙:
- 입고·납품받은=inbound, 출고·나간·팔린·가져간=outbound, 배송·지연·운송사=shipments, 재고=inventory.
- 물건이 많이 팔렸다·많이 가져갔다·많이 납품했다처럼 양을 묻으면 metric=sum_qty, 금액·매출이면 sum_amount, 건·횟수면 count.
- 날=date, 달·월=month, 요일=weekday, 공급처=vendor, 거래처·납품처=customer, 품목·부품=item, 분류=category, 운송사=carrier. 합계 하나만 물으면 none.
예시:
질문: 지난주 가장 많이 팔린 부품 → query_data(dataset=outbound, metric=sum_qty)
질문: 세진필터 이번 달 입고 금액 합계 → query_data(dataset=inbound, metric=sum_amount)
질문: 최근 출고가 가장 적은 거래처 → query_data(metric=count)`;

export function toolsFor(need) {
  const props = {};
  for (const k of need) if (PROPS[k]) props[k] = PROPS[k];
  return [{ type: 'function', function: { name: 'query_data', description: '물류 데이터 집계 질의의 빈칸을 채운다.', parameters: { type: 'object', properties: props, required: need.filter(k => PROPS[k]) } } }];
}

export function messagesFor(question, cond, today) {
  return [{ role: 'system', content: SYS + '\n오늘은 ' + today + '이다.' }, { role: 'user', content: question + '\n[확정 조건] ' + cond }];
}

export function parse(gen) {
  const m = gen.match(/<tool_call>([\s\S]*?)(<\/tool_call>|$)/);
  if (!m) return null;
  const body = m[1].trim();
  if (body.startsWith('{')) { try { const j = JSON.parse(body); return j.arguments || null; } catch (e) { return null; } }
  const args = {};
  for (const p of body.matchAll(/<parameter=(\w+)>\s*([\s\S]*?)\s*<\/parameter>/g)) args[p[1]] = /^\d+$/.test(p[2]) ? Number(p[2]) : p[2];
  return args;
}

// 허용 값만 남긴다
export function clean(args, need) {
  const out = {};
  for (const k of need) if (args && PROPS[k] && PROPS[k].enum.includes(args[k])) out[k] = args[k];
  return out;
}
