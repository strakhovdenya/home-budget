import { describe, expect, it } from 'vitest';
import { MAX_CENTS } from '@/domain/money/money';
import type { ManagementList } from '@/domain/management/contracts';
import {
  defaultStatusForKind,
  filterManagementItems,
  prepareManagementItems,
  summarizeManagementItems,
} from '@/features/management/presentation';
import { day, period } from './fixtures/forecast';

type ObligationItem = ManagementList['obligations'][number];
type SavingItem = ManagementList['savings'][number];

function obligationItem(
  overrides: Omit<Partial<ObligationItem>, 'originPeriod' | 'fundingPeriod' | 'effectiveDate' | 'dueDate'> & {
    originPeriod?: string;
    fundingPeriod?: string;
    effectiveDate?: string;
    dueDate?: string | null;
  } = {},
): ObligationItem {
  const { originPeriod, fundingPeriod, effectiveDate, dueDate, ...rest } = overrides;
  return {
    identityId: 'id-1',
    revisionId: 'rev-1',
    accountId: 'acc-1',
    originPeriod: period(originPeriod ?? '2026-12'),
    fundingPeriod: period(fundingPeriod ?? '2026-12'),
    effectiveDate: day(effectiveDate ?? '2026-12-01'),
    positionId: 'pos-1',
    transitionDecisionId: null,
    title: 'Интернет',
    dueDate: dueDate ? day(dueDate) : null,
    original: '4500',
    outstanding: '4500',
    status: 'UNPAID',
    isPossible: false,
    reserveFull: true,
    ...rest,
  };
}

function savingItem(
  overrides: Omit<Partial<SavingItem>, 'originPeriod' | 'fundingPeriod' | 'effectiveDate'> & {
    originPeriod?: string;
    fundingPeriod?: string;
    effectiveDate?: string;
  } = {},
): SavingItem {
  const { originPeriod, fundingPeriod, effectiveDate, ...rest } = overrides;
  return {
    identityId: 'sav-1',
    revisionId: 'srev-1',
    accountId: 'acc-1',
    originPeriod: period(originPeriod ?? '2026-12'),
    fundingPeriod: period(fundingPeriod ?? '2026-12'),
    effectiveDate: day(effectiveDate ?? '2026-12-01'),
    positionId: 'spos-1',
    transitionDecisionId: null,
    title: 'Ноутбук',
    amount: '15000',
    status: 'ACTIVE',
    ...rest,
  };
}

describe('HB29-S01 sorting, filtering and same-name adjacency', () => {
  it('keeps same-name obligations adjacent across mixed statuses and orders by originPeriod', () => {
    const o1 = obligationItem({
      identityId: 'uuid-9',
      title: 'Интернет',
      originPeriod: '2026-11',
      fundingPeriod: '2026-12',
      status: 'UNPAID',
    });
    const o2 = obligationItem({
      identityId: 'uuid-1',
      title: 'Интернет',
      originPeriod: '2026-12',
      fundingPeriod: '2026-12',
      status: 'UNPAID',
    });
    const o3 = obligationItem({
      identityId: 'uuid-2',
      title: 'Аренда',
      originPeriod: '2026-12',
      fundingPeriod: '2026-12',
      dueDate: '2026-12-01',
      outstanding: '50000',
      original: '50000',
      status: 'UNPAID',
    });
    const o4 = obligationItem({
      identityId: 'uuid-0',
      title: 'Интернет',
      originPeriod: '2026-10',
      fundingPeriod: '2026-10',
      outstanding: '0',
      original: '4500',
      status: 'PAID',
      reserveFull: false,
    });

    const mixedByName = prepareManagementItems([o1, o2, o3, o4], {
      status: '',
      originPeriod: '',
      fundingPeriod: '',
      search: '',
      sort: 'name_asc',
      locale: 'ru',
    });
    expect(mixedByName.map(item => item.identityId)).toEqual(['uuid-2', 'uuid-0', 'uuid-9', 'uuid-1']);
  });

  it('lets each selected sort criterion actually control primary order', () => {
    const olderPaid = obligationItem({
      identityId: 'paid-old',
      title: 'Alpha',
      originPeriod: '2026-09',
      fundingPeriod: '2026-12',
      dueDate: '2026-12-02',
      outstanding: '0',
      original: '1000',
      status: 'PAID',
      reserveFull: false,
    });
    const newerUnpaid = obligationItem({
      identityId: 'unpaid-new',
      title: 'Beta',
      originPeriod: '2026-11',
      fundingPeriod: '2026-11',
      dueDate: '2026-12-10',
      outstanding: '8000',
      original: '8000',
      status: 'UNPAID',
    });
    const newestCancelled = obligationItem({
      identityId: 'cancelled-newest',
      title: 'Gamma',
      originPeriod: '2026-12',
      fundingPeriod: '2026-10',
      dueDate: '2026-12-01',
      outstanding: '12000',
      original: '12000',
      status: 'CANCELLED',
      reserveFull: false,
    });
    const items = [newerUnpaid, newestCancelled, olderPaid];

    expect(
      prepareManagementItems(items, { status: '', originPeriod: '', fundingPeriod: '', search: '', sort: 'origin_asc', locale: 'en' }).map(i => i.identityId),
    ).toEqual(['paid-old', 'unpaid-new', 'cancelled-newest']);

    expect(
      prepareManagementItems(items, { status: '', originPeriod: '', fundingPeriod: '', search: '', sort: 'origin_desc', locale: 'en' }).map(i => i.identityId),
    ).toEqual(['cancelled-newest', 'unpaid-new', 'paid-old']);

    expect(
      prepareManagementItems(items, { status: '', originPeriod: '', fundingPeriod: '', search: '', sort: 'funding_asc', locale: 'en' }).map(i => i.identityId),
    ).toEqual(['cancelled-newest', 'unpaid-new', 'paid-old']);

    expect(
      prepareManagementItems(items, { status: '', originPeriod: '', fundingPeriod: '', search: '', sort: 'funding_desc', locale: 'en' }).map(i => i.identityId),
    ).toEqual(['paid-old', 'unpaid-new', 'cancelled-newest']);

    expect(
      prepareManagementItems(items, { status: '', originPeriod: '', fundingPeriod: '', search: '', sort: 'amount_desc', locale: 'en' }).map(i => i.identityId),
    ).toEqual(['cancelled-newest', 'unpaid-new', 'paid-old']);

    expect(
      prepareManagementItems(items, { status: '', originPeriod: '', fundingPeriod: '', search: '', sort: 'due_asc', locale: 'en' }).map(i => i.identityId),
    ).toEqual(['cancelled-newest', 'paid-old', 'unpaid-new']);
  });

  it('filters full array before pagination slice and uses active status defaults', () => {
    expect(defaultStatusForKind('OBLIGATION')).toBe('UNPAID');
    expect(defaultStatusForKind('SAVING')).toBe('ACTIVE');

    const bulk = Array.from({ length: 55 }, (_, index) =>
      obligationItem({
        identityId: `bulk-${index}`,
        title: `Тест ${String(index).padStart(2, '0')}`,
        originPeriod: '2026-12',
      }),
    );
    const tailMatch = obligationItem({
      identityId: 'tail-internet',
      title: 'Интернет (ноябрь)',
      originPeriod: '2026-11',
    });

    const found = filterManagementItems([...bulk, tailMatch], {
      status: 'UNPAID',
      originPeriod: '2026-11',
      fundingPeriod: '',
      search: 'интернет',
    }, 'ru');
    expect(found.map(item => item.identityId)).toEqual(['tail-internet']);
  });
});

describe('HB29-S02 safe bigint filtered totals and overflow handling', () => {
  it('distinguishes outstanding, possible unreserved, actual reserved, cancelled historical, and retained savings', () => {
    const o1 = obligationItem({ identityId: 'o1', outstanding: '30000', original: '30000', status: 'UNPAID', reserveFull: true });
    const o2 = obligationItem({ identityId: 'o2', outstanding: '15000', original: '15000', status: 'UNPAID', isPossible: true, reserveFull: false });
    const o3 = obligationItem({ identityId: 'o3', outstanding: '10000', original: '10000', status: 'UNPAID', isPossible: true, reserveFull: true });
    const o4 = obligationItem({ identityId: 'o4', outstanding: '0', original: '20000', status: 'PAID', reserveFull: false });
    const o5 = obligationItem({ identityId: 'o5', outstanding: '25000', original: '25000', status: 'CANCELLED', reserveFull: false });

    const allSummary = summarizeManagementItems('OBLIGATION', [o1, o2, o3, o4, o5]);
    expect(allSummary).toEqual({
      kind: 'OBLIGATION',
      filteredCount: 5,
      activeCount: 3,
      terminalCount: 2,
      outstanding: { ok: true, cents: '55000' },
      reserved: { ok: true, cents: '40000' },
      possibleUnreserved: { ok: true, cents: '15000' },
      cancelledUnpaid: { ok: true, cents: '25000' },
    });

    const cancelledOnly = summarizeManagementItems('OBLIGATION', [o5]);
    expect(cancelledOnly).toEqual({
      kind: 'OBLIGATION',
      filteredCount: 1,
      activeCount: 0,
      terminalCount: 1,
      outstanding: { ok: true, cents: '0' },
      reserved: { ok: true, cents: '0' },
      possibleUnreserved: { ok: true, cents: '0' },
      cancelledUnpaid: { ok: true, cents: '25000' },
    });

    const s1 = savingItem({ identityId: 's1', amount: '12000', status: 'ACTIVE' });
    const s2 = savingItem({ identityId: 's2', amount: '8000', status: 'ACTIVE' });
    const s3 = savingItem({ identityId: 's3', amount: '0', status: 'RELEASED' });
    expect(summarizeManagementItems('SAVING', [s1, s2, s3])).toEqual({
      kind: 'SAVING',
      filteredCount: 3,
      activeCount: 2,
      terminalCount: 1,
      retained: { ok: true, cents: '20000' },
      releasedCount: 1,
    });
  });

  it('handles int64 overflow and invalid money strings safely without throwing or using Number', () => {
    const halfPlus = (MAX_CENTS / 2n + 10n).toString();
    const o1 = obligationItem({
      identityId: 'big-1',
      outstanding: halfPlus,
      original: halfPlus,
      isPossible: true,
      reserveFull: false,
    });
    const o2 = obligationItem({
      identityId: 'big-2',
      outstanding: halfPlus,
      original: halfPlus,
      isPossible: true,
      reserveFull: false,
    });

    const overflowed = summarizeManagementItems('OBLIGATION', [o1, o2]);
    expect(overflowed.kind).toBe('OBLIGATION');
    if (overflowed.kind !== 'OBLIGATION') {
      throw new Error('Unexpected summary kind');
    }
    expect(overflowed.outstanding).toEqual({ ok: false, code: 'MONEY_RANGE' });
    expect(overflowed.possibleUnreserved).toEqual({ ok: false, code: 'MONEY_RANGE' });
    expect(overflowed.reserved).toEqual({ ok: true, cents: '0' });

    const invalid = summarizeManagementItems('SAVING', [
      savingItem({ identityId: 'bad-1', amount: '12.34' }),
    ]);
    expect(invalid.kind).toBe('SAVING');
    if (invalid.kind !== 'SAVING') {
      throw new Error('Unexpected summary kind');
    }
    expect(invalid.retained).toEqual({ ok: false, code: 'INVALID_MONEY' });
  });
});
