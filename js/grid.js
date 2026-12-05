// 데이터 그리드: 정렬, 페이징, 행 선택, 엑셀·인쇄 데이터 제공
export const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const num = n => (n == null || n === '') ? '' : Number(n).toLocaleString('ko-KR');

const BADGE = {
  ok: ['입고완료', '출고완료', '배송완료', '정상', '사용', 'Y', '완료'],
  warn: ['부족', '지연', '부분입고', '취소', '긴급']
};
export function badge(v) {
  const cls = BADGE.ok.includes(v) ? 'ok' : BADGE.warn.includes(v) ? 'warn' : '';
  return '<span class="badge ' + cls + '">' + esc(v) + '</span>';
}

export class Grid {
  constructor(el, opt) {
    this.el = el;
    this.opt = Object.assign({ pageSize: 20, numbered: true, check: false }, opt);
    this.rows = [];
    this.page = 1;
    this.sortKey = null;
    this.sortDir = 1;
    this.checked = new Set();
  }

  setRows(rows) { this.rows = rows; this.page = 1; this.checked.clear(); this.render(); }

  sorted() {
    if (!this.sortKey) return this.rows;
    const k = this.sortKey, d = this.sortDir;
    return this.rows.slice().sort((a, b) => {
      const x = a[k], y = b[k];
      if (typeof x === 'number' && typeof y === 'number') return (x - y) * d;
      return String(x == null ? '' : x).localeCompare(String(y == null ? '' : y), 'ko') * d;
    });
  }

  // 엑셀·인쇄용: 화면 표시 문자열 기준
  exportData() {
    const cols = this.opt.columns.filter(c => !c.noExport);
    return { columns: cols.map(c => c.label), rows: this.sorted().map(r => cols.map(c => c.exportValue ? c.exportValue(r) : (r[c.key] == null ? '' : r[c.key]))) };
  }

  render() {
    const o = this.opt, cols = o.columns;
    const all = this.sorted();
    const pages = Math.max(1, Math.ceil(all.length / o.pageSize));
    if (this.page > pages) this.page = pages;
    const start = (this.page - 1) * o.pageSize;
    const view = all.slice(start, start + o.pageSize);
    let h = '<div class="grid-wrap"><table class="g"><thead><tr>';
    if (o.check) h += '<th class="no-print"><input type="checkbox" data-all aria-label="전체 선택"></th>';
    if (o.numbered) h += '<th>No</th>';
    for (const c of cols) {
      const ar = this.sortKey === c.key ? '<span class="ar">' + (this.sortDir > 0 ? '▲' : '▼') + '</span>' : '';
      h += '<th class="' + (c.key ? 'sort' : '') + (c.noExport ? ' no-print' : '') + '" data-k="' + (c.key || '') + '"' + (c.width ? ' style="min-width:' + c.width + 'px"' : '') + '>' + esc(c.label) + ar + '</th>';
    }
    h += '</tr></thead><tbody>';
    if (!view.length) h += '<tr><td class="empty" colspan="' + (cols.length + (o.numbered ? 1 : 0) + (o.check ? 1 : 0)) + '">조회된 데이터가 없습니다.</td></tr>';
    view.forEach((r, i) => {
      const id = o.rowId ? o.rowId(r) : String(start + i);
      const sel = o.highlight && o.highlight(r) ? ' sel' : '';
      h += '<tr class="' + (o.onRowClick ? 'click' : '') + sel + '" data-id="' + esc(id) + '">';
      if (o.check) h += '<td class="c no-print"><input type="checkbox" data-row="' + esc(id) + '"' + (this.checked.has(id) ? ' checked' : '') + ' aria-label="행 선택"></td>';
      if (o.numbered) h += '<td class="c">' + (start + i + 1) + '</td>';
      for (const c of cols) {
        const v = c.render ? c.render(r) : esc(r[c.key]);
        h += '<td class="' + (c.cls || '') + (c.noExport ? ' no-print' : '') + '">' + v + '</td>';
      }
      h += '</tr>';
    });
    if (o.sumRow && view.length) h += o.sumRow(all);
    h += '</tbody></table></div>';
    if (pages > 1) {
      h += '<div class="pager">';
      const p0 = Math.max(1, this.page - 4), p1 = Math.min(pages, p0 + 9);
      h += '<button data-p="1" aria-label="처음">«</button><button data-p="' + Math.max(1, this.page - 1) + '" aria-label="이전">‹</button>';
      for (let p = p0; p <= p1; p++) h += '<button data-p="' + p + '" class="' + (p === this.page ? 'on' : '') + '">' + p + '</button>';
      h += '<button data-p="' + Math.min(pages, this.page + 1) + '" aria-label="다음">›</button><button data-p="' + pages + '" aria-label="마지막">»</button>';
      h += '<span class="info">' + this.page + ' / ' + pages + ' 페이지</span></div>';
    }
    this.el.innerHTML = h;
    this.bind(view);
  }

  bind(view) {
    const o = this.opt;
    this.el.querySelectorAll('th.sort').forEach(th => th.onclick = () => {
      const k = th.dataset.k;
      if (this.sortKey === k) this.sortDir = -this.sortDir; else { this.sortKey = k; this.sortDir = 1; }
      this.render();
    });
    this.el.querySelectorAll('.pager button').forEach(b => b.onclick = () => { this.page = Number(b.dataset.p); this.render(); });
    if (o.check) {
      const all = this.el.querySelector('[data-all]');
      all.onchange = () => { view.forEach((r, i) => { const id = o.rowId ? o.rowId(r) : String(i); all.checked ? this.checked.add(id) : this.checked.delete(id); }); this.render(); };
      this.el.querySelectorAll('[data-row]').forEach(cb => {
        cb.onclick = e => e.stopPropagation();
        cb.onchange = () => { cb.checked ? this.checked.add(cb.dataset.row) : this.checked.delete(cb.dataset.row); };
      });
    }
    if (o.onRowClick) {
      this.el.querySelectorAll('tbody tr[data-id]').forEach(tr => tr.onclick = e => {
        if (e.target.closest('button')) return;
        const r = this.rows.find(x => (o.rowId ? o.rowId(x) : '') === tr.dataset.id);
        if (r) o.onRowClick(r);
      });
    }
    if (o.onAction) {
      this.el.querySelectorAll('[data-act]').forEach(b => b.onclick = e => {
        e.stopPropagation();
        const r = this.rows.find(x => o.rowId(x) === b.dataset.id);
        o.onAction(b.dataset.act, r);
      });
    }
  }
}
