import { today } from '../utils/time.js';

// The last 6 months (Dhaka time), oldest first: [{ key: '2026-01', label: 'Jan' }, ...]
export function lastMonths(count = 6, now = today()) {
  const [year, month] = now.split('-').map(Number);
  return Array.from({ length: count }, (_, i) => {
    const date = new Date(Date.UTC(year, month - count + i, 1));
    return {
      key: date.toISOString().slice(0, 7),
      label: date.toLocaleString('en-US', { month: 'short', timeZone: 'UTC' }),
    };
  });
}

// Groups documents by month of dateField and returns [{ label, value }].
// Months with nothing are included as 0 so the chart has no holes.
export async function monthlyChart(Model, match, dateField, value = 1) {
  const months = lastMonths();
  const rows = await Model.aggregate([
    { $match: { ...match, [dateField]: { $gte: new Date(`${months[0].key}-01T00:00:00+06:00`) } } },
    {
      $group: {
        _id: { $dateToString: { format: '%Y-%m', date: `$${dateField}`, timezone: '+06:00' } },
        value: { $sum: value },
      },
    },
  ]);
  const byMonth = new Map(rows.map((row) => [row._id, row.value]));
  return months.map(({ key, label }) => ({ label, value: byMonth.get(key) ?? 0 }));
}
