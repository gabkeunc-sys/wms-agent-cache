import { DS } from '../data.js';
import { Grid, badge, esc, num } from '../grid.js';
import { moveStock } from '../ops.js';
import { form, sel, inp, itemList, whList, today, dplus, itemName, vendorName, userName, inRange, panel, setCount, opts } from '../ui.js';

function itemTotals() {
  const m = {};
  for (const x of DS.get('inventory')) m[x.item] = (m[x.item] || 0) + x.qty;
  return m;
}

export const stockList = {
  id: 'stock.list', group: 'st', title: '재고현황 조회', crumb: '재고관리 > 재고현황 조회', sid: 'WMS-ST-0101',
  defaults: () => ({ wh: '', item: '', category: '', state: '', kw: '' }),
  condText: p => [p.wh && p.wh + '창고', p.item && itemName(p.item), p.category, p.state, p.kw].filter(Boolean).join(' / '),
  render(view, p, app) {
    const cats = [...new Set(DS.get('items').map(i => i.category))].map(c => [c, c]);
    view.innerHTML = form([
      ['창고', sel('wh', whList(), p.wh), 'f_wh'],
      ['품목', sel('item', itemList(), p.item), 'f_item'],
      ['품목분류', sel('category', cats, p.category), 'f_category'],
      ['재고상태', sel('state', [['부족', '부족'], ['정상', '정상']], p.state), 'f_state'],
      ['품목명 검색', inp('kw', p.kw, '품목명 일부'), 'f_kw']
    ]) + panel('로케이션별 재고', '<div id="g1"></div>', '<span style="color:var(--muted)">재고상태는 품목 전체 재고와 안전재고를 비교한 값</span>');
    const tot = itemTotals();
    const rows = DS.get('inventory').filter(x => app.inCenter(x) && x.qty > 0).map(x => {
      const it = DS.item[x.item];
      return Object.assign({}, x, { itemName: it.name, category: it.category, spec: it.spec, unit: it.unit, avail: x.qty - x.allocated,
        safety: it.safetyStock, total: tot[x.item], state: tot[x.item] < it.safetyStock ? '부족' : '정상', amount: x.qty * it.price, key: x.location + '|' + x.item });
    }).filter(r => (!p.wh || r.warehouse === p.wh) && (!p.item || r.item === p.item) && (!p.category || r.category === p.category) &&
      (!p.state || r.state === p.state) && (!p.kw || r.itemName.includes(p.kw)))
      .sort((a, b) => a.item.localeCompare(b.item) || a.location.localeCompare(b.location));
    const g = new Grid(view.querySelector('#g1'), {
      rowId: r => r.key,
      columns: [
        { key: 'warehouse', label: '창고', cls: 'c' },
        { key: 'location', label: '로케이션', cls: 'c mono' },
        { key: 'item', label: '품목코드', cls: 'mono' },
        { key: 'itemName', label: '품목명' },
        { key: 'category', label: '분류', cls: 'c' },
        { key: 'spec', label: '규격' },
        { key: 'qty', label: '현재고', cls: 'r', render: r => num(r.qty) },
        { key: 'allocated', label: '할당', cls: 'r', render: r => num(r.allocated) },
        { key: 'avail', label: '가용재고', cls: 'r', render: r => num(r.avail) },
        { key: 'unit', label: '단위', cls: 'c' },
        { key: 'total', label: '품목 총재고', cls: 'r', render: r => num(r.total) },
        { key: 'safety', label: '안전재고', cls: 'r', render: r => num(r.safety) },
        { key: 'state', label: '상태', cls: 'c', render: r => badge(r.state) },
        { key: 'lot', label: 'LOT', cls: 'mono' },
        { key: 'inDate', label: '입고일', cls: 'c' },
        { key: 'amount', label: '재고금액(원)', cls: 'r', render: r => num(r.amount) }
      ],
      sumRow: all => `<tr class="sum"><td colspan="7" class="c">합계</td><td class="r">${num(all.reduce((s, r) => s + r.qty, 0))}</td><td class="r">${num(all.reduce((s, r) => s + r.allocated, 0))}</td><td class="r">${num(all.reduce((s, r) => s + r.avail, 0))}</td><td colspan="6"></td><td class="r">${num(all.reduce((s, r) => s + r.amount, 0))}</td></tr>`
    });
    g.setRows(rows);
    setCount(view, rows.length);
    return { grids: [g], exportData: () => g.exportData() };
  }
};

export const stockLow = {
  id: 'stock.low', group: 'st', title: '재고부족 현황', crumb: '재고관리 > 재고부족 현황', sid: 'WMS-ST-0201',
  defaults: () => ({ wh: '' }),
  condText: p => p.wh ? p.wh + '창고' : '',
  render(view, p, app) {
    view.innerHTML = form([['기본 창고', sel('wh', whList(), p.wh), 'f_wh']]) +
      panel('안전재고 미달 품목', '<div id="g1"></div>', '<span style="color:var(--muted)">권장 발주량 = 안전재고 × 1.5 − 현재고 − 입고 대기</span>');
    const tot = {};
    for (const x of DS.get('inventory')) if (app.inCenter(x)) tot[x.item] = (tot[x.item] || 0) + x.qty;
    const pend = {};
    for (const r of DS.get('inbound')) if (r.status === '예정' || r.status === '검수중') pend[r.item] = (pend[r.item] || 0) + r.planQty;
    const rows = DS.get('items').filter(it => (tot[it.code] || 0) < it.safetyStock && (!p.wh || it.warehouse === p.wh)).map(it => {
      const q = tot[it.code] || 0;
      const rec = Math.max(0, Math.ceil((it.safetyStock * 1.5 - q - (pend[it.code] || 0)) / 10) * 10);
      return { item: it.code, itemName: it.name, category: it.category, warehouse: it.warehouse, qty: q, safety: it.safetyStock, short: it.safetyStock - q,
        rate: Math.round(q / it.safetyStock * 100), pending: pend[it.code] || 0, rec, vendor: it.vendor, vendorName: vendorName(it.vendor), unit: it.unit };
    }).sort((a, b) => a.rate - b.rate);
    const g = new Grid(view.querySelector('#g1'), {
      rowId: r => r.item,
      columns: [
        { key: 'item', label: '품목코드', cls: 'mono' },
        { key: 'itemName', label: '품목명' },
        { key: 'category', label: '분류', cls: 'c' },
        { key: 'warehouse', label: '창고', cls: 'c' },
        { key: 'qty', label: '현재고', cls: 'r', render: r => `<span class="neg">${num(r.qty)}</span>` },
        { key: 'safety', label: '안전재고', cls: 'r', render: r => num(r.safety) },
        { key: 'short', label: '부족수량', cls: 'r', render: r => num(r.short) },
        { key: 'rate', label: '충족률(%)', cls: 'r' },
        { key: 'pending', label: '입고 대기', cls: 'r', render: r => num(r.pending) },
        { key: 'rec', label: '권장 발주량', cls: 'r', render: r => num(r.rec) },
        { key: 'unit', label: '단위', cls: 'c' },
        { key: 'vendorName', label: '공급처' },
        { key: '', label: '처리', cls: 'c', noExport: true, render: r => r.rec > 0 ? `<button class="btn sm line" data-act="order" data-id="${esc(r.item)}">입고예정 등록</button>` : '<span class="badge mute">입고 대기 충분</span>' }
      ],
      onAction: (act, r) => app.open('inbound.reg', { vendor: r.vendor, item: r.item, qty: String(r.rec), planDate: dplus(DS.vendor[r.vendor].leadDays), remark: '안전재고 보충' }, { reset: true })
    });
    g.setRows(rows);
    setCount(view, rows.length);
    return { grids: [g], exportData: () => g.exportData() };
  }
};

export const stockMove = {
  id: 'stock.move', group: 'st', title: '로케이션 이동', crumb: '재고관리 > 로케이션 이동', sid: 'WMS-ST-0301',
  defaults: () => ({ item: '', from: '', to: '', qty: '' }), search: false,
  buttons: [{ id: 'save', label: '이동 처리', cls: 'pri' }, { id: 'clear', label: '새로 작성' }],
  render(view, p, app) {
    const invOf = item => DS.get('inventory').filter(x => x.item === item && x.qty > 0);
    const fromOpts = item => invOf(item).map(x => [x.location, x.location + ' (가용 ' + num(x.qty - x.allocated) + ')']);
    const first = invOf(p.item)[0];
    const cen = first ? DS.location[first.location].center : null;
    const toList = DS.get('locations').filter(l => !cen || l.center === cen).map(l => [l.code, l.code + ' · ' + l.type]);
    view.innerHTML = form([
      ['품목', sel('item', itemList(), p.item, '선택'), 'f_item', true],
      ['출발 로케이션', sel('from', fromOpts(p.item), p.from, '선택'), 'f_from', true],
      ['도착 로케이션', sel('to', toList, p.to, '선택'), 'f_to', true],
      ['이동수량', inp('qty', p.qty, '숫자', 'number'), 'f_qty', true]
    ], 2) + panel('선택 품목의 로케이션별 재고', '<div id="g1"></div>');
    view.querySelector('#f_item').onchange = e => { app.readForm(); app.open('stock.move', { item: e.target.value, from: '' }); };
    const rows = invOf(p.item).map(x => Object.assign({}, x, { avail: x.qty - x.allocated, cap: DS.location[x.location].capacity }));
    const g = new Grid(view.querySelector('#g1'), {
      rowId: r => r.location, numbered: false,
      columns: [
        { key: 'location', label: '로케이션', cls: 'c mono' },
        { key: 'warehouse', label: '창고', cls: 'c' },
        { key: 'qty', label: '현재고', cls: 'r', render: r => num(r.qty) },
        { key: 'allocated', label: '할당', cls: 'r', render: r => num(r.allocated) },
        { key: 'avail', label: '가용', cls: 'r', render: r => num(r.avail) },
        { key: 'cap', label: '로케이션 용량', cls: 'r', render: r => num(r.cap) },
        { key: 'lot', label: 'LOT', cls: 'mono' }
      ],
      onRowClick: r => { app.readForm(); app.open('stock.move', { from: r.location }); }
    });
    g.setRows(rows);
    setCount(view, rows.length);
    return { grids: [g] };
  },
  onButton(id, h, app) {
    if (id === 'clear') { app.open('stock.move', {}, { reset: true }); return; }
    app.readForm();
    const p = app.tab().params;
    const res = app.result(moveStock({ item: p.item, from: p.from, to: p.to, qty: Number(p.qty) }));
    if (res.ok) app.open('stock.history', { item: p.item, type: '이동', from: today(), to: today() }, { reset: true });
  }
};

export const stockHistory = {
  id: 'stock.history', group: 'st', title: '재고 수불 이력', crumb: '재고관리 > 재고 수불 이력', sid: 'WMS-ST-0401',
  defaults: () => ({ from: dplus(-7), to: today(), item: '', type: '' }),
  condText: p => [p.from + ' ~ ' + p.to, p.item && itemName(p.item), p.type].filter(Boolean).join(' / '),
  render(view, p, app) {
    view.innerHTML = form([
      ['처리일자', inp('from', p.from, '', 'date') + ' ~ ' + inp('to', p.to, '', 'date', 'f_to'), 'f_from'],
      ['품목', sel('item', itemList(), p.item), 'f_item'],
      ['수불유형', sel('type', [['입고', '입고'], ['출고', '출고'], ['이동', '이동'], ['조정', '조정']], p.type), 'f_type']
    ]) + panel('수불 이력', '<div id="g1"></div>');
    const rows = DS.get('transactions').filter(t => inRange(t.date, p.from, p.to) && (!p.item || t.item === p.item) && (!p.type || t.type === p.type))
      .map((t, i) => Object.assign({ k: i }, t, { itemName: itemName(t.item), unit: DS.item[t.item] ? DS.item[t.item].unit : '', userName: userName(t.user), remark: t.remark || '' }));
    const g = new Grid(view.querySelector('#g1'), {
      rowId: r => String(r.k),
      columns: [
        { key: 'date', label: '처리일자', cls: 'c' },
        { key: 'type', label: '유형', cls: 'c', render: r => badge(r.type) },
        { key: 'refNo', label: '참조번호', cls: 'mono' },
        { key: 'item', label: '품목코드', cls: 'mono' },
        { key: 'itemName', label: '품목명' },
        { key: 'warehouse', label: '창고', cls: 'c' },
        { key: 'location', label: '로케이션', cls: 'mono' },
        { key: 'qty', label: '수량', cls: 'r', render: r => r.type === '이동' ? num(r.qty) : `<span class="${r.qty < 0 ? 'neg' : 'pos'}">${r.qty > 0 ? '+' : ''}${num(r.qty)}</span>` },
        { key: 'unit', label: '단위', cls: 'c' },
        { key: 'userName', label: '처리자', cls: 'c' },
        { key: 'remark', label: '비고' }
      ]
    });
    g.setRows(rows);
    setCount(view, rows.length);
    return { grids: [g], exportData: () => g.exportData() };
  }
};
