// 화면 공통 입력 요소
import { DS, addDays } from './data.js';
import { esc } from './grid.js';

export const opts = (list, val, all = '전체') =>
  (all !== null ? `<option value="">${esc(all)}</option>` : '') +
  list.map(([v, l]) => `<option value="${esc(v)}"${String(v) === String(val ?? '') ? ' selected' : ''}>${esc(l)}</option>`).join('');

export const sel = (f, list, val, all = '전체', id) => `<select data-f="${f}" id="${id || 'f_' + f}">${opts(list, val, all)}</select>`;
export const inp = (f, val, ph = '', type = 'text', id) => `<input data-f="${f}" id="${id || 'f_' + f}" type="${type}" value="${esc(val ?? '')}" placeholder="${esc(ph)}">`;

// 라벨-입력 쌍 배열을 3열 조회조건 표로 구성
export function form(pairs, cols = 3) {
  let h = '<div class="form-scroll"><table class="form"><tbody>';
  for (let i = 0; i < pairs.length; i += cols) {
    h += '<tr>';
    for (let j = 0; j < cols; j++) {
      const p = pairs[i + j];
      if (p) h += `<th><label for="${p[2] || ''}" class="${p[3] ? 'req' : ''}">${esc(p[0])}</label></th><td>${p[1]}</td>`;
      else h += '<th></th><td></td>';
    }
    h += '</tr>';
  }
  return h + '</tbody></table></div>';
}

export const itemList = () => DS.get('items').map(i => [i.code, i.code + ' ' + i.name]);
export const vendorList = () => DS.get('vendors').map(v => [v.code, v.name]);
export const customerList = () => DS.get('customers').map(c => [c.code, c.name]);
export const carrierList = () => DS.get('carriers').map(c => [c.code, c.name]);
export const whList = () => DS.get('centers').flatMap(c => c.warehouses.map(w => [w.code, w.name + ' (' + c.name + ')']));
export const today = () => DS.today;
export const dplus = n => addDays(DS.today, n);

export const itemName = c => DS.item[c] ? DS.item[c].name : c;
export const vendorName = c => DS.vendor[c] ? DS.vendor[c].name : c;
export const customerName = c => DS.customer[c] ? DS.customer[c].name : c;
export const carrierName = c => DS.carrier[c] ? DS.carrier[c].name : c;
export const userName = c => DS.user[c] ? DS.user[c].name : (c || '');
export const inRange = (d, from, to) => d && (!from || d >= from) && (!to || d <= to);

export function panel(title, inner, right = '') {
  return `<div class="panel"><div class="panel-head"><div><b>${esc(title)}</b><span class="cnt"></span></div><div class="btns">${right}</div></div>${inner}</div>`;
}
export function setCount(view, n, idx = 0) {
  const el = view.querySelectorAll('.panel .cnt')[idx];
  if (el) el.textContent = '총 ' + n.toLocaleString() + '건';
}
