export const CHART_COLORS = [
  '#ee2677',
  '#e86252',
  '#e87ea1',
  '#ebb3a9',
  '#d84b78',
  '#eeebd0',
  '#c94d42',
  '#b9366d',
];

export const DATE_RANGE_OPTIONS = [
  { value: 'last_7_days', label: 'Last 7 Days' },
  { value: 'last_30_days', label: 'Last 30 Days' },
  { value: 'last_3_months', label: 'Last 3 Months' },
  { value: 'last_6_months', label: 'Last 6 Months' },
  { value: 'last_12_months', label: 'Last 12 Months' },
  { value: 'custom', label: 'Custom Range' },
] as const;

export const RECOMMENDATION_LOOKBACK_DAYS: Record<string, number> = {
  last_7_days: 7,
  last_30_days: 30,
  last_3_months: 90,
  last_6_months: 180,
  last_12_months: 365,
};

export function formatNumber(value: number | null | undefined): string {
  return new Intl.NumberFormat('en-US').format(Math.round(Number(value) || 0));
}

export function formatDecimal(value: number | null | undefined, digits = 1): string {
  const number = Number(value);
  return Number.isFinite(number) ? number.toFixed(digits) : (0).toFixed(digits);
}

export function formatPrice(value: number | null | undefined, minFractionDigits = 0): string {
  const numeric = Number(value || 0);
  return new Intl.NumberFormat('en-US', {
    minimumFractionDigits: minFractionDigits,
    maximumFractionDigits: 2,
  }).format(numeric);
}

export function formatShortDate(value: string | null | undefined): string {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export function formatUtcTimestamp(value: string | null | undefined): string {
  if (!value) return '-';
  const timestamp = String(value);
  const hasTimezone = /(?:Z|[+-]\d{2}:?\d{2})$/i.test(timestamp);
  const date = new Date(hasTimezone ? timestamp : `${timestamp}Z`);
  return Number.isNaN(date.getTime()) ? '-' : date.toLocaleString();
}

export function classToken(value: string | null | undefined): string {
  return String(value || 'unknown')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-');
}
