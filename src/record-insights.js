function calendarDays(from, to) {
  return Math.round((Date.parse(to) - Date.parse(from)) / 86400000);
}

function nextAnniversary(date, today) {
  const [, month, day] = date.split('-').map(Number);
  const year = Number(today.slice(0, 4));
  function occurrence(year) {
    const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
    return [year, String(month).padStart(2, '0'), String(Math.min(day, lastDay)).padStart(2, '0')].join('-');
  }
  const current = occurrence(year);
  return current < today ? occurrence(year + 1) : current;
}

const unitPriceFormat = new Intl.NumberFormat('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 4 });
const percentFormat = new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 1 });

function recordInsight(kind, data, today) {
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
      return { text: days > 0 ? '下次 ' + occurrence + '，还有 ' + days + ' 天' : '今天是纪念日' };
    }
    case 'unit-price': {
      if (!(data.sizeA > 0 && data.sizeB > 0) || !Number.isFinite(data.priceA) || !Number.isFinite(data.priceB)) return;
      // Choose using the unrounded unit prices.
      const first = data.priceA / data.sizeA;
      const second = data.priceB / data.sizeB;
      const order = Math.abs(first - second) < 1e-10 ? '两个方案单价相同' : '方案 ' + (first < second ? 'A' : 'B') + ' 单价更低';
      return {
        text: order,
        detail: 'A ¥' + unitPriceFormat.format(first) + ' · B ¥' + unitPriceFormat.format(second) + ' / ' + data.unit,
      };
    }
    case 'timesheet': {
      if (!Number.isFinite(data.rate) || !Number.isFinite(data.minutes)) return;
      return { text: '预估金额 ' + money(Math.round(cents(data.rate) * data.minutes / 60)) };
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
      const progress = Math.min(100, saved / target * 100);
      return {
        text: saved >= target ? '已达成储蓄目标' : '已存 ' + percentFormat.format(progress) + '%',
        detail: '剩余 ' + money(Math.max(0, target - saved)),
        progress,
      };
    }
  }
}
