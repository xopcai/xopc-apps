import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { runInNewContext } from 'node:vm';

const read = file => readFileSync(new URL('../src/' + file, import.meta.url), 'utf8');
const { recordInsight, nextAnniversary } = runInNewContext(
  read('bridge.js') + '\n' + read('record-insights.js') + '\n({ recordInsight, nextAnniversary })',
);

test('countdown uses calendar days across a daylight saving transition', () => {
  assert.equal(recordInsight('countdown', { date: '2026-03-09' }, '2026-03-07').text, '还有 2 天');
  assert.equal(recordInsight('countdown', { date: '2026-03-07' }, '2026-03-09').text, '已过去 2 天');
});

test('an annual date clamps to the final day of February in a non-leap year', () => {
  assert.equal(nextAnniversary('2024-02-29', '2026-02-27'), '2026-02-28');
  assert.equal(nextAnniversary('2024-02-29', '2027-03-01'), '2028-02-29');
});

test('a split distributes leftover cents and keeps equal splits simple', () => {
  assert.equal(recordInsight('split', { amount: 100, people: 3 }).text, '1 人各付 ¥33.34，2 人各付 ¥33.33');
  assert.equal(recordInsight('split', { amount: 0.02, people: 2 }).text, '每人 ¥0.01');
});

test('unit price comparisons use unrounded rates and reject zero quantity', () => {
  const common = { priceA: 12, sizeA: 2, priceB: 20, sizeB: 4, unit: '升' };
  assert.equal(recordInsight('unit-price', common).text, '方案 B 单价更低');
  assert.equal(recordInsight('unit-price', { ...common, priceB: 24 }).text, '两个方案单价相同');
  assert.equal(recordInsight('unit-price', { ...common, sizeB: 0 }), undefined);
});

test('savings progress clips at 100 and billable time rounds to cents', () => {
  const goal = recordInsight('savings', { target: 1000, saved: 1200 });
  assert.equal(goal.progress, 100);
  assert.equal(goal.detail, '剩余 ¥0.00');
  assert.equal(recordInsight('timesheet', { minutes: 20, rate: 100 }).text, '预估金额 ¥33.33');
});
