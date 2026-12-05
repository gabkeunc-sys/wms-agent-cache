// 업무 처리 함수: GUI 버튼과 자연어 명령이 같은 함수를 호출한다
import { DS, addDays } from './data.js';

let currentUser = 'kimms';
export const setUser = id => { currentUser = id; };
export const getUser = () => currentUser;

const ok = (msg, ref) => ({ ok: true, msg, ref });
const fail = msg => ({ ok: false, msg });

function addTxn(t) {
  DS.get('transactions').unshift(Object.assign({ date: DS.today, user: currentUser }, t));
}

function defaultLocation(item, warehouse) {
  const inv = DS.get('inventory').find(x => x.item === item && x.warehouse === warehouse);
  if (inv) return inv.location;
  const loc = DS.get('locations').find(l => l.warehouse === warehouse);
  return loc ? loc.code : null;
}

export function availableQty(item, warehouse) {
  return DS.get('inventory').filter(x => x.item === item && (!warehouse || x.warehouse === warehouse))
    .reduce((s, x) => s + x.qty - x.allocated, 0);
}

export function registerInbound({ vendor, item, qty, planDate, remark }) {
  const it = DS.item[item];
  if (!it) return fail('품목을 지정하십시오.');
  if (!DS.vendor[vendor]) return fail('공급처를 지정하십시오.');
  if (!(qty > 0)) return fail('예정수량을 입력하십시오.');
  const list = DS.get('inbound');
  const no = DS.nextNo('IN', list, 'inboundNo');
  const wh = it.warehouse;
  list.unshift({ inboundNo: no, poNo: 'PO' + DS.today.replace(/-/g, '').slice(2) + '-' + String(Math.floor(Math.random() * 900) + 100),
    center: DS.get('locations').find(l => l.warehouse === wh).center, warehouse: wh, vendor, item, planQty: Number(qty), receivedQty: 0,
    planDate: planDate || DS.today, receivedDate: null, status: '예정', location: null, inspector: null, remark: remark || '' });
  DS.persist();
  return ok('입고예정 ' + no + ' 등록 완료', no);
}

export function confirmInbound(inboundNo, opts = {}) {
  const r = DS.get('inbound').find(x => x.inboundNo === inboundNo);
  if (!r) return fail('입고번호를 찾을 수 없습니다: ' + inboundNo);
  if (r.status === '입고완료' || r.status === '부분입고') return fail(inboundNo + '는 이미 입고 처리되었습니다.');
  const qty = Number(opts.qty || r.planQty);
  const loc = opts.location || defaultLocation(r.item, r.warehouse);
  r.receivedQty = qty; r.receivedDate = DS.today; r.location = loc; r.inspector = currentUser;
  r.status = qty < r.planQty ? '부분입고' : '입고완료';
  const inv = DS.get('inventory').find(x => x.item === r.item && x.location === loc);
  if (inv) inv.qty += qty;
  else DS.get('inventory').push({ center: r.center, warehouse: r.warehouse, location: loc, item: r.item, qty, allocated: 0,
    lot: 'L' + DS.today.replace(/-/g, '').slice(2) + '-01', inDate: DS.today });
  addTxn({ type: '입고', item: r.item, warehouse: r.warehouse, location: loc, qty, refNo: inboundNo });
  DS.persist();
  return ok(inboundNo + ' 입고확정 (' + qty.toLocaleString() + ' ' + DS.item[r.item].unit + ', ' + loc + ')', inboundNo);
}

export function pendingInbound({ vendor, date } = {}) {
  return DS.get('inbound').filter(x => (x.status === '예정' || x.status === '검수중') &&
    (!vendor || x.vendor === vendor) && (!date || x.planDate === date));
}

export function confirmInboundBatch(list) {
  const done = [];
  for (const r of list) { const res = confirmInbound(r.inboundNo); if (res.ok) done.push(r.inboundNo); }
  return done.length ? ok(done.length + '건 입고확정 완료 (' + done.join(', ') + ')', done) : fail('확정할 입고예정 건이 없습니다.');
}

export function createOutbound({ customer, item, qty, shipDate, carrier, remark }) {
  const it = DS.item[item];
  if (!DS.customer[customer]) return fail('납품처를 지정하십시오.');
  if (!it) return fail('품목을 지정하십시오.');
  qty = Number(qty);
  if (!(qty > 0)) return fail('지시수량을 입력하십시오.');
  const avail = availableQty(item);
  if (qty > avail) return fail(it.name + ' 가용재고 부족 (가용 ' + avail.toLocaleString() + ', 요청 ' + qty.toLocaleString() + ')');
  const cu = DS.customer[customer];
  const car = carrier || (cu.area === '수도권' ? 'T01' : 'T02');
  const list = DS.get('outbound');
  const no = DS.nextNo('OB', list, 'outboundNo');
  list.unshift({ outboundNo: no, orderNo: 'SO' + DS.today.replace(/-/g, '').slice(2) + '-' + String(Math.floor(Math.random() * 900) + 100),
    center: 'PT1', warehouse: it.warehouse, customer, item, qty, shipDate: shipDate || DS.today, status: '지시', carrier: car,
    waybillNo: null, picker: null, remark: remark || '' });
  allocate(item, qty, 1);
  DS.persist();
  return ok('출고지시 ' + no + ' 등록 완료 (' + cu.name + ' / ' + it.name + ' ' + qty.toLocaleString() + ' ' + it.unit + ')', no);
}

function allocate(item, qty, sign) {
  let left = qty;
  for (const x of DS.get('inventory').filter(x => x.item === item).sort((a, b) => a.inDate.localeCompare(b.inDate))) {
    if (left <= 0) break;
    if (sign > 0) { const take = Math.min(left, x.qty - x.allocated); x.allocated += take; left -= take; }
    else { const take = Math.min(left, x.allocated); x.allocated -= take; left -= take; }
  }
}

const FLOW = ['지시', '피킹중', '검수완료', '출고완료'];
export function advanceOutbound(no) {
  const r = DS.get('outbound').find(x => x.outboundNo === no);
  if (!r) return fail('출고번호를 찾을 수 없습니다: ' + no);
  const i = FLOW.indexOf(r.status);
  if (i < 0 || i === FLOW.length - 1) return fail(no + '는 진행할 수 없는 상태입니다 (' + r.status + ').');
  r.status = FLOW[i + 1];
  if (r.status === '피킹중') r.picker = currentUser;
  if (r.status === '출고완료') ship(r);
  DS.persist();
  return ok(no + ' → ' + r.status, no);
}

function ship(r) {
  let left = r.qty;
  let firstLoc = null;
  for (const x of DS.get('inventory').filter(x => x.item === r.item).sort((a, b) => a.inDate.localeCompare(b.inDate))) {
    if (left <= 0) break;
    const take = Math.min(left, x.qty);
    x.qty -= take; x.allocated = Math.max(0, x.allocated - take); left -= take;
    firstLoc = firstLoc || x.location;
  }
  const car = DS.carrier[r.carrier];
  const cu = DS.customer[r.customer];
  const wb = car.waybillPrefix + String(Math.floor(Math.random() * 900) + 100) + '-' + String(Math.floor(Math.random() * 9000) + 1000);
  r.waybillNo = wb;
  const lead = cu.area === '수도권' || cu.area === '충청' ? 1 : 2;
  const now = new Date();
  const hm = String(now.getHours()).padStart(2, '0') + ':' + String(now.getMinutes()).padStart(2, '0');
  DS.get('shipments').unshift({ waybillNo: wb, outboundNo: r.outboundNo, carrier: r.carrier, customer: r.customer, region: cu.region,
    shipDate: DS.today, eta: addDays(DS.today, lead), deliveredDate: null, status: '집하', current: DS.center[r.center].name, boxes: Math.max(1, Math.ceil(r.qty / 40)),
    events: [{ at: DS.today + ' ' + hm, where: DS.center[r.center].name, what: '집하' }] });
  addTxn({ type: '출고', item: r.item, warehouse: r.warehouse, location: firstLoc, qty: -r.qty, refNo: r.outboundNo });
}

export function cancelOutbound(no) {
  const r = DS.get('outbound').find(x => x.outboundNo === no);
  if (!r) return fail('출고번호를 찾을 수 없습니다: ' + no);
  if (r.status === '출고완료' || r.status === '취소') return fail(no + '는 취소할 수 없는 상태입니다 (' + r.status + ').');
  allocate(r.item, r.qty, -1);
  r.status = '취소'; r.remark = '사용자 취소';
  DS.persist();
  return ok(no + ' 출고지시 취소 완료', no);
}

export function moveStock({ item, from, to, qty }) {
  const src = DS.get('inventory').find(x => x.item === item && x.location === from);
  if (!src) return fail('출발 로케이션에 해당 품목 재고가 없습니다.');
  if (!DS.location[to]) return fail('도착 로케이션을 확인하십시오: ' + (to || '미지정'));
  if (from === to) return fail('출발과 도착 로케이션이 같습니다.');
  qty = Number(qty);
  if (!(qty > 0) || qty > src.qty - src.allocated) return fail('이동 가능 수량은 ' + (src.qty - src.allocated).toLocaleString() + ' 이하입니다.');
  src.qty -= qty;
  const dl = DS.location[to];
  const dst = DS.get('inventory').find(x => x.item === item && x.location === to);
  if (dst) dst.qty += qty;
  else DS.get('inventory').push({ center: dl.center, warehouse: dl.warehouse, location: to, item, qty, allocated: 0, lot: src.lot, inDate: src.inDate });
  const list = DS.get('transactions');
  const no = DS.nextNo('MV', list, 'refNo');
  addTxn({ type: '이동', item, warehouse: src.warehouse, location: from + ' → ' + to, qty, refNo: no });
  DS.persist();
  return ok(DS.item[item].name + ' ' + qty.toLocaleString() + ' ' + DS.item[item].unit + ' 이동 완료 (' + from + ' → ' + to + ')', no);
}
