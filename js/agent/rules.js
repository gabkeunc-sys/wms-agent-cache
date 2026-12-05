// 질의 문장에서 규칙으로 확정할 수 있는 조건을 뽑는다.
// 확정한 값은 에이전트(LLM)에 [확정 조건]으로 넘기고, 실행 직전에 LLM 출력보다 우선 적용한다.

const pad = n => String(n).padStart(2, '0');
const ymd = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
function add(today, n) { const [y, m, d] = today.split('-').map(Number); return ymd(new Date(y, m - 1, d + n)); }
function addMonths(today, k) { const [y, m, d] = today.split('-').map(Number); return ymd(new Date(y, m - 1 + k, d + 1)); }

// 기간: slots.js가 못 읽는 "최근 N개월/N주", "N월", "올해" 등을 보완
export function period(text, today, slotDate) {
  let m;
  if ((m = text.match(/(최근|지난)\s*(\d{1,2})\s*개월/))) return { from: addMonths(today, -Number(m[2])), to: today, label: m[0] };
  if ((m = text.match(/(최근|지난)\s*(\d{1,2})\s*주/))) return { from: add(today, -7 * Number(m[2]) + 1), to: today, label: m[0] };
  if ((m = text.match(/(최근|지난)\s*(\d{1,3})\s*일/))) return { from: add(today, -Number(m[2]) + 1), to: today, label: m[0] };
  if (/(최근\s*한\s*달)/.test(text)) return { from: addMonths(today, -1), to: today, label: '최근 한 달' };
  if (/(올해|금년)/.test(text)) return { from: today.slice(0, 4) + '-01-01', to: today, label: '올해' };
  if ((m = text.match(/(?<!\d)(\d{1,2})\s*월(?!\s*\d{1,2}\s*일)/)) && !/(월별|매월)/.test(m[0])) {
    const y = Number(today.slice(0, 4)), mo = Number(m[1]);
    const yy = mo > Number(today.slice(5, 7)) ? y - 1 : y;
    return { from: yy + '-' + pad(mo) + '-01', to: ymd(new Date(yy, mo, 0)), label: m[0] };
  }
  if (slotDate) return { from: slotDate.from, to: slotDate.to, label: '' };
  return null;
}

// 질의 구조 힌트 (확실한 표현만). text는 개체 이름을 일반 낱말로 바꾼 문장을 넘긴다.
export function hints(text) {
  const h = {};
  if (/입고|들어온|들어왔/.test(text)) h.dataset = 'inbound';
  if (/출고|나간|내보낸|가져간|팔린/.test(text)) h.dataset = 'outbound';
  if (/배송|지연|운송장|도착/.test(text)) h.dataset = 'shipments';
  if (/재고|보관/.test(text) && !/(입고|출고|배송)/.test(text)) h.dataset = 'inventory';
  if (/금액|매출|원어치/.test(text)) h.metric = 'sum_amount';
  else if (/수량|몇\s*개|개수|물량/.test(text)) h.metric = 'sum_qty';
  else if (/몇\s*건|건수/.test(text)) h.metric = 'count';
  let m;
  if ((m = text.match(/상위\s*(\d{1,2})/)) || (m = text.match(/(?:톱|TOP|top)\s*(\d{1,2})/)) || (m = text.match(/(\d{1,2})\s*개(?!월)(?:만)?\s*(?:보여|알려|뽑아)?/))) {
    if (/상위|톱|top|가장|많은|순위/i.test(text)) { h.sort = 'desc'; h.limit = Number(m[1]); }
  }
  if (/(가장|제일)\s*(많|큰|높|자주)/.test(text)) { h.sort = 'desc'; if (!h.limit) h.limit = 1; }
  if (/(가장|제일)\s*(적|작|낮|드물)/.test(text)) { h.sort = 'asc'; if (!h.limit) h.limit = 1; }
  if (/순위|랭킹/.test(text) && !h.sort) { h.sort = 'desc'; h.limit = 0; }
  const BY = { 날짜: 'date', 일: 'date', 일자: 'date', 월: 'month', 달: 'month', 요일: 'weekday', 공급처: 'vendor', 공급사: 'vendor', 거래처: 'customer', 납품처: 'customer', 고객: 'customer',
    품목: 'item', 부품: 'item', 제품: 'item', 분류: 'category', 카테고리: 'category', 운송사: 'carrier', 택배사: 'carrier', 창고: 'warehouse', 상태: 'status' };
  const byM = text.match(/([가-힣]+)별/);
  if (byM && BY[byM[1]]) h.group_by = BY[byM[1]];
  else if (/요일/.test(text)) h.group_by = 'weekday';
  else if (/월별|달별|매월|(가장|제일)\s*\S*\s*(달|월)(은|이|을|\?|$)/.test(text)) h.group_by = 'month';
  else if (/일별|날짜별|(많|적)(았|었)?던\s*날|(많|적)은\s*날|하루/.test(text)) h.group_by = 'date';
  else if (/공급처|공급사|매입처/.test(text)) h.group_by = 'vendor';
  else if (/거래처|납품처|고객/.test(text)) h.group_by = 'customer';
  else if (/운송사|택배사|배송사/.test(text)) h.group_by = 'carrier';
  else if (/분류|카테고리/.test(text)) h.group_by = 'category';
  else if (/창고별/.test(text)) h.group_by = 'warehouse';
  else if (/품목|부품|제품/.test(text)) h.group_by = 'item';
  if (/지연/.test(text)) h.status = '지연';
  // 묶음 표시가 없고 합계·건수 하나만 묻는 문장
  if (!h.group_by && /(합계|총|전체|모두|몇\s*건|몇\s*개|얼마)/.test(text) && !h.sort) h.group_by = 'none';
  // 정렬·개수 표현이 없으면 개수 제한을 두지 않는다
  if (!h.sort) h.limit = 0;
  return h;
}

// LLM 질의 명세와 규칙 힌트를 합친다. 규칙이 확정한 항목이 우선한다.
export function merge(llm, h) {
  const s = Object.assign({}, llm || {});
  for (const k of ['dataset', 'metric', 'group_by', 'sort', 'status']) if (h[k] !== undefined) s[k] = h[k];
  if (h.limit !== undefined) s.limit = h.limit;
  if (s.group_by === 'none') { delete s.sort; s.limit = 0; }
  return s;
}

// 데이터 질의(분석) 문장 판별: 분석 표현이 있고 업무 처리 동사가 없을 때
const ANALYTIC_RE = /(가장|제일|상위|톱\s*\d|top\s*\d|순위|랭킹|합계|총\s*(수량|금액|건수)|총액|평균|몇\s*건|건수|[가-힣]별(로|\s|$)|비교|집계|통계|추이|얼마나\s*(많|들어|나))/i;
const ACTION_RE = /(등록|지시|확정|옮겨|이동해|이동\s*처리|취소|보내|발송|출고해|입고해|인쇄|출력|엑셀|다운로드)/;
const RATE_RE = /[가-힣](률|율)/;   // 정시 배송률 같은 비율 지표는 전용 화면이 계산한다
export function isAnalytic(text) {
  return ANALYTIC_RE.test(text) && !ACTION_RE.test(text) && !RATE_RE.test(text);
}
