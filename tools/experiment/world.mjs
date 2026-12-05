// 실험용 데이터 세계: 두절 전(before)과, 두절 직전에 기준정보·입출고가 바뀐 뒤(after)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { prepare } from '../../js/agent/query.js';
import { buildDict } from '../../js/nl/slots.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const rd = f => JSON.parse(fs.readFileSync(path.join(ROOT, f), 'utf8'));
export const TODAY = rd('data/company.json').baseDate;

export function makeWorld(raw) {
  const db = prepare(raw);
  const dict = buildDict({ items: raw.items, vendors: raw.vendors, customers: raw.customers, carriers: raw.carriers });
  return { raw, db, dict };
}

export function loadBefore() {
  const raw = {};
  for (const f of ['inbound', 'outbound', 'shipments', 'inventory', 'items', 'vendors', 'customers', 'carriers']) raw[f] = rd('data/' + f + '.json');
  return makeWorld(raw);
}

// 두절 직전 변경: 새 기준정보 추가 + 최근 8일간 입고·출고·배송 추가 + 재고 변동
export function makeAfter(before, newMaster, seed = 7) {
  let s = seed >>> 0;
  const rnd = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  const pick = a => a[Math.floor(rnd() * a.length)];
  const pad = n => String(n).padStart(2, '0');
  const day = k => { const d = new Date(TODAY + 'T00:00:00'); d.setDate(d.getDate() - k); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); };
  const raw = JSON.parse(JSON.stringify(before.raw));
  raw.items.push(...newMaster.items.map(x => Object.assign({ unit: 'EA', vendor: newMaster.vendors[0].code, warehouse: 'A', aliases: [], useYn: 'Y' }, x)));
  raw.vendors.push(...newMaster.vendors.map(x => Object.assign({ useYn: 'Y' }, x)));
  raw.customers.push(...newMaster.customers.map(x => Object.assign({ useYn: 'Y' }, x)));
  raw.carriers.push(...newMaster.carriers.map(x => Object.assign({}, x)));
  const items = raw.items.map(x => x.code), vendors = raw.vendors.map(x => x.code), customers = raw.customers.map(x => x.code), carriers = raw.carriers.map(x => x.code);
  const newItems = newMaster.items.map(x => x.code), newV = newMaster.vendors.map(x => x.code), newC = newMaster.customers.map(x => x.code), newT = newMaster.carriers.map(x => x.code);
  // 새 개체는 절반 확률로 반드시 들어가게 해서 새 이름 질문에 답할 데이터가 있게 한다
  const choose = (all, fresh) => rnd() < 0.5 ? pick(fresh) : pick(all);
  for (let i = 0; i < 60; i++) {
    const d = day(Math.floor(rnd() * 8));
    raw.inbound.push({ inboundNo: 'INX' + i, warehouse: pick(['A', 'B']), vendor: choose(vendors, newV), item: choose(items, newItems), planQty: 0,
      receivedQty: 10 + Math.floor(rnd() * 200), receivedDate: d, status: '완료' });
  }
  for (let i = 0; i < 90; i++) {
    const d = day(Math.floor(rnd() * 8));
    const ob = { outboundNo: 'OBX' + i, warehouse: pick(['A', 'B']), customer: choose(customers, newC), item: choose(items, newItems),
      qty: 5 + Math.floor(rnd() * 120), shipDate: d, status: '출고완료', carrier: choose(carriers, newT) };
    raw.outbound.push(ob);
    raw.shipments.push({ waybillNo: 'X-' + i, outboundNo: ob.outboundNo, carrier: ob.carrier, customer: ob.customer, shipDate: d,
      eta: d, deliveredDate: rnd() < 0.3 ? day(-1) : d, status: rnd() < 0.15 ? '지연' : '배송완료' });
  }
  for (const code of newItems) raw.inventory.push({ warehouse: 'A', location: 'A-99-01', item: code, qty: 40 + Math.floor(rnd() * 100), allocated: 0 });
  for (const inv of raw.inventory) if (rnd() < 0.3) inv.qty = Math.max(1, Math.round(inv.qty * (0.5 + rnd())));
  return makeWorld(raw);
}
