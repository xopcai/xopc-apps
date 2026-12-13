function calendarDays(from, to) {
  return Math.round((Date.parse(to) - Date.parse(from)) / 86400000);
}

function nextAnniversary(date, today) {
  const [, month, day] = date.split('-').map(Number);
  const year = Number(today.slice(0, 4));
  function occurrence(y) {
    const lastDay = new Date(Date.UTC(y, month, 0)).getUTCDate();
    return [y, String(month).padStart(2, '0'), String(Math.min(day, lastDay)).padStart(2, '0')].join('-');
  }
  const current = occurrence(year);
  return current < today ? occurrence(year + 1) : current;
}

const UNIT_FAMILY = {
  '克': { family: 'mass', factor: 1, baseLabel: '500克', baseScale: 500 },
  '千克': { family: 'mass', factor: 1000, baseLabel: '千克', baseScale: 1000 },
  '毫升': { family: 'volume', factor: 1, baseLabel: '500毫升', baseScale: 500 },
  '升': { family: 'volume', factor: 1000, baseLabel: '升', baseScale: 1000 },
  '件': { family: 'count', factor: 1, baseLabel: '件', baseScale: 1 },
  '抽': { family: 'sheet', factor: 1, baseLabel: '100抽', baseScale: 100 },
};

const SRS_STEPS_DAYS = [1, 3, 7, 14, 30, 60];

function nextSrsSchedule(currentStep, rating, today) {
  const step = Number.isInteger(currentStep) && currentStep >= 0 ? currentStep : 0;
  let nextStep = step;
  if (rating === 'forgot') nextStep = 0;
  else if (rating === 'hard') nextStep = Math.max(0, step);
  else nextStep = Math.min(SRS_STEPS_DAYS.length - 1, step + 1);
  const days = rating === 'forgot' ? 1 : SRS_STEPS_DAYS[nextStep];
  const base = new Date(today + 'T00:00:00Z');
  base.setUTCDate(base.getUTCDate() + days);
  return {
    srsStep: nextStep,
    nextReview: base.toISOString().slice(0, 10),
    intervalDays: days,
  };
}

function computeSleepHours(bedtime, wakeTime) {
  if (!/^\d{2}:\d{2}$/.test(bedtime ?? '') || !/^\d{2}:\d{2}$/.test(wakeTime ?? '')) return null;
  const [bh, bm] = bedtime.split(':').map(Number);
  const [wh, wm] = wakeTime.split(':').map(Number);
  let mins = (wh * 60 + wm) - (bh * 60 + bm);
  if (mins <= 0) mins += 24 * 60;
  return Math.round((mins / 60) * 10) / 10;
}

const unitPriceFormat = new Intl.NumberFormat('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 4 });
const percentFormat = new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 1 });

function recordInsight(kind, data, today, allRecords = []) {
  switch (kind) {
    case 'countdown': {
      if (!data.date) return;
      const days = calendarDays(today, data.date);
      if (!Number.isFinite(days)) return;
      return { text: days > 0 ? '还有 ' + days + ' 天' : days < 0 ? '已过去 ' + -days + ' 天' : '就在今天' };
    }
    case 'annual': {
      if (!data.date) return;
      const occurrence = nextAnniversary(data.date, today);
      const days = calendarDays(today, occurrence);
      if (!Number.isFinite(days)) return;
      const startYear = Number(data.date.slice(0, 4));
      const nextYear = Number(occurrence.slice(0, 4));
      const years = Number.isFinite(startYear) && nextYear > startYear ? nextYear - startYear : 0;
      const yearLabel = years > 0 ? (data.kind === '生日' ? '满 ' + years + ' 岁' : '第 ' + years + ' 周年') : undefined;
      return {
        text: days > 0 ? '下次 ' + occurrence + '，还有 ' + days + ' 天' : '今天是纪念日',
        ...(yearLabel ? { detail: yearLabel } : {}),
      };
    }
    case 'unit-price': {
      if (!(data.sizeA > 0 && data.sizeB > 0) || !Number.isFinite(data.priceA) || !Number.isFinite(data.priceB)) return;
      const unitA = data.unitA || data.unit || '件';
      const unitB = data.unitB || data.unit || unitA;
      const famA = UNIT_FAMILY[unitA];
      const famB = UNIT_FAMILY[unitB];
      let first;
      let second;
      let displayUnit = unitA;
      if (famA && famB && famA.family === famB.family) {
        const useBase = unitA !== unitB ? famA.baseScale : famA.factor;
        displayUnit = unitA !== unitB ? famA.baseLabel : unitA;
        first = data.priceA / ((data.sizeA * famA.factor) / useBase);
        second = data.priceB / ((data.sizeB * famB.factor) / useBase);
      } else {
        if (unitA !== unitB) return { text: '两个方案计量单位不可换算', detail: unitA + ' 与 ' + unitB + ' 属于不同计量维度' };
        first = data.priceA / data.sizeA;
        second = data.priceB / data.sizeB;
      }
      const same = Math.abs(first - second) < 1e-10;
      const cheaper = first < second ? 'A' : 'B';
      const savePct = same ? 0 : Math.abs(first - second) / Math.max(first, second) * 100;
      const order = same ? '两个方案单价相同' : '方案 ' + cheaper + ' 单价更低';
      return {
        text: order,
        detail: 'A ¥' + unitPriceFormat.format(first) + ' · B ¥' + unitPriceFormat.format(second) + ' / ' + displayUnit
          + (same ? '' : '（省 ' + percentFormat.format(savePct) + '%）'),
      };
    }
    case 'timesheet': {
      if (!Number.isFinite(data.rate) || !Number.isFinite(data.minutes)) return;
      const est = money(Math.round(cents(data.rate) * data.minutes / 60));
      return {
        text: '预估金额 ' + est,
        ...(data.billed === '已结算' ? { detail: '已计入结算' } : {}),
      };
    }
    case 'split': {
      if (!Number.isInteger(data.people) || data.people < 2 || !Number.isFinite(data.amount)) return;
      const total = cents(data.amount);
      const share = Math.floor(total / data.people);
      const extras = total % data.people;
      return {
        text: extras
          ? extras + ' 人各付 ' + money(share + 1) + '，' + (data.people - extras) + ' 人各付 ' + money(share)
          : '每人 ' + money(share),
      };
    }
    case 'savings': {
      if (!(data.target > 0) || !Number.isFinite(data.saved)) return;
      const saved = cents(data.saved);
      const target = cents(data.target);
      const remaining = Math.max(0, target - saved);
      const progress = Math.min(100, saved / target * 100);
      let detail = '剩余 ' + money(remaining);
      if (remaining > 0 && data.date && today) {
        const days = calendarDays(today, data.date);
        if (Number.isFinite(days) && days > 0) {
          const months = Math.max(1, Math.ceil(days / 30));
          detail += ' · 约需 ' + money(Math.ceil(remaining / months)) + ' / 月';
        }
      }
      return {
        text: saved >= target ? '已达成储蓄目标' : '已存 ' + percentFormat.format(progress) + '%',
        detail,
        progress,
      };
    }
    case 'invoice': {
      if (!Number.isFinite(data.amount)) return;
      const total = cents(data.amount);
      const paid = Math.min(total, cents(data.paidAmount || 0));
      const remaining = Math.max(0, total - paid);
      const progress = total > 0 ? Math.min(100, paid / total * 100) : 0;
      return {
        text: remaining === 0 ? '已全额收齐' : '待收余额 ' + money(remaining),
        detail: '已收 ' + money(paid) + ' / 总额 ' + money(total),
        progress,
      };
    }
    case 'vehicle-fuel': {
      if (!(data.litres > 0) || !(data.odometer > 0)) return;
      const vehicleKey = data.vehicle || '';
      const earlier = (allRecords ?? [])
        .map((r) => r.data ?? r)
        .filter((item) => (item.vehicle || '') === vehicleKey && item.kind === '加油' && item.odometer > 0 && item.odometer < data.odometer)
        .sort((a, b) => b.odometer - a.odometer)[0];
      if (!earlier) return;
      const km = data.odometer - earlier.odometer;
      if (!(km > 0)) return;
      const lPer100 = (data.litres / km) * 100;
      const costPerKm = Number.isFinite(data.amount) ? data.amount / km : null;
      return {
        text: '百公里油耗 ' + percentFormat.format(lPer100) + ' L',
        detail: '行驶 ' + km + ' 公里' + (costPerKm !== null ? ' · ¥' + unitPriceFormat.format(costPerKm) + ' / 公里' : ''),
      };
    }
    case 'training-volume': {
      if (!(data.sets > 0 && data.reps > 0 && data.weightKg > 0)) return;
      const volume = Math.round(data.sets * data.reps * data.weightKg);
      return {
        text: '本次容量 ' + volume + ' kg',
        detail: data.sets + ' 组 × ' + data.reps + ' 次 × ' + data.weightKg + ' kg',
      };
    }
  }
}
