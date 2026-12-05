import { DS, addDays } from '../data.js';
import { esc, num } from '../grid.js';
import { itemName, customerName, carrierName } from '../ui.js';
import { trackModal } from './delivery.js';
import { noticeModal } from './system.js';

const C1 = '#257de0', C2 = '#f47230';
let charts = [];

export const dashboard = {
  id: 'dashboard', group: 'home', title: '물류현황 대시보드', crumb: '홈 > 물류현황', sid: 'WMS-DB-0001',
  defaults: () => ({}), search: false, noGrid: true,
  buttons: [{ id: 'reload', label: '새로고침' }],
  render(view, p, app) {
    charts.forEach(c => c.destroy()); charts = [];
    const T = DS.today;
    const ib = DS.get('inbound').filter(r => app.inCenter(r));
    const ob = DS.get('outbound').filter(r => app.inCenter(r));
    const tIn = ib.filter(r => r.planDate === T), tOut = ob.filter(r => r.shipDate === T && r.status !== '취소');
    const tot = {};
    for (const x of DS.get('inventory')) if (app.inCenter(x)) tot[x.item] = (tot[x.item] || 0) + x.qty;
    const low = DS.get('items').filter(i => (tot[i.code] || 0) < i.safetyStock).map(i => ({ code: i.code, name: i.name, qty: tot[i.code] || 0, safe: i.safetyStock, rate: Math.round((tot[i.code] || 0) / i.safetyStock * 100) })).sort((a, b) => a.rate - b.rate);
    const delayed = DS.get('shipments').filter(s => s.status === '지연');
    const value = DS.get('inventory').filter(x => app.inCenter(x)).reduce((s, x) => s + x.qty * DS.item[x.item].price, 0);
    const kpi = (k, v, s, go, warn) => `<button class="kpi${warn ? ' warn' : ''}" data-go="${go}"><span class="k">${k}</span><span class="v">${v}</span><span class="s">${s}</span></button>`;
    view.innerHTML = `
<div class="kpis">
${kpi('금일 입고예정', tIn.length + '건', '입고완료 ' + tIn.filter(r => r.status === '입고완료').length + ' · 미확정 ' + tIn.filter(r => r.status === '예정' || r.status === '검수중').length, 'in', tIn.some(r => r.status === '예정'))}
${kpi('금일 출고지시', tOut.length + '건', '출고완료 ' + tOut.filter(r => r.status === '출고완료').length + ' · 작업중 ' + tOut.filter(r => r.status !== '출고완료').length, 'out')}
${kpi('재고부족 품목', low.length + '건', '안전재고 미달', 'low', low.length > 0)}
${kpi('지연배송', delayed.length + '건', '도착예정일 경과', 'delay', delayed.length > 0)}
${kpi('재고 금액', Math.round(value / 1000000).toLocaleString() + '백만원', DS.get('inventory').filter(x => app.inCenter(x) && x.qty > 0).length + '개 로케이션 보관', 'stock')}
</div>
<div class="cols2">
  <div class="panel"><div class="panel-head"><b>최근 14일 입고·출고 건수</b></div><div class="chart-box"><canvas id="ch1" role="img" aria-label="최근 14일 입고 건수와 출고 건수 추이"></canvas></div></div>
  <div class="panel"><div class="panel-head"><b>창고별 재고 금액 (백만원)</b></div><div class="chart-box"><canvas id="ch2" role="img" aria-label="창고별 재고 금액"></canvas></div></div>
</div>
<div class="cols3">
  <div class="panel"><div class="panel-head"><b>재고부족 품목</b><button class="btn sm" data-go="low">전체 보기</button></div><div class="grid-wrap"><table class="g"><thead><tr><th>품목명</th><th>현재고</th><th>안전재고</th><th>충족률</th></tr></thead><tbody>${low.slice(0, 6).map(r => `<tr><td>${esc(r.name)}</td><td class="r neg">${num(r.qty)}</td><td class="r">${num(r.safe)}</td><td class="r">${r.rate}%</td></tr>`).join('')}</tbody></table></div></div>
  <div class="panel"><div class="panel-head"><b>지연배송</b><button class="btn sm" data-go="delay">전체 보기</button></div><div class="grid-wrap"><table class="g"><thead><tr><th>운송장</th><th>납품처</th><th>운송사</th><th>도착예정</th></tr></thead><tbody>${delayed.slice(0, 6).map(s => `<tr class="click" data-wb="${esc(s.waybillNo)}"><td class="mono">${esc(s.waybillNo)}</td><td>${esc(customerName(s.customer))}</td><td>${esc(carrierName(s.carrier))}</td><td class="c">${esc(s.eta)}</td></tr>`).join('')}</tbody></table></div></div>
  <div class="panel"><div class="panel-head"><b>공지사항</b><button class="btn sm" data-go="notice">전체 보기</button></div>${DS.get('notices').slice(0, 5).map(n => `<div class="notice-line">${n.important ? '<span class="badge warn">중요</span>' : ''}<button data-n="${n.id}">${esc(n.title)}</button><span class="dt">${esc(n.date.slice(5))}</span></div>`).join('')}</div>
</div>`;
    const go = { in: ['inbound.plan', { from: T, to: T, vendor: '', item: '', status: '' }], out: ['outbound.pick', { date: T }], low: ['stock.low', {}], delay: ['ship.delay', {}], stock: ['stock.list', {}], notice: ['sys.notice', {}] };
    view.querySelectorAll('[data-go]').forEach(b => b.onclick = () => { const g = go[b.dataset.go]; app.open(g[0], g[1], { reset: true }); });
    view.querySelectorAll('[data-wb]').forEach(tr => tr.onclick = () => trackModal(app, tr.dataset.wb));
    view.querySelectorAll('[data-n]').forEach(b => b.onclick = () => noticeModal(app, b.dataset.n));

    const days = [...Array(14)].map((_, i) => addDays(T, i - 13));
    const inC = days.map(d => ib.filter(r => r.receivedDate === d).length);
    const outC = days.map(d => ob.filter(r => r.shipDate === d && r.status === '출고완료').length);
    const font = { family: "'Malgun Gothic', 'Noto Sans KR', sans-serif", size: 11 };
    Chart.defaults.font = font;
    Chart.defaults.color = '#4A5566';
    charts.push(new Chart(view.querySelector('#ch1'), {
      type: 'line',
      data: { labels: days.map(d => d.slice(5)), datasets: [
        { label: '입고 건수', data: inC, borderColor: C1, backgroundColor: C1, borderWidth: 2, pointRadius: 3, pointHoverRadius: 5, tension: 0.25 },
        { label: '출고 건수', data: outC, borderColor: C2, backgroundColor: C2, borderWidth: 2, pointRadius: 3, pointHoverRadius: 5, tension: 0.25 }] },
      options: { maintainAspectRatio: false, interaction: { mode: 'index', intersect: false },
        plugins: { legend: { position: 'top', align: 'end', labels: { boxWidth: 12, boxHeight: 2 } } },
        scales: { x: { grid: { display: false } }, y: { beginAtZero: true, grid: { color: '#EEF1F5' }, ticks: { precision: 0 } } } }
    }));
    const whs = DS.get('centers').filter(c => app.center === 'ALL' || c.code === app.center).flatMap(c => c.warehouses.map(w => w.code));
    const whVal = whs.map(w => Math.round(DS.get('inventory').filter(x => x.warehouse === w).reduce((s, x) => s + x.qty * DS.item[x.item].price, 0) / 100000) / 10);
    charts.push(new Chart(view.querySelector('#ch2'), {
      type: 'bar',
      data: { labels: whs.map(w => w + '창고'), datasets: [{ label: '재고 금액(백만원)', data: whVal, backgroundColor: C1, borderRadius: 4, maxBarThickness: 44 }] },
      options: { maintainAspectRatio: false, plugins: { legend: { display: false }, tooltip: { callbacks: { label: c => c.parsed.y.toLocaleString() + ' 백만원' } } },
        scales: { x: { grid: { display: false } }, y: { beginAtZero: true, grid: { color: '#EEF1F5' } } } }
    }));
    return {};
  },
  onButton(id, h, app) { app.refresh(); }
};
