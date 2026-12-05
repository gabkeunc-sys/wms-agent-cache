// 애플리케이션 셸: 메뉴, 화면 탭, 라우팅, 공통 버튼(조회·초기화·엑셀·인쇄), 모달, 알림
import { DS } from './data.js';
import { setUser } from './ops.js';
import { esc } from './grid.js';
import { SCREENS, MENU } from './screens/index.js';
import { NL } from './nl/nl.js';

const $ = (s, el = document) => el.querySelector(s);

class App {
  constructor() {
    this.tabs = [];          // [{id, params}]
    this.active = null;
    this.center = 'ALL';
    this.handle = null;      // 현재 화면이 돌려준 핸들(exportData 등)
  }

  async start() {
    const uid = sessionStorage.getItem('gapcoding-wms:user');
    if (!uid) { location.replace('login.html'); return; }
    await DS.init();
    if (!DS.user[uid]) { sessionStorage.removeItem('gapcoding-wms:user'); location.replace('login.html'); return; }
    this.user = DS.user[uid];
    setUser(uid);
    this.center = sessionStorage.getItem('gapcoding-wms:center') || 'ALL';
    this.drawShell();
    DS.onChange(() => this.refresh());
    window.addEventListener('hashchange', () => this.fromHash());
    if (!this.fromHash()) this.open('dashboard');
    this.nl = new NL(this);
    this.nl.mount($('#nl'));
    setInterval(() => this.tick(), 1000 * 20);
    this.tick();
  }

  tick() {
    const d = new Date();
    const el = $('#clock');
    if (el) el.textContent = DS.today + ' ' + String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
  }

  drawShell() {
    const co = DS.get('company');
    const u = this.user;
    document.title = co.name + ' ' + co.system;
    $('#app').innerHTML = `
<header class="hdr">
  <div class="brand"><img id="brandLogo" class="brand-logo" alt="${esc(co.name)} 로고"><span class="brand-name">${esc(co.name)}</span><span class="brand-sys">${esc(co.system)} ${esc(co.systemCode)}</span></div>
  <nav class="gnb" aria-label="대메뉴" id="gnb"></nav>
  <div class="hdr-right">
    <label for="centerSel" style="color:#B8C6DA">센터</label>
    <select id="centerSel"><option value="ALL">전체 센터</option>${DS.get('centers').map(c => `<option value="${c.code}">${esc(c.name)}</option>`).join('')}</select>
    <span>${esc(u.name)} ${esc(u.title)} · ${esc(u.dept)}</span>
    <span class="clock" id="clock"></span>
    <button class="ghost" id="logout">로그아웃</button>
  </div>
</header>
<section class="nl" id="nl" aria-label="자연어 명령"></section>
<div class="body">
  <aside class="side" id="side" aria-label="업무 메뉴"></aside>
  <main class="main">
    <div class="tabs" id="tabs" role="tablist" aria-label="열린 화면"></div>
    <div class="content" id="content"></div>
  </main>
</div>
<footer class="ftr"><span>서버 상태 정상</span><span id="ftrCenter"></span><span>기준일 ${DS.today}</span><span id="ftrChanged"></span><span class="ml">${esc(co.name)} ${esc(co.systemCode)} v${esc(co.version)}</span></footer>
<div class="toasts" id="toasts" aria-live="polite"></div>`;
    const logo = $('#brandLogo');
    logo.onload = () => logo.classList.add('on');
    if (co.logo) logo.src = co.logo;
    $('#centerSel').value = this.center;
    $('#centerSel').onchange = e => { this.center = e.target.value; sessionStorage.setItem('gapcoding-wms:center', this.center); this.refresh(); };
    $('#logout').onclick = () => { sessionStorage.removeItem('gapcoding-wms:user'); location.replace('login.html'); };
  }

  centerName() { return this.center === 'ALL' ? '전체 센터' : DS.center[this.center].name; }
  inCenter(rec) { return this.center === 'ALL' || rec.center === this.center; }

  drawMenus() {
    const cur = SCREENS[this.active];
    $('#gnb').innerHTML = MENU.map(g => `<button data-g="${g.id}" class="${cur && cur.group === g.id ? 'on' : ''}">${esc(g.label)}</button>`).join('');
    $('#gnb').querySelectorAll('button').forEach(b => b.onclick = () => this.open(MENU.find(g => g.id === b.dataset.g).items[0]));
    $('#side').innerHTML = MENU.map(g => `<h3>${esc(g.label)}</h3>` + g.items.map(id => `<button data-s="${id}" class="${id === this.active ? 'on' : ''}">${esc(SCREENS[id].title)}</button>`).join('')).join('');
    $('#side').querySelectorAll('button').forEach(b => b.onclick = () => this.open(b.dataset.s));
    $('#tabs').innerHTML = this.tabs.map(t => `<div class="tab ${t.id === this.active ? 'on' : ''}"><button role="tab" aria-selected="${t.id === this.active}" data-t="${t.id}">${esc(SCREENS[t.id].title)}</button><button class="x" data-x="${t.id}" aria-label="${esc(SCREENS[t.id].title)} 닫기">×</button></div>`).join('');
    $('#tabs').querySelectorAll('[data-t]').forEach(b => b.onclick = () => this.open(b.dataset.t));
    $('#tabs').querySelectorAll('[data-x]').forEach(b => b.onclick = () => this.close(b.dataset.x));
    $('#ftrCenter').textContent = this.centerName();
    $('#ftrChanged').textContent = DS.changed ? '오늘 처리 ' + DS.changed + '건' : '';
  }

  // 화면 열기: 파라미터가 있으면 기본값 위에 덮어쓴다
  open(id, params, opt = {}) {
    const sc = SCREENS[id];
    if (!sc) return;
    let tab = this.tabs.find(t => t.id === id);
    if (!tab) {
      if (this.tabs.length >= 8) this.tabs.shift();
      tab = { id, params: Object.assign({}, typeof sc.defaults === 'function' ? sc.defaults() : sc.defaults || {}) };
      this.tabs.push(tab);
    }
    if (params) {
      if (opt.reset) tab.params = Object.assign({}, typeof sc.defaults === 'function' ? sc.defaults() : sc.defaults || {});
      Object.assign(tab.params, params);
    }
    this.active = id;
    this.writeHash(tab);
    this.render();
  }

  close(id) {
    this.tabs = this.tabs.filter(t => t.id !== id);
    if (!this.tabs.length) { this.open('dashboard'); return; }
    if (this.active === id) this.open(this.tabs[this.tabs.length - 1].id);
    else this.drawMenus();
  }

  tab() { return this.tabs.find(t => t.id === this.active); }

  writeHash(tab) {
    const q = Object.entries(tab.params).filter(([, v]) => v !== '' && v != null).map(([k, v]) => encodeURIComponent(k) + '=' + encodeURIComponent(v)).join('&');
    const h = '#/' + tab.id + (q ? '?' + q : '');
    if (location.hash !== h) { this.skipHash = h; history.replaceState(null, '', h); }
  }

  fromHash() {
    const m = location.hash.match(/^#\/([\w.]+)(?:\?(.*))?$/);
    if (!m || !SCREENS[m[1]]) return false;
    if (this.skipHash === location.hash) return true;
    const p = {};
    if (m[2]) for (const kv of m[2].split('&')) { const [k, v] = kv.split('='); p[decodeURIComponent(k)] = decodeURIComponent(v || ''); }
    this.open(m[1], p, { reset: true });
    return true;
  }

  refresh() { if (this.active) this.render(); }

  render() {
    this.drawMenus();
    const sc = SCREENS[this.active];
    const tab = this.tab();
    const extra = (sc.buttons || []).map(b => `<button class="btn ${b.cls || ''}" data-b="${b.id}">${esc(b.label)}</button>`).join('');
    const hasGrid = sc.noGrid ? '' : `<button class="btn" data-std="excel">엑셀 다운로드</button><button class="btn" data-std="print">인쇄</button>`;
    const hasSearch = sc.search === false ? '' : `<button class="btn pri" data-std="search">조회</button><button class="btn" data-std="reset">초기화</button>`;
    $('#content').innerHTML = `
<div class="print-only print-head"><b>${esc(DS.get('company').name)} ${esc(sc.title)} (${esc(sc.sid)})</b><span id="printMeta"></span></div>
<div class="screen-head">
  <div><div class="crumb">${esc(sc.crumb)}</div><div class="screen-title"><h1>${esc(sc.title)}</h1><span class="sid">${esc(sc.sid)}</span></div></div>
  <div class="btns">${hasSearch}${extra}${hasGrid}</div>
</div>
<div id="view" style="display:flex;flex-direction:column;gap:10px"></div>`;
    const view = $('#view');
    this.handle = sc.render(view, tab.params, this) || {};
    $('#content').querySelectorAll('[data-std]').forEach(b => b.onclick = () => this.std(b.dataset.std));
    $('#content').querySelectorAll('[data-b]').forEach(b => b.onclick = () => sc.onButton && sc.onButton(b.dataset.b, this.handle, this));
  }

  // 조회조건 폼 값을 읽어 파라미터로 반영
  readForm() {
    const tab = this.tab();
    $('#view').querySelectorAll('[data-f]').forEach(el => { tab.params[el.dataset.f] = el.value.trim(); });
  }

  std(kind) {
    const sc = SCREENS[this.active];
    if (kind === 'search') { this.readForm(); this.open(this.active); this.toast('조회되었습니다.'); }
    if (kind === 'reset') { this.open(this.active, {}, { reset: true }); }
    if (kind === 'excel') this.exportExcel();
    if (kind === 'print') this.print();
  }

  condText() {
    const sc = SCREENS[this.active];
    const p = this.tab().params;
    const parts = [this.centerName()];
    if (sc.condText) parts.push(sc.condText(p));
    return parts.filter(Boolean).join(' / ');
  }

  exportExcel() {
    const sc = SCREENS[this.active];
    const data = this.handle.exportData ? this.handle.exportData() : null;
    if (!data) { this.toast('내려받을 목록이 없는 화면입니다.', true); return; }
    const d = new Date();
    const stamp = DS.today + ' ' + String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
    const aoa = [[DS.get('company').name + ' ' + sc.title], ['조회조건: ' + this.condText()], ['출력: ' + stamp + ' ' + this.user.name], [], data.columns, ...data.rows];
    const ws = XLSX.utils.aoa_to_sheet(aoa);
    ws['!cols'] = data.columns.map((c, i) => ({ wch: Math.min(40, Math.max(c.length * 2 + 2, ...data.rows.slice(0, 200).map(r => String(r[i] == null ? '' : r[i]).length + 2))) }));
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, sc.title.slice(0, 31));
    const fname = sc.sid + '_' + sc.title.replace(/\s/g, '') + '_' + DS.today.replace(/-/g, '') + '.xlsx';
    XLSX.writeFile(wb, fname);
    this.toast(fname + ' 다운로드 (' + data.rows.length + '행)');
    return fname;
  }

  print() {
    const d = new Date();
    const meta = $('#printMeta');
    if (meta) meta.textContent = '조회조건: ' + this.condText() + ' · 출력 ' + DS.today + ' ' + String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0') + ' · ' + this.user.name;
    // 인쇄 시 그리드 전체 행 출력
    const h = this.handle;
    if (h.grids) h.grids.forEach(g => { g._ps = g.opt.pageSize; g.opt.pageSize = 100000; g.render(); });
    window.print();
    if (h.grids) h.grids.forEach(g => { g.opt.pageSize = g._ps; g.render(); });
  }

  modal(title, body, buttons = [{ label: '닫기' }], wide) {
    const bg = document.createElement('div');
    bg.className = 'modal-bg';
    bg.innerHTML = `<div class="modal ${wide ? 'wide' : ''}" role="dialog" aria-modal="true" aria-label="${esc(title)}"><div class="modal-h"><b>${esc(title)}</b><button aria-label="닫기">×</button></div><div class="modal-b">${body}</div><div class="modal-f">${buttons.map((b, i) => `<button class="btn ${b.cls || ''}" data-i="${i}">${esc(b.label)}</button>`).join('')}</div></div>`;
    document.body.appendChild(bg);
    const close = () => bg.remove();
    bg.querySelector('.modal-h button').onclick = close;
    bg.onclick = e => { if (e.target === bg) close(); };
    bg.querySelectorAll('.modal-f button').forEach(b => b.onclick = () => { const fn = buttons[b.dataset.i].onClick; if (!fn || fn(bg) !== false) close(); });
    return bg;
  }

  toast(msg, warn) {
    const t = document.createElement('div');
    t.className = 'toast' + (warn ? ' warn' : '');
    t.textContent = msg;
    $('#toasts').appendChild(t);
    setTimeout(() => t.remove(), 3500);
  }

  result(res) { this.toast(res.msg, !res.ok); return res; }
}

export const app = new App();
window.__app = app;
app.start().catch(err => {
  document.getElementById('app').innerHTML = '<div style="padding:40px">시스템을 시작하지 못했습니다: ' + esc(err.message) + '</div>';
  console.error(err);
});
