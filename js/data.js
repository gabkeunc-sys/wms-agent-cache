// 데이터 서비스: JSON 로드, 기준일 이동, 변경분 브라우저 저장
const FILES = ['company', 'centers', 'users', 'items', 'vendors', 'customers', 'carriers', 'locations',
  'inventory', 'inbound', 'outbound', 'shipments', 'transactions', 'notices'];
const MUTABLE = ['inventory', 'inbound', 'outbound', 'shipments', 'transactions', 'notices'];
const DATE_RE = /^\d{4}-\d{2}-\d{2}/;
const KEY = 'gapcoding-wms:';

const pad = n => String(n).padStart(2, '0');
export const fmtDate = dt => dt.getFullYear() + '-' + pad(dt.getMonth() + 1) + '-' + pad(dt.getDate());
export const todayStr = () => fmtDate(new Date());
export function addDays(s, n) {
  const [y, m, d] = s.slice(0, 10).split('-').map(Number);
  const dt = new Date(y, m - 1, d + n);
  return fmtDate(dt) + s.slice(10);
}
export function diffDays(a, b) {
  const pa = a.split('-').map(Number), pb = b.split('-').map(Number);
  return Math.round((Date.UTC(pa[0], pa[1] - 1, pa[2]) - Date.UTC(pb[0], pb[1] - 1, pb[2])) / 86400000);
}

const NO_RE = /^(IN|OB|PO|SO|MV|AJ|L)(\d{2})(\d{2})(\d{2})/;
function shiftNo(s, days) {
  return s.replace(NO_RE, (m, p, y, mo, d) => p + addDays('20' + y + '-' + mo + '-' + d, days).slice(2).replace(/-/g, ''));
}
function shiftDates(obj, days) {
  if (Array.isArray(obj)) return obj.map(v => shiftDates(v, days));
  if (obj && typeof obj === 'object') {
    const o = {};
    for (const k in obj) o[k] = shiftDates(obj[k], days);
    return o;
  }
  if (typeof obj === 'string' && DATE_RE.test(obj)) return addDays(obj, days);
  if (typeof obj === 'string' && NO_RE.test(obj)) return shiftNo(obj, days);
  return obj;
}

class DataService {
  constructor() { this.db = {}; this.listeners = []; }

  async init() {
    const today = todayStr();
    const raw = await Promise.all(FILES.map(f => fetch('data/' + f + '.json').then(r => {
      if (!r.ok) throw new Error(f + '.json ' + r.status);
      return r.json();
    })));
    FILES.forEach((f, i) => { this.db[f] = raw[i]; });
    const base = this.db.company.baseDate;
    this.shift = diffDays(today, base);
    for (const f of FILES) {
      if (f === 'company') continue;
      this.db[f] = shiftDates(this.db[f], this.shift);
    }
    this.today = today;
    let saved = null;
    try { saved = JSON.parse(localStorage.getItem(KEY + 'state') || 'null'); } catch (e) { saved = null; }
    if (saved && saved.today === today) {
      for (const f of MUTABLE) if (saved.data[f]) this.db[f] = saved.data[f];
      this.changed = saved.changed || 0;
    } else {
      this.changed = 0;
    }
    this.index();
    return this;
  }

  index() {
    const by = (arr, k) => Object.fromEntries(arr.map(x => [x[k], x]));
    this.item = by(this.db.items, 'code');
    this.vendor = by(this.db.vendors, 'code');
    this.customer = by(this.db.customers, 'code');
    this.carrier = by(this.db.carriers, 'code');
    this.user = by(this.db.users, 'id');
    this.center = by(this.db.centers, 'code');
    this.location = by(this.db.locations, 'code');
  }

  get(name) { return this.db[name]; }

  persist() {
    this.changed++;
    const data = {};
    for (const f of MUTABLE) data[f] = this.db[f];
    try { localStorage.setItem(KEY + 'state', JSON.stringify({ today: this.today, changed: this.changed, data })); } catch (e) { /* 저장 공간 부족 시 메모리에만 유지 */ }
    this.listeners.forEach(fn => fn());
  }

  onChange(fn) { this.listeners.push(fn); }

  reset() {
    try { localStorage.removeItem(KEY + 'state'); } catch (e) { /* 무시 */ }
  }

  // 품목 합계 재고
  stockByItem() {
    const m = {};
    for (const x of this.db.inventory) {
      const k = x.item;
      m[k] = m[k] || { qty: 0, allocated: 0 };
      m[k].qty += x.qty; m[k].allocated += x.allocated;
    }
    return m;
  }

  nextNo(prefix, list, field) {
    const ymd = this.today.replace(/-/g, '').slice(2);
    const head = prefix + ymd;
    let max = 0;
    for (const r of list) if (r[field] && r[field].startsWith(head)) max = Math.max(max, Number(r[field].slice(head.length)));
    return head + String(max + 1).padStart(4, '0');
  }
}

export const DS = new DataService();
