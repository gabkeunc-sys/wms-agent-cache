import { DS } from '../data.js';
import { Grid, badge, esc, num } from '../grid.js';
import { createOutbound, advanceOutbound, cancelOutbound, availableQty } from '../ops.js';
import { form, sel, inp, itemList, customerList, carrierList, today, dplus, itemName, customerName, carrierName, userName, inRange, panel, setCount } from '../ui.js';

const statusList = [['지시', '지시'], ['피킹중', '피킹중'], ['검수완료', '검수완료'], ['출고완료', '출고완료'], ['취소', '취소']];
const NEXT = { '지시': '피킹 시작', '피킹중': '검수 완료', '검수완료': '출고 확정' };

function decorate(r) {
  const it = DS.item[r.item];
  return Object.assign({}, r, { customerName: customerName(r.customer), itemName: it.name, unit: it.unit, carrierName: carrierName(r.carrier), pickerName: userName(r.picker), amount: r.qty * it.price, region: DS.customer[r.customer].region });
}

function actionCell(r) {
  if (r.status === '출고완료' || r.status === '취소') return '';
  return `<button class="btn sm line" data-act="next" data-id="${esc(r.outboundNo)}">${NEXT[r.status]}</button> <button class="btn sm" data-act="cancel" data-id="${esc(r.outboundNo)}">취소</button>`;
}

export function outboundAction(app, act, r) {
  if (act === 'next') { app.lastRef = r.outboundNo; app.result(advanceOutbound(r.outboundNo)); }
  if (act === 'cancel') {
    app.modal('출고지시 취소', `<p>${esc(r.outboundNo)} (${esc(customerName(r.customer))} / ${esc(itemName(r.item))} ${num(r.qty)})을 취소합니다. 할당된 재고가 해제됩니다.</p>`,
      [{ label: '닫기' }, { label: '출고지시 취소', cls: 'pri', onClick: () => { app.result(cancelOutbound(r.outboundNo)); } }]);
  }
}

export const outboundList = {
  id: 'outbound.list', group: 'ob', title: '출고지시 조회', crumb: '출고관리 > 출고지시 조회', sid: 'WMS-OB-0101',
  defaults: () => ({ from: today(), to: dplus(3), customer: '', item: '', status: '' }),
  condText: p => [p.from + ' ~ ' + p.to, p.customer && customerName(p.customer), p.item && itemName(p.item), p.status].filter(Boolean).join(' / '),
  render(view, p, app) {
    view.innerHTML = form([
      ['출고일자', inp('from', p.from, '', 'date') + ' ~ ' + inp('to', p.to, '', 'date', 'f_to'), 'f_from'],
      ['납품처', sel('customer', customerList(), p.customer), 'f_customer'],
      ['품목', sel('item', itemList(), p.item), 'f_item'],
      ['진행상태', sel('status', statusList, p.status), 'f_status']
    ]) + panel('출고지시 목록', '<div id="g1"></div>');
    const rows = DS.get('outbound').filter(r => app.inCenter(r) && inRange(r.shipDate, p.from, p.to) && (!p.customer || r.customer === p.customer) &&
      (!p.item || r.item === p.item) && (!p.status || r.status === p.status)).map(decorate)
      .sort((a, b) => a.shipDate.localeCompare(b.shipDate) || b.outboundNo.localeCompare(a.outboundNo));
    const g = new Grid(view.querySelector('#g1'), {
      rowId: r => r.outboundNo, highlight: r => r.outboundNo === app.lastRef,
      columns: [
        { key: 'outboundNo', label: '출고번호', cls: 'mono' },
        { key: 'orderNo', label: '주문번호', cls: 'mono' },
        { key: 'shipDate', label: '출고일자', cls: 'c' },
        { key: 'customerName', label: '납품처' },
        { key: 'region', label: '지역' },
        { key: 'itemName', label: '품목명' },
        { key: 'qty', label: '지시수량', cls: 'r', render: r => num(r.qty) },
        { key: 'unit', label: '단위', cls: 'c' },
        { key: 'carrierName', label: '운송사' },
        { key: 'status', label: '진행상태', cls: 'c', render: r => badge(r.status) },
        { key: 'waybillNo', label: '운송장번호', cls: 'mono' },
        { key: 'pickerName', label: '작업자', cls: 'c' },
        { key: '', label: '처리', cls: 'c', noExport: true, render: actionCell }
      ],
      onAction: (act, r) => outboundAction(app, act, r)
    });
    g.setRows(rows);
    setCount(view, rows.length);
    return { grids: [g], exportData: () => g.exportData() };
  }
};

export const outboundReg = {
  id: 'outbound.reg', group: 'ob', title: '출고지시 등록', crumb: '출고관리 > 출고지시 등록', sid: 'WMS-OB-0201',
  defaults: () => ({ customer: '', item: '', qty: '', shipDate: today(), carrier: '', remark: '' }), search: false, noGrid: true,
  buttons: [{ id: 'save', label: '등록', cls: 'pri' }, { id: 'clear', label: '새로 작성' }],
  render(view, p, app) {
    view.innerHTML = form([
      ['납품처', sel('customer', customerList(), p.customer, '선택'), 'f_customer', true],
      ['품목', sel('item', itemList(), p.item, '선택'), 'f_item', true],
      ['지시수량', inp('qty', p.qty, '숫자', 'number') + '<span class="hint" id="availHint"></span>', 'f_qty', true],
      ['출고일자', inp('shipDate', p.shipDate, '', 'date'), 'f_shipDate', true],
      ['운송사', sel('carrier', carrierList(), p.carrier, '자동 배정'), 'f_carrier'],
      ['비고', inp('remark', p.remark, '특이사항'), 'f_remark']
    ], 2) + '<div class="panel" id="info"></div>';
    const upd = () => {
      const it = DS.item[view.querySelector('#f_item').value];
      const cu = DS.customer[view.querySelector('#f_customer').value];
      view.querySelector('#availHint').textContent = it ? '가용 ' + num(availableQty(it.code)) + ' ' + it.unit : '';
      view.querySelector('#info').innerHTML = `<b style="color:var(--navy)">출고 정보</b><table class="form" style="margin-top:6px"><tbody>
<tr><th>납품처</th><td>${cu ? esc(cu.name + ' · ' + cu.region + ' · 담당 ' + cu.contact + ' ' + cu.phone) : '-'}</td><th>등급</th><td>${cu ? esc(cu.grade) : '-'}</td></tr>
<tr><th>품목</th><td>${it ? esc(it.code + ' ' + it.name + ' (' + it.spec + ')') : '-'}</td><th>단가</th><td>${it ? num(it.price) + '원' : '-'}</td></tr>
<tr><th>가용재고</th><td>${it ? num(availableQty(it.code)) + ' ' + esc(it.unit) : '-'}</td><th>자동 배정 운송사</th><td>${cu ? esc(carrierName(cu.area === '수도권' ? 'T01' : 'T02')) : '-'}</td></tr></tbody></table>`;
    };
    view.querySelector('#f_item').onchange = upd;
    view.querySelector('#f_customer').onchange = upd;
    upd();
    return {};
  },
  onButton(id, h, app) {
    if (id === 'clear') { app.open('outbound.reg', {}, { reset: true }); return; }
    app.readForm();
    const p = app.tab().params;
    const res = app.result(createOutbound({ customer: p.customer, item: p.item, qty: Number(p.qty), shipDate: p.shipDate, carrier: p.carrier, remark: p.remark }));
    if (res.ok) { app.lastRef = res.ref; app.open('outbound.list', { from: p.shipDate, to: p.shipDate, customer: '', item: '', status: '' }, { reset: true }); }
  }
};

export const outboundPick = {
  id: 'outbound.pick', group: 'ob', title: '피킹 작업 현황', crumb: '출고관리 > 피킹 작업 현황', sid: 'WMS-OB-0301',
  defaults: () => ({ date: today() }),
  buttons: [{ id: 'advSel', label: '선택 건 다음 단계', cls: 'line' }],
  condText: p => p.date,
  render(view, p, app) {
    const list = DS.get('outbound').filter(r => app.inCenter(r) && r.shipDate === p.date && r.status !== '취소').map(decorate);
    const cnt = s => list.filter(r => r.status === s).length;
    view.innerHTML = form([['출고일자', inp('date', p.date, '', 'date'), 'f_date']]) +
      `<div class="kpis">${['지시', '피킹중', '검수완료', '출고완료'].map(s => `<div class="kpi${s === '지시' && cnt(s) ? ' warn' : ''}"><span class="k">${s}</span><span class="v">${cnt(s)}건</span><span class="s">${num(list.filter(r => r.status === s).reduce((a, r) => a + r.qty, 0))} 수량</span></div>`).join('')}</div>` +
      panel('작업 대상', '<div id="g1"></div>');
    const rows = list.map(r => Object.assign(r, { loc: (DS.get('inventory').find(x => x.item === r.item && x.qty > 0) || {}).location || '-' }))
      .sort((a, b) => ['지시', '피킹중', '검수완료', '출고완료'].indexOf(a.status) - ['지시', '피킹중', '검수완료', '출고완료'].indexOf(b.status) || a.loc.localeCompare(b.loc));
    const g = new Grid(view.querySelector('#g1'), {
      check: true, rowId: r => r.outboundNo, highlight: r => r.outboundNo === app.lastRef,
      columns: [
        { key: 'status', label: '진행상태', cls: 'c', render: r => badge(r.status) },
        { key: 'outboundNo', label: '출고번호', cls: 'mono' },
        { key: 'loc', label: '피킹 로케이션', cls: 'c mono' },
        { key: 'itemName', label: '품목명' },
        { key: 'qty', label: '수량', cls: 'r', render: r => num(r.qty) },
        { key: 'unit', label: '단위', cls: 'c' },
        { key: 'customerName', label: '납품처' },
        { key: 'carrierName', label: '운송사' },
        { key: 'pickerName', label: '작업자', cls: 'c' },
        { key: '', label: '처리', cls: 'c', noExport: true, render: r => r.status === '출고완료' ? esc(r.waybillNo || '') : `<button class="btn sm line" data-act="next" data-id="${esc(r.outboundNo)}">${NEXT[r.status]}</button>` }
      ],
      onAction: (act, r) => outboundAction(app, act, r)
    });
    g.setRows(rows);
    setCount(view, rows.length);
    return { grids: [g], exportData: () => g.exportData(), grid: g };
  },
  onButton(id, h, app) {
    const ids = [...h.grid.checked];
    if (!ids.length) { app.toast('처리할 출고 건을 선택하십시오.', true); return; }
    let n = 0;
    for (const no of ids) if (advanceOutbound(no).ok) n++;
    app.toast(n + '건을 다음 단계로 진행했습니다.');
  }
};
