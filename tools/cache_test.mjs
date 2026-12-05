// 해석 캐시·쓰기 대기열 단위 검증 (모델 없이 합성 벡터 사용): node cache_test.mjs
import assert from 'node:assert/strict';
import { SpecCache, cacheKey, SCHEMA_VERSION } from '../js/agent/spec-cache.js';
import { MutationQueue } from '../js/agent/mutation-queue.js';

const unit = a => { const v = Float32Array.from(a); const n = Math.hypot(...v); return v.map(x => x / n); };
let pass = 0;
const t = (name, fn) => { fn(); pass++; console.log('O ' + name); };

t('기간 표현을 키에서 가린다', () => {
  assert.equal(cacheKey('최근 3개월 동안 입고가 가장 많았던 날은?', '최근 3개월'), '기간 동안 입고가 가장 많았던 날은?');
  assert.equal(cacheKey('  부품  지난주 출고 ', null), '부품 지난주 출고');
});

t('임계값에 따라 hit / grey / miss', () => {
  const c = new SpecCache({ tauHit: 0.95, tauLow: 0.8 });
  c.put('k1', unit([1, 0, 0]), { dataset: 'inbound', group_by: 'date', metric: 'count' });
  assert.equal(c.lookup(unit([1, 0.05, 0])).decision, 'hit');
  assert.equal(c.lookup(unit([1, 0.5, 0])).decision, 'grey');
  assert.equal(c.lookup(unit([0, 1, 0])).decision, 'miss');
  assert.equal(c.stats.hits, 1); assert.equal(c.stats.greys, 1); assert.equal(c.stats.misses, 1);
});

t('필요한 항목을 다 가진 항목만 후보가 된다', () => {
  const c = new SpecCache({ tauHit: 0.9 });
  c.put('k1', unit([1, 0]), { dataset: 'outbound' });
  assert.equal(c.lookup(unit([1, 0]), ['dataset', 'metric']).decision, 'miss');
  const r = c.lookup(unit([1, 0]), ['dataset']);
  assert.equal(r.decision, 'hit'); assert.deepEqual(r.fields, { dataset: 'outbound' });
});

t('재검증: 불일치면 캐시를 고치고 기록한다', () => {
  const c = new SpecCache();
  const e = c.put('k', unit([1, 0]), { dataset: 'inbound', group_by: 'item', metric: 'count' });
  assert.deepEqual(c.revalidate(e, { dataset: 'inbound', group_by: 'item', metric: 'count' }), { agree: true, diff: [] });
  const r = c.revalidate(e, { dataset: 'inbound', group_by: 'item', metric: 'sum_qty' });
  assert.equal(r.agree, false); assert.deepEqual(r.diff, ['metric']);
  assert.equal(e.fields.metric, 'sum_qty'); assert.equal(c.stats.mismatches, 1);
});

t('같은 키는 덮어쓴다', () => {
  const c = new SpecCache();
  c.put('k', unit([1, 0]), { metric: 'count' }, 'prefill');
  c.put('k', unit([1, 0]), { metric: 'sum_qty' }, 'cloud');
  assert.equal(c.entries.length, 1); assert.equal(c.entries[0].fields.metric, 'sum_qty'); assert.equal(c.entries[0].source, 'cloud');
});

t('기준정보 변경: 새 이름이 키에 남은 항목을 무효화', () => {
  const c = new SpecCache();
  c.put('신형와이퍼 기간 출고 수량', unit([1, 0]), { dataset: 'outbound' });
  c.put('부품 기간 출고 수량', unit([0, 1]), { dataset: 'outbound' });
  assert.equal(c.invalidateNames(['신형와이퍼']), 1);
  assert.deepEqual(c.entries.map(e => e.key), ['부품 기간 출고 수량']);
});

t('스키마 버전이 다른 항목은 무효화', () => {
  const c = new SpecCache();
  c.put('a', unit([1, 0]), { dataset: 'inbound' });
  c.entries[0].schema = SCHEMA_VERSION - 1;
  assert.equal(c.invalidate(), 1);
});

t('용량을 넘으면 오래 안 쓴 항목부터 정리', () => {
  const c = new SpecCache({ maxEntries: 2 });
  c.put('a', unit([1, 0, 0]), { dataset: 'inbound' }, 'cloud', 1);
  c.put('b', unit([0, 1, 0]), { dataset: 'inbound' }, 'cloud', 2);
  c.put('c', unit([0, 0, 1]), { dataset: 'inbound' }, 'cloud', 3);
  assert.deepEqual(c.entries.map(e => e.key).sort(), ['b', 'c']); assert.equal(c.stats.evicted, 1);
});

t('직렬화 후 복원', () => {
  const c = new SpecCache();
  c.put('a', unit([0.6, 0.8]), { dataset: 'shipments', group_by: 'carrier', metric: 'count' });
  const d = new SpecCache(); assert.equal(d.load(JSON.parse(JSON.stringify(c.toJSON()))), 1);
  assert.equal(d.lookup(unit([0.6, 0.8])).decision, 'hit');
});

t('오래 검증 안 된 항목은 stale 표시', () => {
  const c = new SpecCache({ staleMs: 1000 });
  c.put('a', unit([1, 0]), { dataset: 'inbound' }, 'cloud', 0);
  assert.equal(c.lookup(unit([1, 0]), ['dataset'], 500).stale, false);
  assert.equal(c.lookup(unit([1, 0]), ['dataset'], 5000).stale, true);
});

const q = new MutationQueue();
q.enqueue({ intent: 'outbound.create', slots: { qty: 30 }, text: '한빛정비에 와이퍼 30개 출고 지시' }, 1);
q.enqueue({ intent: 'inbound.cancel', slots: {}, text: '입고 취소' }, 2);
const ran = [];
const r = await q.flush(async it => it.intent !== 'inbound.cancel', async it => { ran.push(it.id); });
t('대기열: 확인한 명령만 실행', () => {
  assert.deepEqual(r, { done: 1, dropped: 1, failed: 0 }); assert.deepEqual(ran, [1]); assert.equal(q.pending().length, 0);
});

console.log(`통과 ${pass}개`);
