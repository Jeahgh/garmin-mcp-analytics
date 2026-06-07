const DAY_MS = 24 * 60 * 60 * 1000;

export function formatDate(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function parseDate(value: string): Date {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new Error(`Invalid date "${value}". Expected YYYY-MM-DD.`);
  }
  const [year, month, day] = value.split('-').map(Number);
  return new Date(year!, month! - 1, day!);
}

export function addDays(date: Date, days: number): Date {
  const next = new Date(date);
  next.setDate(next.getDate() + days);
  return next;
}

export function dateRange(startDate: string, endDate: string): string[] {
  const start = parseDate(startDate);
  const end = parseDate(endDate);
  if (start > end) throw new Error(`startDate ${startDate} must not be after endDate ${endDate}`);

  const dates: string[] = [];
  for (let current = start; current <= end; current = addDays(current, 1)) {
    dates.push(formatDate(current));
  }
  return dates;
}

export function today(): string {
  return formatDate(new Date());
}

export function yesterday(): string {
  return formatDate(addDays(new Date(), -1));
}

export function resolveWeekRange(mode: string, startDate?: string, endDate?: string): {
  startDate: string;
  endDate: string;
  label: string;
} {
  if (startDate || endDate) {
    if (!startDate || !endDate) {
      throw new Error('Use both --start and --end when providing a custom range.');
    }
    dateRange(startDate, endDate);
    return { startDate, endDate, label: `${startDate}_${endDate}` };
  }

  if (mode === 'current') {
    const now = new Date();
    const start = startOfIsoWeek(now);
    return { startDate: formatDate(start), endDate: today(), label: `${formatDate(start)}_${today()}` };
  }

  if (mode === 'previous') {
    const start = addDays(startOfIsoWeek(new Date()), -7);
    const end = addDays(start, 6);
    return { startDate: formatDate(start), endDate: formatDate(end), label: `${formatDate(start)}_${formatDate(end)}` };
  }

  const end = parseDate(yesterday());
  const start = addDays(end, -6);
  return { startDate: formatDate(start), endDate: formatDate(end), label: `${formatDate(start)}_${formatDate(end)}` };
}

export function isoWeekKey(dateString: string): string {
  const [year, month, day] = dateString.split('-').map(Number);
  const date = new Date(Date.UTC(year!, month! - 1, day!));
  const dayOfWeek = date.getUTCDay() || 7;
  date.setUTCDate(date.getUTCDate() + 4 - dayOfWeek);
  const weekYear = date.getUTCFullYear();
  const yearStart = new Date(Date.UTC(weekYear, 0, 1));
  const week = Math.ceil(((date.getTime() - yearStart.getTime()) / DAY_MS + 1) / 7);
  return `${weekYear}-W${String(week).padStart(2, '0')}`;
}

export function monthKey(dateString: string): string {
  return dateString.slice(0, 7);
}

export function yearKey(dateString: string): string {
  return dateString.slice(0, 4);
}

function startOfIsoWeek(date: Date): Date {
  const copy = new Date(date);
  const day = copy.getDay() || 7;
  copy.setDate(copy.getDate() - day + 1);
  return copy;
}
