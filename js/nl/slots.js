// 슬롯 추출과 마스킹: 문장에서 품목·거래처·수량·날짜·번호를 찾아내고 일반 낱말로 바꾼다.
// 브라우저와 Node(의도 벡터 사전 계산)에서 같은 코드를 쓴다.

const pad = n => String(n).padStart(2, '0');
const ymd = dt => dt.getFullYear() + '-' + pad(dt.getMonth() + 1) + '-' + pad(dt.getDate());
function shift(today, n) { const [y, m, d] = today.split('-').map(Number); return ymd(new Date(y, m - 1, d + n)); }
function weekRange(today, w) {
  const [y, m, d] = today.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  const mon = (dt.getDay() + 6) % 7;
  return [shift(today, -mon + 7 * w), shift(today, -mon + 7 * w + 6)];
}
function monthRange(today, k) {
  const [y, m] = today.split('-').map(Number);
  const a = new Date(y, m - 1 + k, 1), b = new Date(y, m + k, 0);
  return [ymd(a), ymd(b)];
}

export const MASK = { item: '부품', vendor: '공급업체', customer: '거래처', carrier: '운송사', wh: '창고', loc: '위치', qty: '수량', date: '날짜',
  waybill: '운송장번호', inboundNo: '입고번호', outboundNo: '출고번호' };
const SLOT_LABEL = { item: '품목', vendor: '공급처', customer: '납품처', carrier: '운송사', wh: '창고', loc: '로케이션', qty: '수량', date: '날짜',
  waybill: '운송장', inboundNo: '입고번호', outboundNo: '출고번호', status: '상태', txType: '수불유형' };
export const slotLabel = k => SLOT_LABEL[k] || k;

const STATUS = ['부분입고', '입고완료', '검수완료', '출고완료', '배송완료', '간선이동', '검수중', '피킹중', '배송중', '취소', '지연', '집하'];

export function buildDict(db) {
  const ent = [];
  for (const it of db.items) {
    const names = new Set([it.name, ...(it.aliases || [])]);
    for (const n of names) ent.push({ type: 'item', text: n, code: it.code, name: it.name });
  }
  for (const v of db.vendors) ent.push({ type: 'vendor', text: v.name, code: v.code, name: v.name });
  for (const c of db.customers) ent.push({ type: 'customer', text: c.name, code: c.code, name: c.name });
  for (const c of db.carriers) ent.push({ type: 'carrier', text: c.name, code: c.code, name: c.name });
  ent.sort((a, b) => b.text.length - a.text.length);
  return { ent, whs: db.warehouses || ['A', 'B', 'C', 'D', 'E'] };
}

// 문장 → { slots, masked, spans }
export function extract(text, dict, today) {
  let s = text;
  const taken = new Array(s.length).fill(false);
  const spans = [];
  const slots = {};
  const mark = (start, end, type, value, label) => {
    for (let i = start; i < end; i++) if (taken[i]) return false;
    for (let i = start; i < end; i++) taken[i] = true;
    spans.push({ start, end, type, value, label });
    return true;
  };
  const scan = (re, fn) => { let m; re.lastIndex = 0; while ((m = re.exec(s)) !== null) { fn(m); if (!re.global) break; } };

  // 번호류
  scan(/\bIN\d{10}\b/gi, m => mark(m.index, m.index + m[0].length, 'inboundNo', m[0].toUpperCase(), m[0].toUpperCase()));
  scan(/\bOB\d{10}\b/gi, m => mark(m.index, m.index + m[0].length, 'outboundNo', m[0].toUpperCase(), m[0].toUpperCase()));
  scan(/\b\d{4}-\d{4}\b/g, m => mark(m.index, m.index + m[0].length, 'waybill', m[0], m[0]));
  scan(/\b\d{4}-\d{2}-\d{2}\b/g, m => mark(m.index, m.index + m[0].length, 'date', { from: m[0], to: m[0] }, m[0]));
  scan(/\b([A-Ea-e])-(\d{2})-(\d{2})\b/g, m => { const c = m[0].toUpperCase(); mark(m.index, m.index + m[0].length, 'loc', c, c); });

  // 날짜 표현
  const T = today;
  const dateRules = [
    [/(그저께|그제)/g, () => [shift(T, -2), shift(T, -2)]],
    [/(오늘|금일|당일)/g, () => [T, T]],
    [/(내일|명일)/g, () => [shift(T, 1), shift(T, 1)]],
    [/(모레)/g, () => [shift(T, 2), shift(T, 2)]],
    [/(어제|전일)/g, () => [shift(T, -1), shift(T, -1)]],
    [/(이번\s*주|금주)/g, () => weekRange(T, 0)],
    [/(지난\s*주|전주|저번\s*주)/g, () => weekRange(T, -1)],
    [/(다음\s*주|차주)/g, () => weekRange(T, 1)],
    [/(이번\s*달|이달|금월)/g, () => monthRange(T, 0)],
    [/(지난\s*달|전월|저번\s*달)/g, () => monthRange(T, -1)],
    [/최근\s*(\d{1,2})\s*일/g, m => [shift(T, -Number(m[1]) + 1), T]],
    [/(\d{1,2})\s*월\s*(\d{1,2})\s*일/g, m => { const y = T.slice(0, 4); const v = y + '-' + pad(m[1]) + '-' + pad(m[2]); return [v, v]; }],
    [/(?<![\d-])(\d{1,2})\/(\d{1,2})(?![\d-])/g, m => { const y = T.slice(0, 4); const v = y + '-' + pad(m[1]) + '-' + pad(m[2]); return [v, v]; }]
  ];
  for (const [re, fn] of dateRules) scan(re, m => { const [from, to] = fn(m); mark(m.index, m.index + m[0].length, 'date', { from, to }, m[0].replace(/\s+/g, ' ')); });

  // 창고
  scan(/([A-Ea-e])\s*(창고|동)/g, m => mark(m.index, m.index + m[0].length, 'wh', m[1].toUpperCase(), m[1].toUpperCase() + '창고'));

  // 사전 개체 (긴 이름 우선)
  for (const e of dict.ent) {
    let from = 0, i;
    while ((i = s.indexOf(e.text, from)) >= 0) {
      mark(i, i + e.text.length, e.type, e.code, e.name);
      from = i + e.text.length;
    }
  }

  // 수량
  scan(/(\d[\d,]*)\s*(개|ea|EA|박스|세트|set|SET|팩|통|병|본|장|PK|pk)/g, m => {
    const n = Number(m[1].replace(/,/g, ''));
    if (n > 0) mark(m.index, m.index + m[0].length, 'qty', n, n.toLocaleString() + m[2]);
  });

  // 단위 없는 숫자 (수량 후보)
  scan(/(?<![\w-])(\d{1,5})(?![\w-])/g, m => { let free = true; for (let i = m.index; i < m.index + m[0].length; i++) if (taken[i]) free = false; if (free && slots._bareNum === undefined) slots._bareNum = Number(m[1]); });

  // 상태 낱말 (마스킹하지 않음)
  for (const st of STATUS) if (s.includes(st)) { slots.status = slots.status || st; }
  const tx = s.match(/(입고|출고|이동|조정)\s*(이력|내역|건만|만)/);
  if (tx) slots.txType = tx[1];

  spans.sort((a, b) => a.start - b.start);
  for (const sp of spans) {
    if (sp.type === 'loc') { (slots.locs = slots.locs || []).push(sp.value); continue; }
    if (slots[sp.type] === undefined) slots[sp.type] = sp.value;
    (slots._labels = slots._labels || {})[sp.type] = slots._labels[sp.type] || sp.label;
  }
  if (slots.locs) {
    slots.loc = slots.locs[0];
    slots._labels = slots._labels || {};
    slots._labels.loc = slots.locs.join(' → ');
  }

  let masked = '';
  let last = 0;
  for (const sp of spans) {
    masked += s.slice(last, sp.start) + ' ' + MASK[sp.type] + ' ';
    last = sp.end;
  }
  masked += s.slice(last);
  masked = masked.replace(/\s+/g, ' ').trim();
  return { slots, masked, spans };
}

// 엑셀·인쇄는 업무 화면에 덧붙는 동작이므로 낱말로 감지하고, 나머지 문장으로 대상 화면을 고른다
const EXCEL_RE = /(엑셀|액셀|xlsx|excel|다운로드|다운받|내려받|파일로)/i;
const PRINT_RE = /(인쇄|프린트|프린터|출력|종이로)/;
export function detectModifier(text) {
  if (EXCEL_RE.test(text)) return 'excel';
  if (PRINT_RE.test(text)) return 'print';
  return null;
}
export function stripModifier(masked) {
  return masked.replace(/(엑셀|액셀|xlsx|excel)\s*(파일)?\s*(로|으로)?/gi, ' ')
    .replace(/(다운로드|다운받|내려받|파일로|인쇄|프린트|프린터|출력|종이로|뽑아|받아|저장)\S*/g, ' ')
    .replace(/(이|그|현재|지금)\s*(화면|목록|페이지)\s*\S*/g, ' ')
    .replace(/\s+/g, ' ').trim();
}
