import { DS } from '../data.js';
import { Grid, badge, esc, num } from '../grid.js';
import { form, sel, inp, whList, vendorName, panel, setCount } from '../ui.js';

export function itemModal(app, code) {
  const it = DS.item[code];
  if (!it) return;
  const inv = DS.get('inventory').filter(x => x.item === code && x.qty > 0);
  const tot = inv.reduce((s, x) => s + x.qty, 0);
  const body = `<table class="form"><tbody>
<tr><th>품목코드</th><td class="mono">${esc(it.code)}</td><th>품목명</th><td>${esc(it.name)}</td></tr>
<tr><th>분류</th><td>${esc(it.category)}</td><th>규격</th><td>${esc(it.spec)}</td></tr>
<tr><th>단위</th><td>${esc(it.unit)}</td><th>단가</th><td>${num(it.price)}원</td></tr>
<tr><th>안전재고</th><td>${num(it.safetyStock)}</td><th>현재고</th><td>${num(tot)} ${tot < it.safetyStock ? badge('부족') : badge('정상')}</td></tr>
<tr><th>기본 공급처</th><td>${esc(vendorName(it.vendor))}</td><th>기본 창고</th><td>${esc(it.warehouse)}창고</td></tr>
<tr><th>검색 별칭</th><td colspan="3">${esc(it.aliases.join(', '))}</td></tr></tbody></table>
<b style="color:var(--navy)">로케이션별 재고</b><div class="grid-wrap"><table class="g"><thead><tr><th>로케이션</th><th>현재고</th><th>할당</th><th>LOT</th><th>입고일</th></tr></thead><tbody>${inv.map(x => `<tr><td class="c mono">${esc(x.location)}</td><td class="r">${num(x.qty)}</td><td class="r">${num(x.allocated)}</td><td class="mono">${esc(x.lot)}</td><td class="c">${esc(x.inDate)}</td></tr>`).join('') || '<tr><td colspan="5" class="empty">재고 없음</td></tr>'}</tbody></table></div>`;
  app.modal('품목 상세 · ' + it.name, body, [{ label: '재고현황 보기', onClick: () => app.open('stock.list', { item: code }, { reset: true }) }, { label: '닫기', cls: 'pri' }], true);
}

export const masterItem = {
  id: 'master.item', group: 'md', title: '품목 관리', crumb: '기준정보 > 품목 관리', sid: 'WMS-MD-0101',
  defaults: () => ({ category: '', kw: '', item: '' }),
  condText: p => [p.category, p.kw].filter(Boolean).join(' / '),
  render(view, p, app) {
    const cats = [...new Set(DS.get('items').map(i => i.category))].map(c => [c, c]);
    view.innerHTML = form([['품목분류', sel('category', cats, p.category), 'f_category'], ['품목명 검색', inp('kw', p.kw, '품목명·코드 일부'), 'f_kw']]) +
      panel('품목 목록', '<div id="g1"></div>', '<span style="color:var(--muted)">행을 누르면 상세 정보가 열린다</span>');
    const tot = {};
    for (const x of DS.get('inventory')) tot[x.item] = (tot[x.item] || 0) + x.qty;
    const rows = DS.get('items').filter(i => (!p.category || i.category === p.category) && (!p.kw || i.name.includes(p.kw) || i.code.includes(p.kw.toUpperCase())) && (!p.item || i.code === p.item))
      .map(i => Object.assign({}, i, { vendorName: vendorName(i.vendor), stock: tot[i.code] || 0, alias: i.aliases.join(', ') }));
    const g = new Grid(view.querySelector('#g1'), {
      rowId: r => r.code, onRowClick: r => itemModal(app, r.code),
      columns: [
        { key: 'code', label: '품목코드', cls: 'mono' },
        { key: 'name', label: '품목명' },
        { key: 'category', label: '분류', cls: 'c' },
        { key: 'spec', label: '규격' },
        { key: 'unit', label: '단위', cls: 'c' },
        { key: 'price', label: '단가(원)', cls: 'r', render: r => num(r.price) },
        { key: 'safetyStock', label: '안전재고', cls: 'r', render: r => num(r.safetyStock) },
        { key: 'stock', label: '현재고', cls: 'r', render: r => num(r.stock) },
        { key: 'vendorName', label: '기본 공급처' },
        { key: 'warehouse', label: '기본 창고', cls: 'c' },
        { key: 'alias', label: '검색 별칭' },
        { key: 'useYn', label: '사용', cls: 'c' }
      ]
    });
    g.setRows(rows);
    setCount(view, rows.length);
    if (p.item && rows.length === 1 && !p._shown) { p._shown = 1; setTimeout(() => itemModal(app, p.item), 0); }
    return { grids: [g], exportData: () => g.exportData() };
  }
};

export const masterPartner = {
  id: 'master.partner', group: 'md', title: '거래처 관리', crumb: '기준정보 > 거래처 관리', sid: 'WMS-MD-0201',
  defaults: () => ({ type: '', kw: '' }),
  condText: p => [p.type, p.kw].filter(Boolean).join(' / '),
  render(view, p, app) {
    view.innerHTML = form([['거래처 구분', sel('type', [['공급처', '공급처'], ['납품처', '납품처']], p.type), 'f_type'], ['거래처명 검색', inp('kw', p.kw, '거래처명 일부'), 'f_kw']]) +
      panel('거래처 목록', '<div id="g1"></div>');
    const all = [...DS.get('vendors').map(v => Object.assign({ area: '', grade: '' }, v, { extra: v.category + ' · 리드타임 ' + v.leadDays + '일' })),
      ...DS.get('customers').map(c => Object.assign({}, c, { extra: c.area + ' 권역 · 등급 ' + c.grade }))];
    const rows = all.filter(r => (!p.type || r.type === p.type) && (!p.kw || r.name.includes(p.kw)));
    const g = new Grid(view.querySelector('#g1'), {
      rowId: r => r.code,
      onRowClick: r => r.type === '공급처' ? app.open('inbound.result', { vendor: r.code }, { reset: true }) : app.open('outbound.list', { customer: r.code, from: DS.today.slice(0, 8) + '01' }, { reset: true }),
      columns: [
        { key: 'code', label: '거래처코드', cls: 'mono' },
        { key: 'type', label: '구분', cls: 'c', render: r => badge(r.type) },
        { key: 'name', label: '거래처명' },
        { key: 'region', label: '지역' },
        { key: 'extra', label: '거래 조건' },
        { key: 'contact', label: '담당자', cls: 'c' },
        { key: 'phone', label: '연락처', cls: 'c' },
        { key: 'since', label: '거래 시작일', cls: 'c' },
        { key: 'useYn', label: '사용', cls: 'c' }
      ]
    });
    g.setRows(rows);
    setCount(view, rows.length);
    return { grids: [g], exportData: () => g.exportData() };
  }
};

export const masterLocation = {
  id: 'master.location', group: 'md', title: '로케이션 관리', crumb: '기준정보 > 로케이션 관리', sid: 'WMS-MD-0301',
  defaults: () => ({ wh: '', use: '' }),
  condText: p => [p.wh && p.wh + '창고', p.use].filter(Boolean).join(' / '),
  render(view, p, app) {
    view.innerHTML = form([['창고', sel('wh', whList(), p.wh), 'f_wh'], ['적재 상태', sel('use', [['빈 로케이션', '빈 로케이션'], ['사용중', '사용중'], ['80% 이상', '80% 이상']], p.use), 'f_use']]) + panel('로케이션 목록', '<div id="g1"></div>');
    const used = {}, items = {};
    for (const x of DS.get('inventory')) { used[x.location] = (used[x.location] || 0) + x.qty; if (x.qty > 0) (items[x.location] = items[x.location] || []).push(DS.item[x.item].name); }
    const rows = DS.get('locations').filter(l => app.inCenter(l) && (!p.wh || l.warehouse === p.wh)).map(l => {
      const u = used[l.code] || 0;
      return Object.assign({}, l, { centerName: DS.center[l.center].name, used: u, rate: Math.round(u / l.capacity * 100), items: (items[l.code] || []).join(', ') });
    }).filter(r => !p.use || (p.use === '빈 로케이션' ? r.used === 0 : p.use === '사용중' ? r.used > 0 : r.rate >= 80));
    const g = new Grid(view.querySelector('#g1'), {
      rowId: r => r.code, pageSize: 24,
      columns: [
        { key: 'code', label: '로케이션', cls: 'c mono' },
        { key: 'centerName', label: '센터' },
        { key: 'warehouse', label: '창고', cls: 'c' },
        { key: 'rack', label: '랙', cls: 'c' },
        { key: 'level', label: '단', cls: 'c' },
        { key: 'type', label: '유형', cls: 'c' },
        { key: 'capacity', label: '용량', cls: 'r', render: r => num(r.capacity) },
        { key: 'used', label: '적재량', cls: 'r', render: r => num(r.used) },
        { key: 'rate', label: '적재율(%)', cls: 'r', render: r => r.rate >= 80 ? `<span class="neg">${r.rate}</span>` : r.rate },
        { key: 'items', label: '보관 품목' }
      ]
    });
    g.setRows(rows);
    setCount(view, rows.length);
    return { grids: [g], exportData: () => g.exportData() };
  }
};

export const masterCarrier = {
  id: 'master.carrier', group: 'md', title: '운송사 관리', crumb: '기준정보 > 운송사 관리', sid: 'WMS-MD-0401',
  defaults: () => ({}), search: false,
  render(view, p, app) {
    view.innerHTML = panel('운송사 목록', '<div id="g1"></div>');
    const rows = DS.get('carriers').map(c => Object.assign({}, c, { cnt: DS.get('shipments').filter(s => s.carrier === c.code).length }));
    const g = new Grid(view.querySelector('#g1'), {
      rowId: r => r.code,
      columns: [
        { key: 'code', label: '운송사코드', cls: 'mono c' },
        { key: 'name', label: '운송사명' },
        { key: 'type', label: '구분', cls: 'c' },
        { key: 'coverage', label: '배송권역', cls: 'c' },
        { key: 'tel', label: '대표번호', cls: 'c' },
        { key: 'waybillPrefix', label: '운송장 접두번호', cls: 'c' },
        { key: 'cnt', label: '최근 30일 배송', cls: 'r' }
      ]
    });
    g.setRows(rows);
    setCount(view, rows.length);
    return { grids: [g], exportData: () => g.exportData() };
  }
};
