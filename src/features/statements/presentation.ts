import { berlinDateFromEpochMilliseconds } from '@/shared/pure/berlin-date';

export function formatStatementByteSize(bytes: number, locale: string): string {
  if (bytes < 1024) {
    return `${bytes} B`;
  }
  const formatter = new Intl.NumberFormat(locale, {
    maximumFractionDigits: 1,
    minimumFractionDigits: 0,
  });
  if (bytes < 1024 * 1024) {
    return `${formatter.format(bytes / 1024)} KB`;
  }
  return `${formatter.format(bytes / (1024 * 1024))} MB`;
}

export function formatStatementUploadedAt(iso: string | null, locale: string): string {
  if (!iso) {
    return '—';
  }
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return '—';
  }
  return new Intl.DateTimeFormat(locale, {
    timeZone: 'Europe/Berlin',
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(date);
}

export function getCurrentBerlinMonth(nowMs: number = Date.now()): string {
  const result = berlinDateFromEpochMilliseconds(nowMs);
  if (!result.ok) {
    return '2026-01';
  }
  return result.value.slice(0, 7);
}
