import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { runInNewContext } from 'node:vm';

const read = file => readFileSync(new URL('../src/' + file, import.meta.url), 'utf8');
const { recordInsight, nextAnniversary, nextSrsSchedule, computeSleepHours } = runInNewContext(
  read('bridge.js') + '\n' + read('record-insights.js') + '\n({ recordInsight, nextAnniversary, nextSrsSchedule, computeSleepHours })',
);

test('countdown uses calendar days across a daylight saving transition', () => {
  assert.equal(recordInsight('countdown', { date: '2026-03-09' }, '2026-03-07').text, '还有 2 天');
  assert.equal(recordInsight('countdown', { date: '2026-03-07' }, '2026-03-09').text, '已过去 2 天');
});

test('an annual date clamps to the final day of February in a non-leap year and counts years', () => {
  assert.equal(nextAnniversary('2024-02-29', '2026-02-27'), '2026-02-28');
  assert.equal(nextAnniversary('2024-02-29', '2027-03-01'), '2028-02-29');
  const bday = recordInsight('annual', { date: '1996-06-15', kind: '生日' }, '2026-06-01');
  assert.equal(bday.detail, '满 30 岁');
});

test('a split distributes leftover cents and keeps equal splits simple', () => {
  assert.equal(recordInsight('split', { amount: 100, people: 3 }).text, '1 人各付 ¥33.34，2 人各付 ¥33.33');
  assert.equal(recordInsight('split', { amount: 0.02, people: 2 }).text, '每人 ¥0.01');
});

test('unit price comparisons support cross-unit conversion and reject zero quantity', () => {
  const common = { priceA: 12, sizeA: 2, priceB: 20, sizeB: 4, unit: '升' };
  assert.equal(recordInsight('unit-price', common).text, '方案 B 单价更低');
  assert.equal(recordInsight('unit-price', { ...common, priceB: 24 }).text, '两个方案单价相同');
  assert.equal(recordInsight('unit-price', { ...common, sizeB: 0 }), undefined);
  const cross = recordInsight('unit-price', { priceA: 15, sizeA: 500, unitA: '克', priceB: 26, sizeB: 1, unitB: '千克' });
  assert.equal(cross.text, '方案 B 单价更低');
  assert.match(cross.detail, /省/);
});

test('savings progress clips at 100, estimates monthly pace, and billable time rounds to cents', () => {
  const goal = recordInsight('savings', { target: 1000, saved: 1200 }, '2026-01-01');
  assert.equal(goal.progress, 100);
  assert.equal(goal.detail, '剩余 ¥0.00');
  const paced = recordInsight('savings', { target: 1200, saved: 0, date: '2026-07-01' }, '2026-01-01');
  assert.match(paced.detail, /月/);
  assert.equal(recordInsight('timesheet', { minutes: 20, rate: 100 }).text, '预估金额 ¥33.33');
});

test('invoice insight computes remaining balance and vehicle fuel computes L/100km', () => {
  const inv = recordInsight('invoice', { amount: 2000, paidAmount: 500 });
  assert.equal(inv.text, '待收余额 ¥1,500.00');
  assert.equal(inv.progress, 25);
  const fuel = recordInsight(
    'vehicle-fuel',
    { vehicle: '家用车', kind: '加油', odometer: 10500, litres: 40, amount: 320 },
    '2026-05-10',
    [{ data: { vehicle: '家用车', kind: '加油', odometer: 10000, litres: 38, amount: 300 } }],
  );
  assert.equal(fuel.text, '百公里油耗 8 L');
  assert.match(fuel.detail, /行驶 500 公里/);
});

test('SRS scheduling and overnight sleep duration work cleanly', () => {
  const good = nextSrsSchedule(0, 'good', '2026-05-01');
  assert.equal(good.srsStep, 1);
  assert.equal(good.nextReview, '2026-05-04');
  const forgot = nextSrsSchedule(3, 'forgot', '2026-05-01');
  assert.equal(forgot.srsStep, 0);
  assert.equal(forgot.nextReview, '2026-05-02');
  assert.equal(computeSleepHours('23:30', '07:00'), 7.5);
  assert.equal(computeSleepHours('01:00', '08:30'), 7.5);
});
