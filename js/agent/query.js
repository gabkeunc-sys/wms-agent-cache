// 데이터 질의 도구: 데이터셋을 기간·조건으로 거르고 기준별로 묶어 집계한다.
// 계산은 모두 이 코드가 하고, 에이전트는 질의 명세만 만든다. (브라우저·Node 공용)

export const DATASETS = {
  inbound: { label: '입고', dateField: 'receivedDate', screen: 'inbound.result' },
  outbound: { label: '출고', dateField: 'shipDate', screen: 'outbound.list' },
  shipments: { label: '배송', dateField: 'shipDate', screen: 'ship.track' },
  inventory: { label: '재고', dateField: null, screen: 'stock.list' }
};
export const GROUPS = { date: '날짜', month: '월', weekday: '요일', vendor: '공급처', customer: '납품처', item: '품목', category: '품목분류', carrier: '운송사', warehouse: '창고', status: '상태', none: '전체' };
export const METRICS = { count: '건수', sum_qty: '수량', sum_amount: '금액' };
const WD = ['일', '월', '화', '수', '목', '금', '토'];

function weekday(s) { const [y, m, d] = s.split('-').map(Number); return WD[new Date(y, m - 1, d).getDay()] + '요일'; }

// 이름·코드 → 코드
function resolve(list, v) {
  if (!v) return null;
  const s = String(v).trim();
  const hit = list.find(x => x.code === s) || list.find(x => x.name === s) ||
    list.find(x => (x.aliases || []).includes(s)) || list.find(x => x.name.includes(s) || s.includes(x.name));
  return hit ? hit.code : '__none__';
}

export function rowsOf(db, dataset) {
  const item = c => db.itemMap[c] || {};
  if (dataset === 'inbound') return db.inbound.filter(r => r.receivedQty > 0).map(r => ({
    date: r.receivedDate, vendor: r.vendor, item: r.item, category: item(r.item).category, warehouse: r.warehouse, status: r.status,
    qty: r.receivedQty, amount: r.receivedQty * (item(r.item).price || 0), ref: r.inboundNo }));
  if (dataset === 'outbound') return db.outbound.filter(r => r.status !== '취소').map(r => ({
    date: r.shipDate, customer: r.customer, item: r.item, category: item(r.item).category, carrier: r.carrier, warehouse: r.warehouse, status: r.status,
    qty: r.qty, amount: r.qty * (item(r.item).price || 0), ref: r.outboundNo }));
  if (dataset === 'shipments') return db.shipments.map(s => {
    const ob = db.outboundMap[s.outboundNo] || {};
    const late = s.status === '지연' || !!(s.deliveredDate && s.deliveredDate > s.eta);
    return { date: s.shipDate, customer: s.customer, carrier: s.carrier, item: ob.item, category: item(ob.item).category, status: s.status, late, warehouse: ob.warehouse,
      qty: ob.qty || 0, amount: (ob.qty || 0) * (item(ob.item).price || 0), ref: s.waybillNo };
  });
  if (dataset === 'inventory') return db.inventory.filter(x => x.qty > 0).map(x => ({
    item: x.item, category: item(x.item).category, warehouse: x.warehouse, qty: x.qty, amount: x.qty * (item(x.item).price || 0), ref: x.location }));
  return [];
}

export function labelOf(db, group, key) {
  if (group === 'vendor') return (db.vendorMap[key] || {}).name || key;
  if (group === 'customer') return (db.customerMap[key] || {}).name || key;
  if (group === 'item') return (db.itemMap[key] || {}).name || key;
  if (group === 'carrier') return (db.carrierMap[key] || {}).name || key;
  if (group === 'warehouse') return key + '창고';
  return key;
}

// db: { inbound, outbound, shipments, inventory, items, vendors, customers, carriers }
export function prepare(db) {
  const by = (a, k) => Object.fromEntries(a.map(x => [x[k], x]));
  return Object.assign({}, db, { itemMap: by(db.items, 'code'), vendorMap: by(db.vendors, 'code'), customerMap: by(db.customers, 'code'),
    carrierMap: by(db.carriers, 'code'), outboundMap: by(db.outbound, 'outboundNo') });
}

// 질의 명세를 검증·보정한다. 반환: { spec, issues }
export function normalize(spec, ctx = {}) {
  const s = Object.assign({}, spec);
  const issues = [];
  if (!DATASETS[s.dataset]) { issues.push('dataset'); s.dataset = 'inbound'; }
  if (!GROUPS[s.group_by]) s.group_by = 'none';
  if (!METRICS[s.metric]) s.metric = 'count';
  if (s.sort !== 'asc' && s.sort !== 'desc') s.sort = s.group_by === 'date' || s.group_by === 'month' ? '' : 'desc';
  s.limit = Number(s.limit) > 0 ? Math.min(100, Math.floor(Number(s.limit))) : 0;
  if (DATASETS[s.dataset].dateField) {
    if (ctx.from) s.from = ctx.from;
    if (ctx.to) s.to = ctx.to;
  } else { delete s.from; delete s.to; }
  for (const k of ['vendor', 'customer', 'item', 'carrier', 'category', 'warehouse']) if (ctx[k]) s[k] = ctx[k];
  return { spec: s, issues };
}

export function runQuery(db, spec) {
  const ds = DATASETS[spec.dataset];
  const f = {
    vendor: resolve(db.vendors, spec.vendor), customer: resolve(db.customers, spec.customer),
    item: resolve(db.items, spec.item), carrier: resolve(db.carriers, spec.carrier)
  };
  let rows = rowsOf(db, spec.dataset).filter(r =>
    (!ds.dateField || ((!spec.from || r.date >= spec.from) && (!spec.to || r.date <= spec.to))) &&
    (!f.vendor || r.vendor === f.vendor) && (!f.customer || r.customer === f.customer) &&
    (!f.item || r.item === f.item) && (!f.carrier || r.carrier === f.carrier) &&
    (!spec.category || r.category === spec.category) && (!spec.warehouse || r.warehouse === spec.warehouse) &&
    (!spec.status || (spec.status === '지연' ? r.late : r.status === spec.status)));
  const keyOf = r => spec.group_by === 'none' ? '전체' : spec.group_by === 'month' ? (r.date || '').slice(0, 7) :
    spec.group_by === 'weekday' ? weekday(r.date) : r[spec.group_by];
  const groups = new Map();
  for (const r of rows) {
    const k = keyOf(r);
    if (k == null) continue;
    const g = groups.get(k) || { key: k, count: 0, sum_qty: 0, sum_amount: 0, refs: [] };
    g.count++; g.sum_qty += r.qty || 0; g.sum_amount += r.amount || 0;
    if (g.refs.length < 50) g.refs.push(r.ref);
    groups.set(k, g);
  }
  let out = [...groups.values()].map(g => Object.assign(g, { label: labelOf(db, spec.group_by, g.key), value: g[spec.metric] }));
  if (spec.sort === 'desc') out.sort((a, b) => b.value - a.value || String(a.key).localeCompare(String(b.key)));
  else if (spec.sort === 'asc') out.sort((a, b) => a.value - b.value || String(a.key).localeCompare(String(b.key)));
  else out.sort((a, b) => String(a.key).localeCompare(String(b.key)));
  const all = out.length;
  if (spec.limit) out = out.slice(0, spec.limit);
  return { spec, rows: out, groups: all, records: rows.length, total: rows.reduce((s, r) => s + (spec.metric === 'count' ? 1 : spec.metric === 'sum_qty' ? r.qty : r.amount), 0) };
}

// 받침에 맞는 조사
function josa(word, a, b) {
  const c = String(word).trim().slice(-1);
  const code = c.charCodeAt(0);
  if (code >= 0xac00 && code <= 0xd7a3) return word + ((code - 0xac00) % 28 ? a : b);
  if (/[0-9]/.test(c)) return word + ('013678'.includes(c) ? a : b);
  return word + b;
}

// 결과를 한국어 문장으로 정리 (숫자는 모두 계산 결과에서 가져온다)
export function describe(db, res) {
  const s = res.spec, ds = DATASETS[s.dataset];
  const unit = s.metric === 'count' ? '건' : s.metric === 'sum_amount' ? '원' : '';
  const fmt = v => Number(v).toLocaleString('ko-KR') + unit;
  const period = ds.dateField ? (s.from && s.to ? `${s.from} ~ ${s.to}` : '전체 기간') : '현재 시점';
  const cond = [s.vendor, s.customer, s.item, s.carrier, s.category, s.warehouse && s.warehouse + '창고', s.status].filter(Boolean).join(', ');
  const head = `${period}${cond ? ' · ' + cond : ''} ${ds.label} ${METRICS[s.metric]}`;
  if (!res.rows.length) return `${head}: 조건에 맞는 데이터가 없습니다.`;
  if (s.group_by === 'none') return `${josa(head, '은', '는')} ${fmt(res.rows[0].value)}입니다 (대상 ${res.records.toLocaleString('ko-KR')}건).`;
  const g = GROUPS[s.group_by];
  if (s.limit === 1 && s.sort) {
    const r = res.rows[0];
    return `${head} 기준 ${s.sort === 'desc' ? '가장 많은' : '가장 적은'} ${josa(g, '은', '는')} ${r.label}(${fmt(r.value)})입니다. 비교한 ${g} ${res.groups}개 중 ${s.sort === 'desc' ? '1위' : '최하위'}입니다.`;
  }
  const top = res.rows.slice(0, 3).map(r => `${r.label} ${fmt(r.value)}`).join(', ');
  return `${josa(head, '을', '를')} ${g}별로 ${res.rows.length}개 정리했습니다. ${s.sort ? (s.sort === 'desc' ? '상위' : '하위') : '앞부분'}: ${top}.`;
}
