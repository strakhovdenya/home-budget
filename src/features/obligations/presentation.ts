import { parsePeriod, type Period } from '@/domain/periods/period';

export type ObligationsTab = 'obligations' | 'to-add' | 'templates';

export const OBLIGATIONS_TABS: readonly ObligationsTab[] = [
  'obligations',
  'to-add',
  'templates',
];

export type ObligationsQuery = Readonly<{
  period: Period | null;
  tab: ObligationsTab;
}>;

export type ObligationsQueryResult =
  | Readonly<{ ok: true; value: ObligationsQuery }>
  | Readonly<{ ok: false }>;

const ALLOWED_KEYS = new Set(['period', 'tab']);

export function isObligationsTab(value: unknown): value is ObligationsTab {
  return value === 'obligations' || value === 'to-add' || value === 'templates';
}

export function parseObligationsQuery(
  query: Record<string, unknown>,
): ObligationsQueryResult {
  for (const key of Object.keys(query)) {
    if (!ALLOWED_KEYS.has(key)) {
      return { ok: false };
    }
  }

  let period: Period | null = null;
  if (query.period !== undefined) {
    const parsedPeriod = parsePeriod(query.period);
    if (!parsedPeriod.ok) {
      return { ok: false };
    }
    period = parsedPeriod.value;
  }

  let tab: ObligationsTab = 'obligations';
  if (query.tab !== undefined) {
    if (!isObligationsTab(query.tab)) {
      return { ok: false };
    }
    tab = query.tab;
  }

  return { ok: true, value: { period, tab } };
}

export function parseObligationsSearch(search: string): ObligationsQueryResult {
  const params = new URLSearchParams(search);
  const query: Record<string, unknown> = {};

  for (const key of params.keys()) {
    if (!ALLOWED_KEYS.has(key)) {
      return { ok: false };
    }
    const values = params.getAll(key);
    if (values.length > 1) {
      return { ok: false };
    }
    query[key] = values[0];
  }

  return parseObligationsQuery(query);
}

export function obligationsHref(
  tab: ObligationsTab,
  period: Period | string | null,
): string {
  let validPeriod: Period | null = null;
  if (period !== null) {
    const parsed = parsePeriod(period);
    if (!parsed.ok) {
      throw new Error('INVALID_PERIOD');
    }
    validPeriod = parsed.value;
  }

  const params = new URLSearchParams();
  if (tab !== 'obligations') {
    params.set('tab', tab);
  }
  if (validPeriod !== null) {
    params.set('period', validPeriod);
  }

  const query = params.toString();
  if (!query) {
    return '/obligations';
  }
  return `/obligations?${query}`;
}
