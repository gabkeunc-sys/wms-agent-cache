import { DS } from '../data.js';
import { Grid, badge, esc, num } from '../grid.js';
import { confirmInbound, registerInbound, confirmInboundBatch } from '../ops.js';
import { form, sel, inp, itemList, vendorList, today, dplus, itemName, vendorName, userName, inRange, panel, setCount } from '../ui.js';

const statusList = [['예정', '예정'], ['검수중', '검수중'], ['입고완료', '입고완료'], ['부분입고', '부분입고']];

export const inboundPlan = {
  id: 'inbound.plan', group: 'in', title: '입고예정 조회', crumb: '입고관리 > 입고예정 조회', sid: 'WMS-IB-0101',
  defaults: () => ({ from: today(), to: dplus(7), vendor: '', item: '', status: '' }),
  buttons: [{ id: 'confirmSel', label: '선택 입고확정', cls: 'line' }],
  condText: p => [p.from + ' ~ ' + p.to, p.vendor && vendorName(p.vendor), p.item && itemName(p.item), p.status].filter(Boolean).join(' / '),
  render(view, p, app) {
    view.innerHTML = form([
      ['입고예정일', inp('from', p.from, '', 'date') + ' ~ ' + inp('to', p.to, '', 'date', 'f_to'), 'f_from'],
      ['공급처', sel('vendor', vendorList(), p.vendor), 'f_vendor'],
      ['품목', sel('item', itemList(), p.item), 'f_item'],
      ['진행상태', sel('status', statusList, p.status), 'f_status']
    ]) + panel('입고예정 목록', '<div id="g1"></div>');
    const rows = DS.get('inbound').filter(r => app.inCenter(r) && inRange(r.planDate, p.from, p.to) &&
      (!p.vendor || r.vendor === p.vendor) && (!p.item || r.item === p.item) && (!p.status || r.status === p.status))
      .map(r => Object.assign({}, r, { vendorName: vendorName(r.vendor), itemName: itemName(r.item), unit: DS.item[r.item].unit, inspectorName: userName(r.inspector) }))
      .sort((a, b) => a.planDate.localeCompare(b.planDate) || a.inboundNo.localeCompare(b.inboundNo));
    const g = new Grid(view.querySelector('#g1'), {
      check: true, rowId: r => r.inboundNo,
      highlight: r => r.inboundNo === app.lastRef,
      columns: [
        { key: 'inboundNo', label: '입고번호', cls: 'mono' },
        { key: 'poNo', label: '발주번호', cls: 'mono' },
        { key: 'planDate', label: '입고예정일', cls: 'c' },
        { key: 'vendorName', label: '공급처' },
        { key: 'item', label: '품목코드', cls: 'mono' },
        { key: 'itemName', label: '품목명' },
        { key: 'planQty', label: '예정수량', cls: 'r', render: r => num(r.planQty) },
        { key: 'receivedQty', label: '입고수량', cls: 'r', render: r => num(r.receivedQty) },
        { key: 'unit', label: '단위', cls: 'c' },
        { key: 'warehouse', label: '창고', cls: 'c' },
        { key: 'status', label: '진행상태', cls: 'c', render: r => badge(r.status) },
        { key: 'inspectorName', label: '검수자', cls: 'c' },
        { key: '', label: '처리', cls: 'c', noExport: true, render: r => (r.status === '예정' || r.status === '검수중') ? `<button class="btn sm line" data-act="confirm" data-id="${esc(r.inboundNo)}">입고확정</button>` : '' }
      ],
      onAction: (act, r) => { if (act === 'confirm') confirmDialog(app, [r]); }
    });
    g.setRows(rows);
    setCount(view, rows.length);
    return { grids: [g], exportData: () => g.exportData(), grid: g };
  },
  onButton(id, h, app) {
    if (id === 'confirmSel') {
      const list = DS.get('inbound').filter(r => h.grid.checked.has(r.inboundNo) && (r.status === '예정' || r.status === '검수중'));
      if (!list.length) { app.toast('입고확정할 예정 건을 선택하십시오.', true); return; }
      confirmDialog(app, list);
    }
  }
};

export function confirmDialog(app, list) {
  const body = `<p>다음 ${list.length}건을 예정수량 그대로 입고확정합니다. 재고와 수불 이력에 즉시 반영됩니다.</p>
<div class="grid-wrap"><table class="g"><thead><tr><th>입고번호</th><th>공급처</th><th>품목명</th><th>수량</th><th>적치 창고</th></tr></thead><tbody>${list.map(r =>
    `<tr><td class="mono">${esc(r.inboundNo)}</td><td>${esc(vendorName(r.vendor))}</td><td>${esc(itemName(r.item))}</td><td class="r">${num(r.planQty)}</td><td class="c">${esc(r.warehouse)}</td></tr>`).join('')}</tbody></table></div>`;
  app.modal('입고확정', body, [{ label: '취소' }, { label: '입고확정', cls: 'pri', onClick: () => {
    const res = list.length === 1 ? confirmInbound(list[0].inboundNo) : confirmInboundBatch(list);
    app.lastRef = list[0].inboundNo;
    app.result(res);
  } }]);
}

export const inboundReg = {
  id: 'inbound.reg', group: 'in', title: '입고예정 등록', crumb: '입고관리 > 입고예정 등록', sid: 'WMS-IB-0201',
  defaults: () => ({ vendor: '', item: '', qty: '', planDate: dplus(1), remark: '' }), search: false, noGrid: true,
  buttons: [{ id: 'save', label: '등록', cls: 'pri' }, { id: 'clear', label: '새로 작성' }],
  render(view, p, app) {
    view.innerHTML = form([
      ['공급처', sel('vendor', vendorList(), p.vendor, '선택'), 'f_vendor', true],
      ['품목', sel('item', itemList(), p.item, '선택'), 'f_item', true],
      ['예정수량', inp('qty', p.qty, '숫자', 'number') + '<span class="hint" id="unitHint"></span>', 'f_qty', true],
      ['입고예정일', inp('planDate', p.planDate, '', 'date'), 'f_planDate', true],
      ['비고', inp('remark', p.remark, '특이사항'), 'f_remark']
    ], 2) + '<div class="panel" id="info"></div>';
    const info = () => {
      const it = DS.item[view.querySelector('#f_item').value];
      view.querySelector('#unitHint').textContent = it ? it.unit : '';
      if (!it) { view.querySelector('#info').innerHTML = '<b style="color:var(--navy)">품목 정보</b><p style="color:var(--muted)">품목을 선택하면 현재고와 안전재고가 표시됩니다.</p>'; return; }
      const st = DS.get('inventory').filter(x => x.item === it.code).reduce((s, x) => s + x.qty, 0);
      const pend = DS.get('inbound').filter(x => x.item === it.code && (x.status === '예정' || x.status === '검수중')).reduce((s, x) => s + x.planQty, 0);
      view.querySelector('#info').innerHTML = `<b style="color:var(--navy)">품목 정보</b><table class="form" style="margin-top:6px"><tbody><tr><th>품목</th><td>${esc(it.code + ' ' + it.name)} (${esc(it.spec)})</td><th>기본 공급처</th><td>${esc(vendorName(it.vendor))}</td></tr><tr><th>현재고</th><td>${num(st)} ${esc(it.unit)}</td><th>안전재고</th><td>${num(it.safetyStock)} ${esc(it.unit)}</td></tr><tr><th>입고 대기</th><td>${num(pend)} ${esc(it.unit)}</td><th>적치 창고</th><td>${esc(it.warehouse)}창고</td></tr></tbody></table>`;
      const vs = view.querySelector('#f_vendor');
      if (!vs.value) vs.value = it.vendor;
    };
    view.querySelector('#f_item').onchange = info;
    info();
    return {};
  },
  onButton(id, h, app) {
    if (id === 'clear') { app.open('inbound.reg', {}, { reset: true }); return; }
    app.readForm();
    const p = app.tab().params;
    const res = app.result(registerInbound({ vendor: p.vendor, item: p.item, qty: Number(p.qty), planDate: p.planDate, remark: p.remark }));
    if (res.ok) { app.lastRef = res.ref; app.open('inbound.plan', { from: p.planDate, to: p.planDate, vendor: '', item: '', status: '' }); }
  }
};

export const inboundResult = {
  id: 'inbound.result', group: 'in', title: '입고실적 조회', crumb: '입고관리 > 입고실적 조회', sid: 'WMS-IB-0301',
  defaults: () => ({ from: dplus(-7), to: today(), vendor: '', item: '' }),
  condText: p => [p.from + ' ~ ' + p.to, p.vendor && vendorName(p.vendor), p.item && itemName(p.item)].filter(Boolean).join(' / '),
  render(view, p, app) {
    view.innerHTML = form([
      ['입고일자', inp('from', p.from, '', 'date') + ' ~ ' + inp('to', p.to, '', 'date', 'f_to'), 'f_from'],
      ['공급처', sel('vendor', vendorList(), p.vendor), 'f_vendor'],
      ['품목', sel('item', itemList(), p.item), 'f_item']
    ]) + panel('입고실적', '<div id="g1"></div>');
    const rows = DS.get('inbound').filter(r => app.inCenter(r) && r.receivedQty > 0 && inRange(r.receivedDate, p.from, p.to) &&
      (!p.vendor || r.vendor === p.vendor) && (!p.item || r.item === p.item))
      .map(r => { const it = DS.item[r.item]; return Object.assign({}, r, { vendorName: vendorName(r.vendor), itemName: it.name, unit: it.unit, amount: r.receivedQty * it.price, diff: r.receivedQty - r.planQty, inspectorName: userName(r.inspector) }); })
      .sort((a, b) => b.receivedDate.localeCompare(a.receivedDate) || b.inboundNo.localeCompare(a.inboundNo));
    const g = new Grid(view.querySelector('#g1'), {
      rowId: r => r.inboundNo,
      columns: [
        { key: 'receivedDate', label: '입고일자', cls: 'c' },
        { key: 'inboundNo', label: '입고번호', cls: 'mono' },
        { key: 'vendorName', label: '공급처' },
        { key: 'itemName', label: '품목명' },
        { key: 'planQty', label: '예정수량', cls: 'r', render: r => num(r.planQty) },
        { key: 'receivedQty', label: '입고수량', cls: 'r', render: r => num(r.receivedQty) },
        { key: 'diff', label: '차이', cls: 'r', render: r => r.diff ? `<span class="neg">${num(r.diff)}</span>` : '0' },
        { key: 'unit', label: '단위', cls: 'c' },
        { key: 'amount', label: '입고금액(원)', cls: 'r', render: r => num(r.amount) },
        { key: 'location', label: '적치 로케이션', cls: 'c mono' },
        { key: 'status', label: '상태', cls: 'c', render: r => badge(r.status) },
        { key: 'inspectorName', label: '검수자', cls: 'c' },
        { key: 'remark', label: '비고' }
      ],
      sumRow: all => `<tr class="sum"><td colspan="5" class="c">합계</td><td class="r">${num(all.reduce((s, r) => s + r.planQty, 0))}</td><td class="r">${num(all.reduce((s, r) => s + r.receivedQty, 0))}</td><td></td><td></td><td class="r">${num(all.reduce((s, r) => s + r.amount, 0))}</td><td colspan="4"></td></tr>`
    });
    g.setRows(rows);
    setCount(view, rows.length);
    return { grids: [g], exportData: () => g.exportData() };
  }
};
