// 평가셋 원천: 질의 의도(정답 명세) × 표현 틀
// 자리표시: {P} 기간 표현, {N} 개수, {V} 공급처, {C} 납품처, {I} 품목, {T} 운송사
// seen 의도는 표현 틀 0~2를 캐시 채움·S1에, 3~5를 S2(처음 보는 의역)에 쓴다.
// unseen 의도는 캐시에 한 번도 들어가지 않으며 S3(처음 보는 슬롯 조합)에만 쓴다.
// 정답 명세의 limit: 정렬이 없으면 0, '{N}'은 문장에 넣은 숫자.

const D = (dataset, group_by, metric, sort, limit, extra) => Object.assign({ dataset, group_by, metric, sort: sort || null, limit: limit ?? 0 }, extra || {});

export const INTENTS = [
  // ── 입고 ─────────────────────────────
  { id: 'in_vendor_qty_top', seen: true, spec: D('inbound', 'vendor', 'sum_qty', 'desc', '{N}'), t: [
    '{P} 입고 수량 기준 공급처 상위 {N}곳',
    '{P} 공급처별 입고 수량 상위 {N}개 보여줘',
    '{P} 입고 수량이 많은 공급처 {N}곳 알려줘',
    '{P} 물건을 제일 많이 대준 업체 {N}군데 뽑아줘',
    '{P} 어느 협력사에서 많이 받았는지 {N}위까지',
    '{P} 납입 물량 많은 매입처 톱{N}'] },
  { id: 'in_vendor_count', seen: true, spec: D('inbound', 'vendor', 'count'), t: [
    '{P} 공급처별 입고 건수',
    '{P} 입고 건수를 공급처별로 보여줘',
    '{P} 공급처마다 입고 몇 건씩인지',
    '{P} 업체별로 몇 번씩 납품 들어왔는지 정리해줘',
    '{P} 협력사별 입하 횟수',
    '{P} 매입처 기준으로 입고 횟수 집계'] },
  { id: 'in_date_count_max', seen: true, spec: D('inbound', 'date', 'count', 'desc', 1), t: [
    '{P} 입고가 가장 많았던 날은?',
    '{P} 입고 건수가 제일 많은 날',
    '{P} 입고 제일 많았던 날짜 알려줘',
    '{P} 하역이 제일 몰린 날이 언제야',
    '{P} 물건이 가장 많이 들어온 하루는',
    '{P} 입하 피크였던 날짜'] },
  { id: 'in_month_count', seen: true, spec: D('inbound', 'month', 'count'), t: [
    '{P} 월별 입고 건수',
    '{P} 입고 건수를 월별로 보여줘',
    '{P} 달별 입고 건수 추이',
    '{P} 매달 몇 번씩 입고됐는지',
    '{P} 한 달 단위로 입하 횟수 집계해줘',
    '{P} 입고 횟수 월간 추이'] },
  { id: 'in_none_amount', seen: true, spec: D('inbound', 'none', 'sum_amount'), t: [
    '{P} 입고 총 금액',
    '{P} 입고 금액 합계 알려줘',
    '{P} 입고된 금액 전체 합계',
    '{P} 들어온 물건 값이 다 해서 얼마야',
    '{P} 매입 입고액 총액',
    '{P} 입하분 금액 전부 더하면'] },
  { id: 'in_vendor_none_qty', seen: true, spec: D('inbound', 'none', 'sum_qty', null, 0, { vendor: '{V}' }), t: [
    '{V}에서 {P} 들어온 총 수량',
    '{P} {V} 입고 수량 합계',
    '{P} {V}에서 입고된 수량 전체',
    '{V}가 {P} 보내준 물량 다 합치면',
    '{P} {V} 납품분 개수 총합',
    '{P} {V}로부터 받은 게 모두 몇 개야'] },
  { id: 'in_item_qty_top_vendor', seen: true, spec: D('inbound', 'item', 'sum_qty', 'desc', 1, { vendor: '{V}' }), t: [
    '{P} {V}가 가장 많이 납품한 품목',
    '{P} {V}에서 제일 많이 들어온 부품',
    '{P} {V} 입고 품목 중 수량 가장 많은 것',
    '{V}가 {P} 주로 대준 물건 1위',
    '{P} {V} 납품 물량 최다 아이템',
    '{P} {V}한테 받은 것 중에 뭐가 제일 많아'] },
  { id: 'in_weekday_count', seen: true, spec: D('inbound', 'weekday', 'count'), t: [
    '{P} 요일별 입고 건수',
    '{P} 입고 건수를 요일별로',
    '{P} 무슨 요일에 입고가 몇 건인지',
    '{P} 월화수목금 입하 횟수 비교',
    '{P} 요일마다 납품 들어온 횟수',
    '{P} 입하 요일 분포'] },

  // ── 출고 ─────────────────────────────
  { id: 'out_item_qty_top', seen: true, spec: D('outbound', 'item', 'sum_qty', 'desc', '{N}'), t: [
    '{P} 출고 수량이 가장 많은 품목 상위 {N}개',
    '{P} 품목별 출고 수량 상위 {N}',
    '{P} 출고 많이 된 품목 {N}개',
    '{P} 제일 잘 나간 부품 {N}가지',
    '{P} 많이 팔린 물건 베스트 {N}',
    '{P} 판매량 톱{N} 아이템'] },
  { id: 'out_customer_amount_rank', seen: true, spec: D('outbound', 'customer', 'sum_amount', 'desc', 0), t: [
    '{P} 거래처별 출고 금액 순위',
    '{P} 납품처 출고 금액 순위 보여줘',
    '{P} 출고 금액 기준 거래처 랭킹',
    '{P} 어느 정비소가 돈 많이 썼는지 순서대로',
    '{P} 고객사 매출 순위',
    '{P} 손님별 매출 랭킹'] },
  { id: 'out_month_count_max', seen: true, spec: D('outbound', 'month', 'count', 'desc', 1), t: [
    '{P} 출고가 가장 많았던 달',
    '{P} 출고 건수가 제일 많은 달은?',
    '{P} 월 중에서 출고 가장 많았던 때',
    '{P} 제일 바빴던 달이 언제야 출하 기준',
    '{P} 내보낸 횟수 최고였던 달',
    '{P} 출하 최다 월'] },
  { id: 'out_weekday_count_max', seen: true, spec: D('outbound', 'weekday', 'count', 'desc', 1), t: [
    '{P} 어느 요일에 출고가 제일 많아?',
    '{P} 출고 건수 가장 많은 요일',
    '{P} 출고 많은 요일 하나만',
    '{P} 무슨 요일이 출하로 제일 바빠',
    '{P} 나가는 물건이 몰리는 요일',
    '{P} 출하 피크 요일'] },
  { id: 'out_customer_none_count', seen: true, spec: D('outbound', 'none', 'count', null, 0, { customer: '{C}' }), t: [
    '{C}로 {P} 나간 출고 몇 건이야',
    '{P} {C} 출고 건수',
    '{P} {C}에 출고된 건수 합계',
    '{C} 쪽으로 {P} 몇 번 보냈어',
    '{P} {C} 앞으로 출하 횟수',
    '{P} {C}에 납품 나간 횟수 전체'] },
  { id: 'out_item_qty_top_customer', seen: true, spec: D('outbound', 'item', 'sum_qty', 'desc', 1, { customer: '{C}' }), t: [
    '{P} {C}가 가장 많이 가져간 품목',
    '{P} {C} 출고 품목 중 수량 제일 많은 것',
    '{P} {C}에 가장 많이 나간 부품',
    '{C}에서 {P} 제일 많이 주문한 물건',
    '{P} {C} 최다 구매 아이템',
    '{P} {C}가 주로 사 가는 거 1위'] },
  { id: 'out_date_count', seen: true, spec: D('outbound', 'date', 'count'), t: [
    '{P} 일별 출고 건수',
    '{P} 출고 건수를 날짜별로',
    '{P} 날짜별 출고 건수 보여줘',
    '{P} 하루하루 몇 건씩 나갔는지',
    '{P} 데일리 출하 횟수',
    '{P} 매일 출하 몇 번 했는지 정리'] },
  { id: 'out_none_amount', seen: true, spec: D('outbound', 'none', 'sum_amount'), t: [
    '{P} 출고 총 금액',
    '{P} 출고 금액 합계',
    '{P} 출고된 금액 전체 얼마야',
    '{P} 매출 다 합치면 얼마',
    '{P} 판매액 총합',
    '{P} 팔아서 번 돈 전부'] },
  { id: 'out_item_none_qty', seen: true, spec: D('outbound', 'none', 'sum_qty', null, 0, { item: '{I}' }), t: [
    '{I} {P} 출고 수량 합계',
    '{P} {I} 출고된 수량 전체',
    '{P} {I} 몇 개 나갔어',
    '{P} {I} 판매 개수 총합',
    '{I}는 {P} 다 해서 몇 개 팔렸어',
    '{P} {I} 출하량'] },
  { id: 'out_category_amount', seen: true, spec: D('outbound', 'category', 'sum_amount'), t: [
    '{P} 분류별 출고 금액',
    '{P} 출고 금액을 품목분류별로',
    '{P} 카테고리별 출고 금액 보여줘',
    '{P} 제동 필터 전장 이런 종류마다 매출',
    '{P} 부품 종류별 판매액',
    '{P} 군별 매출 비교'] },

  // ── 배송 ─────────────────────────────
  { id: 'ship_carrier_count', seen: true, spec: D('shipments', 'carrier', 'count'), t: [
    '{P} 운송사별 배송 건수',
    '{P} 배송 건수를 운송사별로 비교',
    '{P} 운송사마다 배송 몇 건',
    '{P} 택배사별로 몇 건씩 실어 날랐는지',
    '{P} 배송 업체별 운송 물량 건수',
    '{P} 기사님 회사별 운송 횟수'] },
  { id: 'ship_carrier_late_max', seen: true, spec: D('shipments', 'carrier', 'count', 'desc', 1, { status: '지연' }), t: [
    '{P} 지연이 가장 많은 운송사는?',
    '{P} 운송사 중 지연 건수 제일 많은 곳',
    '{P} 지연 배송 가장 많은 운송사',
    '{P} 제일 늦게 갖다주는 택배사',
    '{P} 약속 시간 자주 어긴 배송 업체 1위',
    '{P} 늑장 배달 최다 업체'] },
  { id: 'ship_date_count_min', seen: true, spec: D('shipments', 'date', 'count', 'asc', 1), t: [
    '{P} 배송이 가장 적었던 날',
    '{P} 배송 건수 제일 적은 날',
    '{P} 배송 적었던 날짜 하나',
    '{P} 차가 제일 한가했던 날',
    '{P} 운송 물량 바닥 찍은 날',
    '{P} 배달 최저였던 하루'] },
  { id: 'ship_carrier_none_count', seen: true, spec: D('shipments', 'none', 'count', null, 0, { carrier: '{T}' }), t: [
    '{T} {P} 배송 몇 건',
    '{P} {T} 배송 건수',
    '{P} {T}가 배송한 건수 합계',
    '{P} {T} 차로 나간 거 몇 번이야',
    '{T}가 {P} 실어간 횟수',
    '{P} {T} 운송 실적 건수'] },

  // ── 재고 ─────────────────────────────
  { id: 'inv_category_amount', seen: true, spec: D('inventory', 'category', 'sum_amount'), t: [
    '분류별 재고 금액',
    '재고 금액을 품목분류별로',
    '카테고리별 재고 금액 보여줘',
    '창고에 쌓인 물건 값을 종류별로',
    '부품 군마다 보유 자산 가치',
    '종류별로 들고 있는 물건 금액'] },
  { id: 'inv_item_qty_top', seen: true, spec: D('inventory', 'item', 'sum_qty', 'desc', '{N}'), t: [
    '재고 수량이 가장 많은 품목 {N}개',
    '품목별 재고 수량 상위 {N}',
    '재고 많은 품목 {N}개 알려줘',
    '창고에 제일 많이 쌓여 있는 부품 {N}가지',
    '보유량 톱{N} 아이템',
    '가장 많이 남아 있는 물건 {N}개'] },
  { id: 'inv_warehouse_qty', seen: true, spec: D('inventory', 'warehouse', 'sum_qty'), t: [
    '창고별 재고 수량',
    '재고 수량을 창고별로',
    '창고마다 재고 수량 보여줘',
    'A동 B동 각각 물건 몇 개씩 있어',
    '보관 구역별 보유 개수',
    '센터 동별 적치 수량'] },

  // ── unseen: 캐시에 없는 조합 (S3 전용) ──────────────
  { id: 'u_in_item_amount_top', seen: false, spec: D('inbound', 'item', 'sum_amount', 'desc', '{N}'), t: [
    '{P} 입고 금액 기준 품목 상위 {N}개',
    '{P} 입고 금액이 큰 품목 {N}개',
    '{P} 들어온 물건 중 금액 큰 것 {N}가지',
    '{P} 매입액 많은 부품 톱{N}',
    '{P} 입하 금액 순 품목 {N}위까지'] },
  { id: 'u_in_month_amount', seen: false, spec: D('inbound', 'month', 'sum_amount'), t: [
    '{P} 월별 입고 금액',
    '{P} 입고 금액을 월별로 보여줘',
    '{P} 매달 매입 금액 추이',
    '{P} 달마다 들어온 물건 값',
    '{P} 월간 입하 금액'] },
  { id: 'u_out_carrier_qty', seen: false, spec: D('outbound', 'carrier', 'sum_qty'), t: [
    '{P} 운송사별 출고 수량',
    '{P} 출고 수량을 운송사별로',
    '{P} 택배사마다 내보낸 물량',
    '{P} 배송 업체별 출하 개수',
    '{P} 운송사 기준 출고 개수 집계'] },
  { id: 'u_out_customer_count_min', seen: false, spec: D('outbound', 'customer', 'count', 'asc', 1), t: [
    '{P} 출고 건수가 가장 적은 거래처',
    '{P} 출고 가장 적었던 납품처',
    '{P} 제일 뜸하게 주문한 정비소',
    '{P} 거래 횟수 최저 고객',
    '{P} 출하 횟수 꼴찌 고객사'] },
  { id: 'u_out_weekday_amount', seen: false, spec: D('outbound', 'weekday', 'sum_amount'), t: [
    '{P} 요일별 출고 금액',
    '{P} 출고 금액을 요일별로',
    '{P} 요일마다 매출 얼마인지',
    '{P} 무슨 요일에 얼마어치 팔렸는지',
    '{P} 판매액 요일 분포'] },
  { id: 'u_ship_customer_count_top', seen: false, spec: D('shipments', 'customer', 'count', 'desc', '{N}'), t: [
    '{P} 배송 건수가 많은 거래처 상위 {N}곳',
    '{P} 납품처별 배송 건수 상위 {N}',
    '{P} 배송 많이 받은 고객 {N}곳',
    '{P} 택배 제일 자주 받은 정비소 {N}군데',
    '{P} 배달 횟수 톱{N} 손님'] },
  { id: 'u_ship_month_count', seen: false, spec: D('shipments', 'month', 'count'), t: [
    '{P} 월별 배송 건수',
    '{P} 배송 건수를 월별로',
    '{P} 매달 배송 몇 건인지',
    '{P} 달마다 실어 나른 횟수',
    '{P} 월간 운송 실적'] },
  { id: 'u_inv_category_qty_max', seen: false, spec: D('inventory', 'category', 'sum_qty', 'desc', 1), t: [
    '재고 수량이 가장 많은 분류',
    '품목분류 중 재고 수량 제일 많은 것',
    '어떤 종류 부품이 제일 많이 쌓여 있어',
    '보유 개수 최다 카테고리',
    '창고에 제일 많은 부품 군'] },
  { id: 'u_inv_warehouse_amount', seen: false, spec: D('inventory', 'warehouse', 'sum_amount'), t: [
    '창고별 재고 금액',
    '재고 금액을 창고별로',
    '창고마다 보유 자산 가치',
    '동별로 쌓인 물건 값',
    '보관 구역별 재고액'] },
  { id: 'u_in_category_count', seen: false, spec: D('inbound', 'category', 'count'), t: [
    '{P} 분류별 입고 건수',
    '{P} 입고 건수를 카테고리별로',
    '{P} 부품 종류마다 입고 몇 건',
    '{P} 군별 입하 횟수',
    '{P} 종류별로 몇 번씩 들어왔는지'] }
];

// 기간 표현 (재고는 기간 없음). 빈 문자열은 기간 언급 없음(기본 최근 3개월).
export const PERIODS = ['최근 3개월', '지난달', '이번 달', '지난주', '이번 주', '최근 30일', '10월', '9월', '올해', '최근 2주', '최근 2개월', ''];
export const NS = [3, 5, 10];

// S4: 두절 직전에 추가되는 기준정보 (기존 캐시 키에 없던 이름)
export const NEW_MASTER = {
  vendors: [{ code: 'V101', name: '새한정밀', type: '공급처', category: '엔진' }, { code: 'V102', name: '유성케미칼', type: '공급처', category: '오일·케미컬' }],
  customers: [{ code: 'C101', name: '희망모터스', type: '납품처' }, { code: 'C102', name: '세움카센터', type: '납품처' }],
  items: [{ code: 'EV-9001', name: '전기차 충전케이블', category: '전장', price: 210000 }, { code: 'EV-9002', name: '고전압 퓨즈', category: '전장', price: 45000 }],
  carriers: [{ code: 'T06', name: '번개로지텍' }]
};
