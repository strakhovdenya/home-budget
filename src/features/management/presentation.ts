import type { ManagementKind, ManagementList } from '@/domain/management/contracts';
import { addCents, type Cents } from '@/domain/money/money';
import { parseCentsString, serializeCents } from '@/domain/money/money-codec';

export type ManagementObligation = ManagementList['obligations'][number];
export type ManagementSaving = ManagementList['savings'][number];
export type ManagementItem = ManagementObligation | ManagementSaving;

export type ManagementSort =
  | 'name_asc'
  | 'origin_asc'
  | 'origin_desc'
  | 'funding_asc'
  | 'funding_desc'
  | 'amount_desc'
  | 'due_asc';

export type ManagementFilter = Readonly<{
  status: string;
  originPeriod: string;
  fundingPeriod: string;
  search: string;
}>;

export type ManagementQuery = ManagementFilter &
  Readonly<{
    sort: ManagementSort;
    locale: string;
  }>;

export type TotalCents =
  | Readonly<{ ok: true; cents: string }>
  | Readonly<{ ok: false; code: 'MONEY_RANGE' | 'INVALID_MONEY' }>;

export type ManagementSummary =
  | Readonly<{
      kind: 'OBLIGATION';
      filteredCount: number;
      activeCount: number;
      terminalCount: number;
      outstanding: TotalCents;
      reserved: TotalCents;
      possibleUnreserved: TotalCents;
      cancelledUnpaid: TotalCents;
    }>
  | Readonly<{
      kind: 'SAVING';
      filteredCount: number;
      activeCount: number;
      terminalCount: number;
      retained: TotalCents;
      releasedCount: number;
    }>;

export function isObligation(item: ManagementItem): item is ManagementObligation {
  return 'outstanding' in item;
}

export function defaultStatusForKind(kind: ManagementKind): string {
  return kind === 'OBLIGATION' ? 'UNPAID' : 'ACTIVE';
}

export function itemReservedCents(item: ManagementObligation): string {
  if (item.status === 'UNPAID' && item.reserveFull) {
    return item.outstanding;
  }
  return '0';
}

export function statusRank(status: ManagementItem['status']): number {
  if (status === 'UNPAID' || status === 'ACTIVE') {
    return 0;
  }
  if (status === 'PAID' || status === 'RELEASED') {
    return 1;
  }
  return 2;
}

function dueSortKey(item: ManagementItem): string {
  if (!isObligation(item)) {
    return '';
  }
  return item.dueDate ?? '9999-99-99';
}

function compareText(left: string, right: string): number {
  if (left < right) {
    return -1;
  }
  if (left > right) {
    return 1;
  }
  return 0;
}

function compareTitles(left: ManagementItem, right: ManagementItem, locale: string): number {
  const baseDiff = left.title.localeCompare(right.title, locale, { sensitivity: 'base' });
  if (baseDiff !== 0) {
    return baseDiff;
  }
  return left.title.localeCompare(right.title, locale);
}

function parseSortableCents(raw: string): Cents {
  const parsed = parseCentsString(raw);
  if (!parsed.ok) {
    return 0n;
  }
  return parsed.value;
}

function compareBigIntDesc(left: Cents, right: Cents): number {
  if (right > left) {
    return 1;
  }
  if (right < left) {
    return -1;
  }
  return 0;
}

function itemPrimaryCents(item: ManagementItem): Cents {
  return parseSortableCents(isObligation(item) ? item.outstanding : item.amount);
}

function itemSecondaryCents(item: ManagementItem): Cents {
  return parseSortableCents(isObligation(item) ? item.original : item.amount);
}

export function compareLegacyManagementItems(left: ManagementItem, right: ManagementItem): number {
  return (
    statusRank(left.status) - statusRank(right.status) ||
    compareText(dueSortKey(left), dueSortKey(right)) ||
    compareText(left.identityId, right.identityId)
  );
}

function comparePrimaryCriterion(
  left: ManagementItem,
  right: ManagementItem,
  sort: ManagementSort,
  locale: string,
): number {
  if (sort === 'origin_asc') {
    return compareText(left.originPeriod, right.originPeriod);
  }
  if (sort === 'origin_desc') {
    return compareText(right.originPeriod, left.originPeriod);
  }
  if (sort === 'funding_asc') {
    return compareText(left.fundingPeriod, right.fundingPeriod);
  }
  if (sort === 'funding_desc') {
    return compareText(right.fundingPeriod, left.fundingPeriod);
  }
  if (sort === 'amount_desc') {
    return (
      compareBigIntDesc(itemPrimaryCents(left), itemPrimaryCents(right)) ||
      compareBigIntDesc(itemSecondaryCents(left), itemSecondaryCents(right))
    );
  }
  if (sort === 'due_asc') {
    return compareText(dueSortKey(left), dueSortKey(right));
  }
  return compareTitles(left, right, locale);
}

function compareManagementItems(
  left: ManagementItem,
  right: ManagementItem,
  sort: ManagementSort,
  locale: string,
): number {
  return (
    comparePrimaryCriterion(left, right, sort, locale) ||
    compareTitles(left, right, locale) ||
    compareText(left.originPeriod, right.originPeriod) ||
    compareText(left.fundingPeriod, right.fundingPeriod) ||
    (statusRank(left.status) - statusRank(right.status)) ||
    compareText(dueSortKey(left), dueSortKey(right)) ||
    compareText(left.identityId, right.identityId)
  );
}

export function filterManagementItems<T extends ManagementItem>(
  items: readonly T[],
  filter: ManagementFilter,
  locale = 'en',
): T[] {
  const needle = filter.search.trim().toLocaleLowerCase(locale);
  return items.filter(item => {
    if (filter.status && item.status !== filter.status) {
      return false;
    }
    if (filter.originPeriod && item.originPeriod !== filter.originPeriod) {
      return false;
    }
    if (filter.fundingPeriod && item.fundingPeriod !== filter.fundingPeriod) {
      return false;
    }
    if (needle && !item.title.toLocaleLowerCase(locale).includes(needle)) {
      return false;
    }
    return true;
  });
}

export function prepareManagementItems<T extends ManagementItem>(
  items: readonly T[],
  query: ManagementQuery,
): T[] {
  return filterManagementItems(items, query, query.locale).sort((left, right) => {
    return compareManagementItems(left, right, query.sort, query.locale);
  });
}

function sumCentsStrings(values: readonly string[]): TotalCents {
  let total: Cents = 0n;
  for (const raw of values) {
    const parsed = parseCentsString(raw);
    if (!parsed.ok) {
      return {
        ok: false,
        code: parsed.code === 'MONEY_RANGE' ? 'MONEY_RANGE' : 'INVALID_MONEY',
      };
    }
    const added = addCents(total, parsed.value);
    if (!added.ok) {
      return {
        ok: false,
        code: added.code === 'MONEY_RANGE' ? 'MONEY_RANGE' : 'INVALID_MONEY',
      };
    }
    total = added.value;
  }
  const serialized = serializeCents(total);
  if (!serialized.ok) {
    return {
      ok: false,
      code: serialized.code === 'MONEY_RANGE' ? 'MONEY_RANGE' : 'INVALID_MONEY',
    };
  }
  return { ok: true, cents: serialized.value };
}

export function summarizeManagementItems(
  kind: ManagementKind,
  filtered: readonly ManagementItem[],
): ManagementSummary {
  if (kind === 'OBLIGATION') {
    const obligations = filtered.filter(isObligation);
    const active = obligations.filter(item => item.status === 'UNPAID');
    const terminal = obligations.filter(item => item.status !== 'UNPAID');
    const reserved = active.filter(item => item.reserveFull);
    const possibleUnreserved = active.filter(item => item.isPossible && !item.reserveFull);
    const cancelled = terminal.filter(item => item.status === 'CANCELLED');
    return {
      kind: 'OBLIGATION',
      filteredCount: filtered.length,
      activeCount: active.length,
      terminalCount: terminal.length,
      outstanding: sumCentsStrings(active.map(item => item.outstanding)),
      reserved: sumCentsStrings(reserved.map(item => item.outstanding)),
      possibleUnreserved: sumCentsStrings(possibleUnreserved.map(item => item.outstanding)),
      cancelledUnpaid: sumCentsStrings(cancelled.map(item => item.outstanding)),
    };
  }

  const savings = filtered.filter(item => !isObligation(item));
  const active = savings.filter(item => item.status === 'ACTIVE');
  const terminal = savings.filter(item => item.status !== 'ACTIVE');
  return {
    kind: 'SAVING',
    filteredCount: filtered.length,
    activeCount: active.length,
    terminalCount: terminal.length,
    retained: sumCentsStrings(active.map(item => item.amount)),
    releasedCount: terminal.length,
  };
}
