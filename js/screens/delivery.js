import { DS, diffDays } from '../data.js';
import { Grid, badge, esc, num } from '../grid.js';
import { form, sel, inp, customerList, carrierList, today, dplus, customerName, carrierName, itemName, inRange, panel, setCount } from '../ui.js';

const statusList = [['집하', '집하'], ['간선이동', '간선이동'], ['배송중', '배송중'], ['배송완료', '배송완료'], ['지연', '지연']];

function decorate(s) {
  const ob = DS.get('outbound').find(o => o.outboundNo === s.outboundNo) || {};
  const late = s.status === '지연' ? diffDays(DS.today, s.eta) : 0;
  return Object.assign({}, s, { customerName: customerName(s.customer), carrierName: carrierName(s.carrier), itemName: ob.item ? itemName(ob.item) : '', qty: ob.qty, lateDays: late, delayReason: s.delayReason || '' });
}

export function trackModal(app, wb) {
  const s = DS.get('shipments').find(x => x.waybillNo === wb);
  if (!s) { app.toast('운송장번호를 찾을 수 없습니다: ' + wb, true); return; }
  const d = decorate(s);
  const car = DS.carrier[s.carrier];
  const body = `<table class="form"><tbody>
<tr><th>운송장번호</th><td class="mono">${esc(s.waybillNo)}</td><th>배송상태</th><td>${badge(s.status)}</td></tr>
<tr><th>운송사</th><td>${esc(car.name)} (${esc(car.tel)})</td><th>출고번호</th><td class="mono">${esc(s.outboundNo)}</td></tr>
<tr><th>납품처</th><td>${esc(d.customerName)} · ${esc(s.region)}</td><th>품목</th><td>${esc(d.itemName)} ${num(d.qty)}</td></tr>
<tr><th>출고일</th><td>${esc(s.shipDate)}</td><th>도착예정</th><td>${esc(s.eta)}${d.lateDays > 0 ? ` <span class="badge warn">${d.lateDays}일 지연</span>` : ''}</td></tr>
<tr><th>현재 위치</th><td>${esc(s.current)}</td><th>박스 수</th><td>${num(s.boxes)}</td></tr></tbody></table>
<b style="color:var(--navy)">배송 이력</b><ul class="timeline">${s.events.slice().reverse().map(e => `<li class="${e.what.startsWith('지연') ? 'warn' : ''}"><span class="t">${esc(e.at)}</span> · <b>${esc(e.what)}</b> · ${esc(e.where)}</li>`).join('')}</ul>`;
  app.modal('배송 추적 · ' + wb, body, [{ label: '닫기' }], true);
}

export const shipTrack = {
  id: 'ship.track', group: 'dl', title: '배송추적 조회', crumb: '배송관리 > 배송추적 조회', sid: 'WMS-DL-0101',
  defaults: () => ({ from: dplus(-7), to: today(), waybill: '', customer: '', carrier: '', status: '' }),
  condText: p => [p.waybill || (p.from + ' ~ ' + p.to), p.customer && customerName(p.customer), p.carrier && carrierName(p.carrier), p.status].filter(Boolean).join(' / '),
  render(view, p, app) {
    view.innerHTML = form([
      ['출고일자', inp('from', p.from, '', 'date') + ' ~ ' + inp('to', p.to, '', 'date', 'f_to'), 'f_from'],
      ['운송장번호', inp('waybill', p.waybill, '0000-0000'), 'f_waybill'],
      ['납품처', sel('customer', customerList(), p.customer), 'f_customer'],
      ['운송사', sel('carrier', carrierList(), p.carrier), 'f_carrier'],
      ['배송상태', sel('status', statusList, p.status), 'f_status']
    ]) + panel('배송 목록', '<div id="g1"></div>', '<span style="color:var(--muted)">행을 누르면 배송 이력이 열린다</span>');
    const rows = DS.get('shipments').filter(s => (p.waybill ? s.waybillNo.includes(p.waybill) : inRange(s.shipDate, p.from, p.to)) &&
      (!p.customer || s.customer === p.customer) && (!p.carrier || s.carrier === p.carrier) && (!p.status || s.status === p.status)).map(decorate)
      .sort((a, b) => b.shipDate.localeCompare(a.shipDate));
    const g = new Grid(view.querySelector('#g1'), {
      rowId: r => r.waybillNo, onRowClick: r => trackModal(app, r.waybillNo),
      columns: [
        { key: 'waybillNo', label: '운송장번호', cls: 'mono' },
        { key: 'carrierName', label: '운송사' },
        { key: 'shipDate', label: '출고일', cls: 'c' },
        { key: 'eta', label: '도착예정', cls: 'c' },
        { key: 'customerName', label: '납품처' },
        { key: 'region', label: '지역' },
        { key: 'itemName', label: '품목명' },
        { key: 'boxes', label: '박스', cls: 'r' },
        { key: 'current', label: '현재 위치' },
        { key: 'status', label: '배송상태', cls: 'c', render: r => badge(r.status) },
        { key: 'deliveredDate', label: '배송완료일', cls: 'c' }
      ]
    });
    g.setRows(rows);
    setCount(view, rows.length);
    if (p.waybill && rows.length === 1 && p.open === '1') { p.open = ''; setTimeout(() => trackModal(app, rows[0].waybillNo), 0); }
    return { grids: [g], exportData: () => g.exportData() };
  }
};

export const shipDelay = {
  id: 'ship.delay', group: 'dl', title: '지연배송 현황', crumb: '배송관리 > 지연배송 현황', sid: 'WMS-DL-0201',
  defaults: () => ({ carrier: '' }),
  condText: p => p.carrier ? carrierName(p.carrier) : '',
  render(view, p, app) {
    view.innerHTML = form([['운송사', sel('carrier', carrierList(), p.carrier), 'f_carrier']]) + panel('도착예정일 경과 배송', '<div id="g1"></div>', '<span style="color:var(--muted)">행을 누르면 배송 이력이 열린다</span>');
    const rows = DS.get('shipments').filter(s => s.status === '지연' && (!p.carrier || s.carrier === p.carrier)).map(decorate).sort((a, b) => b.lateDays - a.lateDays);
    const g = new Grid(view.querySelector('#g1'), {
      rowId: r => r.waybillNo, onRowClick: r => trackModal(app, r.waybillNo),
      columns: [
        { key: 'lateDays', label: '지연일수', cls: 'r', render: r => `<span class="neg">${r.lateDays}일</span>` },
        { key: 'waybillNo', label: '운송장번호', cls: 'mono' },
        { key: 'carrierName', label: '운송사' },
        { key: 'customerName', label: '납품처' },
        { key: 'region', label: '지역' },
        { key: 'itemName', label: '품목명' },
        { key: 'shipDate', label: '출고일', cls: 'c' },
        { key: 'eta', label: '도착예정', cls: 'c' },
        { key: 'current', label: '현재 위치' },
        { key: 'delayReason', label: '지연 사유' }
      ]
    });
    g.setRows(rows);
    setCount(view, rows.length);
    return { grids: [g], exportData: () => g.exportData() };
  }
};

export const shipCarrier = {
  id: 'ship.carrier', group: 'dl', title: '운송사별 배송 현황', crumb: '배송관리 > 운송사별 배송 현황', sid: 'WMS-DL-0301',
  defaults: () => ({ from: dplus(-30), to: today() }),
  condText: p => p.from + ' ~ ' + p.to,
  render(view, p, app) {
    view.innerHTML = form([['출고일자', inp('from', p.from, '', 'date') + ' ~ ' + inp('to', p.to, '', 'date', 'f_to'), 'f_from']]) + panel('운송사별 집계', '<div id="g1"></div>');
    const list = DS.get('shipments').filter(s => inRange(s.shipDate, p.from, p.to));
    const rows = DS.get('carriers').map(c => {
      const mine = list.filter(s => s.carrier === c.code);
      const done = mine.filter(s => s.status === '배송완료');
      const ontime = done.filter(s => s.deliveredDate <= s.eta).length;
      return { code: c.code, name: c.name, type: c.type, coverage: c.coverage, total: mine.length, done: done.length,
        moving: mine.filter(s => ['집하', '간선이동', '배송중'].includes(s.status)).length, late: mine.filter(s => s.status === '지연').length,
        boxes: mine.reduce((a, s) => a + s.boxes, 0), rate: done.length ? Math.round(ontime / (done.length + mine.filter(s => s.status === '지연').length) * 1000) / 10 : 0 };
    });
    const g = new Grid(view.querySelector('#g1'), {
      rowId: r => r.code, onRowClick: r => app.open('ship.track', { carrier: r.code, from: p.from, to: p.to, waybill: '', status: '', customer: '' }, { reset: true }),
      columns: [
        { key: 'name', label: '운송사' },
        { key: 'type', label: '구분', cls: 'c' },
        { key: 'coverage', label: '배송권역', cls: 'c' },
        { key: 'total', label: '배송건수', cls: 'r', render: r => num(r.total) },
        { key: 'done', label: '배송완료', cls: 'r', render: r => num(r.done) },
        { key: 'moving', label: '진행중', cls: 'r', render: r => num(r.moving) },
        { key: 'late', label: '지연', cls: 'r', render: r => r.late ? `<span class="neg">${r.late}</span>` : '0' },
        { key: 'boxes', label: '박스 수', cls: 'r', render: r => num(r.boxes) },
        { key: 'rate', label: '정시 배송률(%)', cls: 'r' }
      ]
    });
    g.setRows(rows);
    setCount(view, rows.length);
    return { grids: [g], exportData: () => g.exportData() };
  }
};
