import { DS } from '../data.js';
import { Grid, badge, esc } from '../grid.js';
import { form, inp, userName, panel, setCount } from '../ui.js';

export function noticeModal(app, id) {
  const n = DS.get('notices').find(x => x.id === Number(id));
  if (!n) return;
  app.modal('공지사항', `<table class="form"><tbody><tr><th>제목</th><td>${esc(n.title)}</td></tr><tr><th>작성자</th><td>${esc(userName(n.writer))}</td></tr><tr><th>작성일</th><td>${esc(n.date)}</td></tr></tbody></table><p style="margin:0">${esc(n.body)}</p>`);
}

export const sysNotice = {
  id: 'sys.notice', group: 'sy', title: '공지사항', crumb: '시스템 > 공지사항', sid: 'WMS-SY-0101',
  defaults: () => ({ kw: '' }),
  render(view, p, app) {
    view.innerHTML = form([['제목 검색', inp('kw', p.kw, '제목 일부'), 'f_kw']]) + panel('공지 목록', '<div id="g1"></div>');
    const rows = DS.get('notices').filter(n => !p.kw || n.title.includes(p.kw)).map(n => Object.assign({}, n, { writerName: userName(n.writer), imp: n.important ? '중요' : '' }));
    const g = new Grid(view.querySelector('#g1'), {
      rowId: r => String(r.id), onRowClick: r => noticeModal(app, r.id),
      columns: [
        { key: 'imp', label: '구분', cls: 'c', render: r => r.important ? badge('긴급') : '' },
        { key: 'title', label: '제목' },
        { key: 'writerName', label: '작성자', cls: 'c' },
        { key: 'date', label: '작성일', cls: 'c' }
      ]
    });
    g.setRows(rows);
    setCount(view, rows.length);
    return { grids: [g], exportData: () => g.exportData() };
  }
};

export const sysUser = {
  id: 'sys.user', group: 'sy', title: '사용자 관리', crumb: '시스템 > 사용자 관리', sid: 'WMS-SY-0201',
  defaults: () => ({}), search: false,
  render(view, p, app) {
    view.innerHTML = panel('사용자 목록', '<div id="g1"></div>');
    const rows = DS.get('users').map(u => Object.assign({}, u, { centerName: DS.center[u.center].name }));
    const g = new Grid(view.querySelector('#g1'), {
      rowId: r => r.id,
      columns: [
        { key: 'id', label: '사용자 ID', cls: 'mono' },
        { key: 'name', label: '성명', cls: 'c' },
        { key: 'title', label: '직급', cls: 'c' },
        { key: 'dept', label: '부서' },
        { key: 'centerName', label: '소속 센터' },
        { key: 'role', label: '권한', cls: 'c' },
        { key: 'phone', label: '연락처', cls: 'c' }
      ]
    });
    g.setRows(rows);
    setCount(view, rows.length);
    return { grids: [g], exportData: () => g.exportData() };
  }
};

export const sysHelp = {
  id: 'sys.help', group: 'sy', title: '자연어 명령 안내', crumb: '시스템 > 자연어 명령 안내', sid: 'WMS-SY-0301',
  defaults: () => ({}), search: false, noGrid: true,
  buttons: [{ id: 'reset', label: '데모 데이터 초기화' }],
  render(view, p, app) {
    const cat = app.nl && app.nl.catalog ? app.nl.catalog.intents : [];
    view.innerHTML = `<div class="panel"><div class="panel-head"><b>사용 방법</b></div><p style="margin:0 2px 6px;line-height:1.7">화면 상단 명령창에 업무를 문장으로 입력한다. 시스템은 문장에서 품목·거래처·수량·날짜·번호를 먼저 찾아내고, 나머지 문장의 의미를 임베딩 모델로 계산해 가장 가까운 업무를 고른다. 조회 업무는 해당 화면이 조회조건이 채워진 상태로 바로 열린다. 등록·확정·이동·취소처럼 데이터를 바꾸는 업무는 해석 결과를 보여 준 뒤 확인을 받아 실행한다. 임베딩 모델은 브라우저 안에서 실행되며 입력 문장은 외부로 전송되지 않는다.</p></div>
<div class="panel"><div class="panel-head"><b>업무별 명령 예시</b><span class="cnt">${cat.length}개 업무</span></div><div class="grid-wrap"><table class="g help-table"><thead><tr><th>업무</th><th>처리</th><th>명령 예시 (누르면 실행)</th></tr></thead><tbody>${cat.map(it =>
      `<tr><td>${esc(it.label)}</td><td class="c">${it.confirm ? badge('확인 후 실행') : '<span class="badge">바로 실행</span>'}</td><td style="white-space:normal">${it.demo.map(d => `<button class="chip" data-cmd="${esc(d)}">${esc(d)}</button>`).join(' ')}</td></tr>`).join('')}</tbody></table></div></div>`;
    view.querySelectorAll('[data-cmd]').forEach(b => b.onclick = () => app.nl.run(b.dataset.cmd));
    return {};
  },
  onButton(id, h, app) {
    app.modal('데모 데이터 초기화', '<p>오늘 처리한 입고확정·출고지시·이동 등 모든 변경 내용을 지우고 처음 데이터로 되돌린다.</p>',
      [{ label: '취소' }, { label: '초기화', cls: 'pri', onClick: () => { DS.reset(); location.reload(); } }]);
  }
};
