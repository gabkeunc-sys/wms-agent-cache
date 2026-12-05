// 질의 명세 해석 캐시 (Stale-While-Revalidate)
// 문장(개체·기간을 가린 형태)의 임베딩 → LLM이 채운 질의 명세 항목(dataset·group_by·metric)을 저장한다.
// 답변이나 집계 결과는 저장하지 않는다. 결과는 매번 로컬 데이터에 query_data로 다시 계산하므로
// 입출고 데이터가 바뀌어도 낡지 않는다. 기준정보·스키마가 바뀌면 관련 항목을 무효화한다.
// 브라우저(IndexedDB 저장)와 Node(측정 도구, 메모리 저장)가 같은 코드를 쓴다.

export const FIELDS = ['dataset', 'group_by', 'metric'];
export const SCHEMA_VERSION = 1;   // DATASETS·GROUPS·METRICS 정의가 바뀌면 올린다

export function dot(a, b) { let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * b[i]; return s; }

// 캐시 키 문장: 개체는 이미 일반 낱말로 바뀐 문장(info.masked)을 받고, 기간 표현을 추가로 가린다.
// 기간·개체는 규칙이 매번 다시 확정하므로 키에서 빼야 처음 보는 조합에도 적중한다.
export function cacheKey(masked, periodLabel) {
  let k = String(masked || '');
  if (periodLabel) k = k.split(periodLabel).join('기간');
  return k.replace(/\s+/g, ' ').trim();
}

// 판정: hit = 캐시 명세를 바로 실행, grey = 확신 부족(온라인이면 LLM 대기, 오프라인이면 보류), miss = 없음
export const DEFAULTS = { tauHit: 0.93, tauLow: 0.86, maxEntries: 5000, staleMs: 7 * 864e5 };

export class SpecCache {
  constructor(opts = {}) {
    this.opt = Object.assign({}, DEFAULTS, opts);
    this.entries = [];
    this.stats = { lookups: 0, hits: 0, greys: 0, misses: 0, revalidations: 0, mismatches: 0, invalidated: 0, evicted: 0 };
    this.seq = 0;
  }

  // need: 이번 질의에서 규칙이 정하지 못한 항목. 그 항목을 모두 가진 항목만 후보가 된다.
  lookup(vec, need = FIELDS, now = Date.now()) {
    this.stats.lookups++;
    let best = null, score = -1, second = -1;
    for (const e of this.entries) {
      if (e.schema !== this.opt.schemaVersion && e.schema !== SCHEMA_VERSION) continue;
      if (!need.every(k => e.fields[k] !== undefined)) continue;
      const s = dot(vec, e.vec);
      if (s > score) { second = score; score = s; best = e; } else if (s > second) second = s;
    }
    let decision = 'miss';
    if (best && score >= this.opt.tauHit) decision = 'hit';
    else if (best && score >= this.opt.tauLow) decision = 'grey';
    this.stats[decision === 'hit' ? 'hits' : decision === 'grey' ? 'greys' : 'misses']++;
    if (best && decision === 'hit') { best.hits++; best.lastUsed = now; }
    const stale = !!best && now - (best.verifiedAt || best.createdAt) > this.opt.staleMs;
    return { decision, entry: best, score, margin: score - second, stale, fields: best ? pick(best.fields, need) : null };
  }

  // 같은 키가 있으면 덮어쓴다. source: cloud | prefill | local | user
  put(key, vec, fields, source = 'cloud', now = Date.now()) {
    const clean = pick(fields, FIELDS);
    let e = this.entries.find(x => x.key === key);
    if (e) { Object.assign(e.fields, clean); e.source = source; e.verifiedAt = now; e.vec = vec; return e; }
    e = { id: ++this.seq, key, vec, fields: clean, source, schema: SCHEMA_VERSION, createdAt: now, verifiedAt: now, lastUsed: now, hits: 0, mismatches: 0 };
    this.entries.push(e);
    if (this.entries.length > this.opt.maxEntries) this.gc();
    return e;
  }

  // 뒤에서 받은 LLM 해석과 캐시 해석을 비교한다. 다르면 캐시를 고치고 불일치로 기록한다.
  revalidate(entry, fresh, need = FIELDS, now = Date.now()) {
    this.stats.revalidations++;
    const diff = need.filter(k => fresh[k] !== undefined && fresh[k] !== entry.fields[k]);
    if (diff.length) {
      this.stats.mismatches++;
      entry.mismatches++;
      for (const k of diff) entry.fields[k] = fresh[k];
    }
    entry.verifiedAt = now;
    return { agree: !diff.length, diff };
  }

  // 무효화: 스키마 버전이 다르거나 조건(pred)에 맞는 항목을 지운다. 지운 개수를 돌려준다.
  invalidate(pred) {
    const before = this.entries.length;
    this.entries = this.entries.filter(e => e.schema === SCHEMA_VERSION && !(pred && pred(e)));
    const n = before - this.entries.length;
    this.stats.invalidated += n;
    return n;
  }

  // 기준정보 변경: 새로 생긴 이름이 키 문장에 그대로 들어 있던 항목은 그 이름을 일반 낱말로 가리지 못한 채
  // 저장된 것이므로 무효화한다 (예: 새 품목명이 예전엔 모르는 낱말이었음).
  invalidateNames(names) {
    const ns = (names || []).filter(Boolean);
    if (!ns.length) return 0;
    return this.invalidate(e => ns.some(n => e.key.includes(n)));
  }

  // 오래 안 쓴 항목부터 지운다
  gc() {
    const over = this.entries.length - this.opt.maxEntries;
    if (over <= 0) return 0;
    this.entries.sort((a, b) => a.lastUsed - b.lastUsed);
    this.entries.splice(0, over);
    this.stats.evicted += over;
    return over;
  }

  toJSON() { return { v: SCHEMA_VERSION, seq: this.seq, entries: this.entries.map(e => Object.assign({}, e, { vec: Array.from(e.vec) })) }; }
  load(json) {
    if (!json || json.v !== SCHEMA_VERSION) return 0;
    this.seq = json.seq || 0;
    this.entries = (json.entries || []).map(e => Object.assign({}, e, { vec: Float32Array.from(e.vec) }));
    return this.entries.length;
  }
}

function pick(o, keys) { const r = {}; for (const k of keys) if (o && o[k] !== undefined && o[k] !== '') r[k] = o[k]; return r; }

// 브라우저 저장소 (IndexedDB). Node에서는 쓰지 않는다.
export const idbStore = {
  open() {
    return new Promise((res, rej) => {
      const r = indexedDB.open('gapcoding-wms-speccache', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('kv');
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    });
  },
  async get(key) {
    const db = await this.open();
    return new Promise((res, rej) => { const q = db.transaction('kv').objectStore('kv').get(key); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); });
  },
  async set(key, val) {
    const db = await this.open();
    return new Promise((res, rej) => { const t = db.transaction('kv', 'readwrite'); t.objectStore('kv').put(val, key); t.oncomplete = () => res(); t.onerror = () => rej(t.error); });
  }
};
