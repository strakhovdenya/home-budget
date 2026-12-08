// @vitest-environment jsdom
import { act, cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextIntlClientProvider } from 'next-intl';
import { catalogs } from '@/shared/i18n/catalogs';
import { AppThemeProvider } from '@/shared/ui/app-theme-provider';
import { BudgetDraftProvider } from '@/features/budget-updates/budget-draft-provider';
import { ManagementScreen, type ManagementActions } from '@/features/management/management-screen';
import { TemplateScreen } from '@/features/recurring/template-screen';
import type { ManagementHistory, ManagementList } from '@/domain/management/contracts';
import type { ProjectionResult } from '@/domain/forecast/contracts';
import type { TemplateActions, TemplateSeed } from '@/domain/recurring/ports';
import { projectAccount } from '@/domain/forecast/budget';
import type { CanonicalValue } from '@/domain/updates/contracts';
import { day, id as forecastId, obligation, period, saving, state } from './fixtures/forecast';
import { id, value } from './fixtures/checkpoints';

const push = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ push, refresh: vi.fn() }) }));

function setViewport(desktop: boolean) {
  window.matchMedia = vi.fn(query => ({
    media: query,
    matches: desktop && query.includes('min-width'),
    onchange: null,
    addListener: vi.fn(),
    removeListener: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent: vi.fn(),
  }));
}

afterEach(cleanup);
beforeEach(() => {
  vi.clearAllMocks();
  setViewport(true);
});

const wire = (v: unknown): CanonicalValue => JSON.parse(JSON.stringify(v, (_, x) => typeof x === 'bigint' ? x.toString() : x));

function ui(children: React.ReactNode, locale: keyof typeof catalogs = 'en') {
  return (
    <NextIntlClientProvider locale={locale} messages={catalogs[locale]} timeZone="Europe/Berlin">
      <AppThemeProvider>
        <BudgetDraftProvider>{children}</BudgetDraftProvider>
      </AppThemeProvider>
    </NextIntlClientProvider>
  );
}

function makeList(overrides: Partial<ManagementList> = {}): ManagementList {
  const s = state(
    250000n,
    { '2026-12': 250000n },
    [
      { ...obligation(4500n, '2026-12', 11), title: 'Internet', originPeriod: '2026-11' as never, fundingPeriod: '2026-12' as never, effectiveDate: day('2026-12-01') },
      { ...obligation(4500n, '2026-12', 10), title: 'Internet', originPeriod: '2026-12' as never, fundingPeriod: '2026-12' as never, effectiveDate: day('2026-12-01') },
      { ...obligation(50000n, '2026-12', 12), title: 'Rent', dueDate: day('2026-12-01'), originPeriod: '2026-12' as never, fundingPeriod: '2026-12' as never, effectiveDate: day('2026-12-01') },
      { ...obligation(5000n, '2026-12', 13), title: 'Insurance', isPossible: true, reserveFull: false, originPeriod: '2026-12' as never, fundingPeriod: '2026-12' as never, effectiveDate: day('2026-12-01') },
    ],
    [
      { ...saving(15000n, '2026-12', 21), title: 'Laptop', originPeriod: '2026-11' as never, fundingPeriod: '2026-12' as never, effectiveDate: day('2026-12-01') },
    ],
  );
  const snapshot = {
    ...s,
    provenance: { ...s.provenance, historicalThroughDate: day('2026-12-06') },
    checkpoint: { ...s.checkpoint, observedDate: day('2026-12-05') },
    allocationEffectiveDate: day('2026-12-05'),
  };
  const base = wire({
    scopeKey: 'synthetic-scope',
    revision: '10',
    knowledgeCut: '10',
    today: '2026-12-06',
    obligations: [
      ...snapshot.obligations,
      {
        identityId: forecastId(14),
        revisionId: forecastId(114),
        accountId: snapshot.accountId,
        originPeriod: '2026-10',
        fundingPeriod: '2026-10',
        effectiveDate: '2026-10-05',
        positionId: forecastId(214),
        transitionDecisionId: null,
        title: 'Internet',
        dueDate: null,
        original: '4500',
        outstanding: '0',
        status: 'PAID',
        isPossible: false,
        reserveFull: false,
      },
      {
        identityId: forecastId(15),
        revisionId: forecastId(115),
        accountId: snapshot.accountId,
        originPeriod: '2026-10',
        fundingPeriod: '2026-10',
        effectiveDate: '2026-10-06',
        positionId: forecastId(215),
        transitionDecisionId: null,
        title: 'Gym',
        dueDate: null,
        original: '2500',
        outstanding: '2500',
        status: 'CANCELLED',
        isPossible: false,
        reserveFull: false,
      },
    ],
    savings: [
      ...snapshot.savings,
      {
        identityId: forecastId(22),
        revisionId: forecastId(122),
        accountId: snapshot.accountId,
        originPeriod: '2026-10',
        fundingPeriod: '2026-10',
        effectiveDate: '2026-10-10',
        positionId: forecastId(222),
        transitionDecisionId: null,
        title: 'Old goal',
        amount: '0',
        status: 'RELEASED',
      },
    ],
    projection: value(projectAccount(snapshot, day('2026-12-06'))),
  }) as unknown as ManagementList;
  return { ...base, ...overrides };
}

function makeHistory(knowledgeCut = '10'): ManagementHistory {
  return {
    entries: [
      {
        id: 'hist-1',
        action: 'CREATE',
        previousRevisionId: null,
        supersedesId: null,
        supersededBy: null,
        effectiveDate: '2026-11-02',
        recordedAt: '2026-11-02T10:00:00.000Z',
        recordedSeq: '5',
        positionId: 'pos-h1',
        confirmedAt: '2026-11-02T10:00:00.000Z',
        originPeriod: '2026-11',
        fundingPeriod: '2026-12',
        before: null,
        after: { title: 'Internet', status: 'UNPAID', originalCents: '4500', outstandingCents: '4500' },
        payment: null,
        actorId: 'owner',
        reason: 'create',
        beforeFundingPeriod: null,
        increase: null,
        released: null,
        bankDate: null,
        fundingProof: null,
      },
    ],
    cursor: null,
    knowledgeCut,
    through: '2026-12-06',
    hasNewData: false,
  };
}

function makeDeficitSavingList() {
  return makeList({
    savings: [
      {
        identityId: forecastId(21),
        revisionId: forecastId(121),
        accountId: forecastId(1),
        originPeriod: period('2026-11'),
        fundingPeriod: period('2026-12'),
        effectiveDate: day('2026-12-01'),
        positionId: forecastId(221),
        transitionDecisionId: null,
        title: 'Laptop',
        amount: '15000',
        status: 'ACTIVE',
      },
      {
        identityId: forecastId(23),
        revisionId: forecastId(123),
        accountId: forecastId(1),
        originPeriod: period('2026-12'),
        fundingPeriod: period('2026-12'),
        effectiveDate: day('2026-12-01'),
        positionId: forecastId(223),
        transitionDecisionId: null,
        title: 'Vacation',
        amount: '20000',
        status: 'ACTIVE',
      },
    ],
    projection: {
      kind: 'ACCOUNT_ESTIMATE',
      schemaVersion: 1,
      currency: 'EUR',
      accountId: forecastId(1),
      asOfDate: day('2026-12-06'),
      currentPeriod: period('2026-12'),
      completeness: 'COMPLETE',
      bank: { revisionId: forecastId(2), observedDate: day('2026-12-05'), observedAt: null, balance: '10000' },
      provenance: {
        selectionVersion: 1,
        knowledgeCut: '10',
        capturedAggregateRevision: '10',
        historicalThroughDate: day('2026-12-05'),
        orderingRevisionIds: [],
        allocationRevisionId: forecastId(3),
        anchorCheckpointRevisionId: forecastId(2),
        allocationEffectiveDate: day('2026-12-01'),
        obligationSources: [],
        savingSources: [],
      },
      periods: [
        {
          period: period('2026-12'),
          allocated: '10000',
          reserved: '60000',
          savings: '35000',
          earmarked: '95000',
          free: '-85000',
          deficit: '85000',
          ordinary: { kind: 'UNAVAILABLE', reason: 'HISTORICAL_PERIOD' },
          obligationRevisionIds: [],
          savingRevisionIds: [],
        },
      ],
      totals: { allocated: '10000', reserved: '60000', savings: '35000', earmarked: '95000', freeSigned: '-85000' },
      currentLiquidity: {
        kind: 'SAFE_ESTIMATE',
        presentation: 'SAFE_MAIN',
        formula: 'ALL_PERIOD_MAX_V1',
        days: 26,
        budgetFree: '-85000',
        budgetDeficit: '85000',
        budgetGuideline: '0',
        totalReserved: '60000',
        totalSavings: '35000',
        protectedTotal: '95000',
        otherPeriodProtection: '0',
        liquidityFreeSigned: '-85000',
        safeAvailable: '0',
        safeDailyLimit: '0',
        safeRemainder: '0',
        obligationShortfall: '50000',
        earmarkShortfall: '85000',
        protectionShortfall: '85000',
        budgetSafeGap: '0',
        warnings: [],
        coverageGroups: [],
        comparisonsAreNonAdditive: true,
        budgetExplanation: null,
        protectionByPeriod: [],
      },
      freshness: { basisDate: day('2026-12-05'), ageDays: 1, showReminder: false, notices: [] },
    },
  });
}

describe('HB-029 UI & interaction refinements', () => {
  it('defaults to active items, keeps same-name rows adjacent in All statuses, and computes exact totals', async () => {
    const user = userEvent.setup();
    const list = makeList();
    render(ui(
      <ManagementScreen
        initial={list}
        kind="OBLIGATION"
        actions={{ load: vi.fn(), history: vi.fn(), propose: vi.fn() }}
      />,
    ));

    // Active by default (Q-HB29-02 A): Paid & Cancelled hidden until status changed
    expect(screen.queryByText('Gym')).toBeNull();
    expect(screen.getByText('Shown: 4')).toBeTruthy();
    expect(screen.getByText('Outstanding: €640.00')).toBeTruthy();
    expect(screen.getByText('Reserved: €590.00')).toBeTruthy();
    expect(screen.getByText('Possible (unreserved): €50.00')).toBeTruthy();

    // No global Compact/Expanded mode switch
    expect(screen.queryByRole('button', { name: /compact|expanded/i })).toBeNull();

    // Switch status to All statuses -> 3 Internet rows stay adjacent in origin order (Oct, Nov, Dec)
    await user.click(screen.getByRole('combobox', { name: catalogs.en.management.status }));
    await user.click(await screen.findByRole('option', { name: catalogs.en.management.allStatuses }));

    const rows = screen.getAllByRole('row').slice(1);
    const titles = rows.map(row => within(row).getAllByRole('cell')[0].textContent ?? '');
    expect(titles).toEqual([
      'Gym',
      `Insurance${catalogs.en.budgetUpdate.possible} · ${catalogs.en.management.noReserve}`,
      'Internet',
      'Internet',
      'Internet',
      'Rent',
    ]);
    expect(screen.getByText('Cancelled unpaid (history): €25.00')).toBeTruthy();
  });

  it('targets exact identityId and revisionId among same-name obligations and blocks stale knowledgeCut', async () => {
    const user = userEvent.setup();
    const list = makeList();
    const history = vi.fn()
      .mockResolvedValueOnce({ ok: true as const, value: makeHistory('10') })
      .mockResolvedValueOnce({ ok: true as const, value: makeHistory('9') });

    render(ui(
      <ManagementScreen
        initial={list}
        kind="OBLIGATION"
        actions={{ load: vi.fn(), history, propose: vi.fn() }}
      />,
    ));

    const internetButtons = screen.getAllByRole('button', { name: /Internet — Details and history/i });
    expect(internetButtons).toHaveLength(2);
    // Click second Internet (Dec 2026, identityId = id(10), revisionId = id(110))
    await user.click(internetButtons[1]);
    await screen.findByText(/History through/);
    await user.click(screen.getByRole('button', { name: catalogs.en.budgetUpdate.action.PAID }));
    expect(push).toHaveBeenCalledWith('/update-budget');
    expect(history).toHaveBeenCalledWith({
      kind: 'OBLIGATION',
      identityId: list.obligations[1].identityId,
      cursor: null,
    });

    // Stale history knowledgeCut keeps actions disabled and shows newData notice
    await user.click(screen.getByRole('button', { name: /Rent — Details and history/i }));
    await screen.findByText(catalogs.en.management.newData);
    expect((screen.getByRole('button', { name: catalogs.en.budgetUpdate.action.PAID }) as HTMLButtonElement).disabled).toBe(true);
    expect(sessionStorage.length).toBe(0);
    expect(localStorage.length).toBe(0);
  });

  it('shows NO_OBSERVATION honestly while preserving known filtered totals and pagination counts', async () => {
    const user = userEvent.setup();
    const many = Array.from({ length: 55 }, (_, index) => ({
      ...makeList().obligations[0],
      identityId: forecastId(300 + index),
      revisionId: forecastId(400 + index),
      title: `Bill ${String(index).padStart(2, '0')}`,
      outstanding: '1000',
      original: '1000',
    }));
    const list = makeList({
      obligations: many,
      projection: {
        kind: 'UNAVAILABLE',
        reason: 'NO_OBSERVATION',
        accountId: forecastId(1),
        asOfDate: day('2026-12-06'),
        provenance: {
          selectionVersion: 1,
          knowledgeCut: '10',
          capturedAggregateRevision: '10',
          historicalThroughDate: day('2026-12-06'),
          orderingRevisionIds: [],
        },
        knownEarmarks: {
          completeness: 'COMPLETE',
          obligations: [],
          savings: [],
        },
      },
    });

    render(ui(
      <ManagementScreen
        initial={list}
        kind="OBLIGATION"
        actions={{ load: vi.fn(), history: vi.fn(), propose: vi.fn() }}
      />,
    ));

    expect(screen.getByText(catalogs.en.management.noObservation)).toBeTruthy();
    expect(screen.getByText('Shown 50 of 55')).toBeTruthy();
    expect(screen.getByText('Outstanding: €550.00')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: catalogs.en.management.more }));
    expect(screen.getByText('Shown: 55')).toBeTruthy();
  });

  it('uses mobile row-level chevron expansion without full-width Details button and shows collapsed filter scope', async () => {
    setViewport(false);
    const user = userEvent.setup();
    const list = makeList();
    const history = vi.fn(async () => ({ ok: true as const, value: makeHistory('10') }));

    render(ui(
      <ManagementScreen
        initial={list}
        kind="OBLIGATION"
        actions={{ load: vi.fn(), history, propose: vi.fn() }}
      />,
    ));

    const filterToggle = screen.getByRole('button', { name: /Filters and sorting/i });
    expect(filterToggle.textContent).toContain(catalogs.en.budgetUpdate.status.UNPAID);
    expect(filterToggle.getAttribute('aria-expanded')).toBe('false');

    // No full-width visible button below every record, yet row button keeps accessible naming & expands inline
    const rentButton = screen.getByRole('button', { name: /Rent — Details and history/i });
    expect(rentButton.getAttribute('aria-expanded')).toBe('false');
    await user.click(rentButton);

    expect(rentButton.getAttribute('aria-expanded')).toBe('true');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(await screen.findByRole('button', { name: catalogs.en.budgetUpdate.action.PAID })).toBeTruthy();
  });

  it('keeps actions fail-closed when history fails, recovers on retry, and drops late responses from previous row', async () => {
    const user = userEvent.setup();
    const list = makeList();

    let resolveFirst!: (result: ProjectionResult<ManagementHistory>) => void;
    const history = vi.fn<ManagementActions['history']>()
      .mockImplementationOnce(() => new Promise(resolve => {
        resolveFirst = resolve;
      }))
      .mockResolvedValueOnce({ ok: false, code: 'STORAGE_ERROR' })
      .mockResolvedValueOnce({ ok: true, value: makeHistory('10') });

    render(ui(
      <ManagementScreen
        initial={list}
        kind="OBLIGATION"
        actions={{ load: vi.fn(), history, propose: vi.fn() }}
      />,
    ));

    // Open Internet (Nov) -> slow request
    await user.click(screen.getAllByRole('button', { name: /Internet — Details and history/i })[0]);
    // Immediately switch to Rent -> fails with STORAGE_ERROR
    await user.click(screen.getByRole('button', { name: /Rent — Details and history/i }));

    // Late resolution of Internet (Nov) must be ignored
    await act(async () => {
      resolveFirst({ ok: true, value: makeHistory('10') });
    });

    const paidButton = screen.getByRole('button', { name: catalogs.en.budgetUpdate.action.PAID }) as HTMLButtonElement;
    expect(paidButton.disabled).toBe(true);
    expect(screen.getAllByRole('alert')).toHaveLength(1);

    // Retry inside expanded panel unlocks actions once valid history with matching knowledgeCut loads
    await user.click(screen.getByRole('button', { name: catalogs.en.management.retry }));
    await screen.findByText(/History through/);
    expect((screen.getByRole('button', { name: catalogs.en.budgetUpdate.action.PAID }) as HTMLButtonElement).disabled).toBe(false);
  });

  it('closes outdated expanded row on refresh without auto-refetching history while retaining search/filters/sort', async () => {
    const user = userEvent.setup();
    const list = makeList();
    const refreshed = makeList({ revision: '11', knowledgeCut: '11' });
    const load = vi.fn(async () => ({ ok: true as const, value: refreshed }));
    const history = vi.fn(async () => ({ ok: true as const, value: makeHistory('10') }));

    render(ui(
      <ManagementScreen
        initial={list}
        kind="OBLIGATION"
        actions={{ load, history, propose: vi.fn() }}
      />,
    ));

    await user.type(screen.getByLabelText(catalogs.en.management.search), 'Internet');
    await user.click(screen.getAllByRole('button', { name: /Internet — Details and history/i })[0]);
    await screen.findByText(/History through/);
    expect(history).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole('button', { name: catalogs.en.management.refresh }));
    expect(load).toHaveBeenCalledTimes(1);
    // Outdated expanded panel is closed and history is NOT refetched automatically
    expect(history).toHaveBeenCalledTimes(1);
    expect(screen.queryByText(/History through/)).toBeNull();
    // Search remains retained
    expect((screen.getByLabelText(catalogs.en.management.search) as HTMLInputElement).value).toBe('Internet');
    expect(screen.getByText('Shown: 2')).toBeTruthy();
  });

  it('closes outdated expanded row when TemplateScreen commit updates authoritative data via onBudgetCommitted', async () => {
    const user = userEvent.setup();
    const list = makeList();
    const updated = makeList({ revision: '11', knowledgeCut: '11' });
    const load = vi.fn(async () => ({ ok: true as const, value: updated }));
    const history = vi.fn(async () => ({ ok: true as const, value: makeHistory('10') }));

    const source = { id: id(), version: id(), title: 'Synthetic bill', amountCents: '2500', enabled: true };
    const seed: TemplateSeed = {
      schemaVersion: 1,
      revision: '10',
      today: '2026-12-06',
      originPeriod: '2026-12',
      configs: [source],
      offers: [source],
      decisions: [],
      placement: null,
    };
    const templateActions: TemplateActions = {
      load: vi.fn(async () => ({ ok: true as const, value: wire(seed) })),
      commit: vi.fn(async () => ({ ok: true as const, value: { updateId: id(), recordedSeq: '11', aggregateRevision: '11' } })),
      status: vi.fn(async () => ({ ok: true as const, value: null })),
    };

    render(ui(
      <>
        <ManagementScreen initial={list} kind="OBLIGATION" actions={{ load, history, propose: vi.fn() }} />
        <TemplateScreen today={day('2026-12-06')} initial={{ ok: true, value: wire(seed) }} actions={templateActions} />
      </>,
    ));

    await user.click(screen.getByRole('button', { name: /Rent — Details and history/i }));
    await screen.findByText(/History through/);

    await user.click(screen.getByRole('button', { name: catalogs.en.recurring.accept }));
    await user.click(screen.getByRole('button', { name: catalogs.en.recurring.confirm }));

    await act(async () => {
      await Promise.resolve();
    });

    expect(load).toHaveBeenCalledTimes(1);
    expect(history).toHaveBeenCalledTimes(1);
    expect(screen.queryByText(/History through/)).toBeNull();
  });

  it('keeps savings considerRelease fail-closed when history fails and handles overflow totals safely', async () => {
    const user = userEvent.setup();
    const list = makeList({
      savings: [
        {
          identityId: 'sav-deficit',
          revisionId: 'srev-def',
          accountId: 'acc-1',
          originPeriod: period('2026-12'),
          fundingPeriod: period('2026-12'),
          effectiveDate: day('2026-12-01'),
          positionId: 'spos-def',
          transitionDecisionId: null,
          title: 'Emergency',
          amount: '5000000000000000000',
          status: 'ACTIVE',
        },
        {
          identityId: 'sav-deficit-2',
          revisionId: 'srev-def-2',
          accountId: 'acc-1',
          originPeriod: period('2026-12'),
          fundingPeriod: period('2026-12'),
          effectiveDate: day('2026-12-01'),
          positionId: 'spos-def-2',
          transitionDecisionId: null,
          title: 'Overflow',
          amount: '5000000000000000000',
          status: 'ACTIVE',
        },
      ],
      projection: {
        kind: 'ACCOUNT_ESTIMATE',
        schemaVersion: 1,
        currency: 'EUR',
        accountId: 'acc-1',
        asOfDate: day('2026-12-06'),
        currentPeriod: period('2026-12'),
        completeness: 'COMPLETE',
        bank: { revisionId: 'b1', observedDate: day('2026-12-05'), observedAt: null, balance: '10000' },
        provenance: {
          selectionVersion: 1,
          knowledgeCut: '10',
          capturedAggregateRevision: '10',
          historicalThroughDate: day('2026-12-05'),
          orderingRevisionIds: [],
          allocationRevisionId: 'a1',
          anchorCheckpointRevisionId: 'b1',
          allocationEffectiveDate: day('2026-12-01'),
          obligationSources: [],
          savingSources: [],
        },
        periods: [
          {
            period: period('2026-12'),
            allocated: '10000',
            reserved: '60000',
            savings: '15000',
            earmarked: '75000',
            free: '-65000',
            deficit: '65000',
            ordinary: { kind: 'UNAVAILABLE', reason: 'HISTORICAL_PERIOD' },
            obligationRevisionIds: [],
            savingRevisionIds: [],
          },
        ],
        totals: { allocated: '10000', reserved: '60000', savings: '15000', earmarked: '75000', freeSigned: '-65000' },
        currentLiquidity: {
          kind: 'SAFE_ESTIMATE',
          presentation: 'SAFE_MAIN',
          formula: 'ALL_PERIOD_MAX_V1',
          days: 26,
          budgetFree: '-65000',
          budgetDeficit: '65000',
          budgetGuideline: '0',
          totalReserved: '60000',
          totalSavings: '15000',
          protectedTotal: '75000',
          otherPeriodProtection: '0',
          liquidityFreeSigned: '-65000',
          safeAvailable: '0',
          safeDailyLimit: '0',
          safeRemainder: '0',
          obligationShortfall: '50000',
          earmarkShortfall: '65000',
          protectionShortfall: '65000',
          budgetSafeGap: '0',
          warnings: [],
          coverageGroups: [],
          comparisonsAreNonAdditive: true,
          budgetExplanation: null,
          protectionByPeriod: [],
        },
        freshness: { basisDate: day('2026-12-05'), ageDays: 1, showReminder: false, notices: [] },
      },
    });

    const propose = vi.fn(async () => ({
      ok: true as const,
      value: { identityId: 'sav-deficit', revisionId: 'srev-def', knowledgeCut: '10', revision: '10', amount: '5000000000000000000' },
    }));
    const history = vi.fn()
      .mockResolvedValueOnce({ ok: false as const, code: 'STORAGE_ERROR' as const })
      .mockResolvedValueOnce({ ok: true as const, value: makeHistory('10') });

    render(ui(
      <ManagementScreen
        initial={list}
        kind="SAVING"
        actions={{ load: vi.fn(), history, propose }}
      />,
    ));

    expect(screen.getByText(/Total exceeds supported range/)).toBeTruthy();

    await user.click(screen.getByRole('button', { name: /Emergency — Details and history/i }));
    const releaseBtn = screen.getByRole('button', { name: catalogs.en.management.considerRelease }) as HTMLButtonElement;
    expect(releaseBtn.disabled).toBe(true);
    expect(propose).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: catalogs.en.management.retry }));
    await screen.findByText(/History through/);
    expect((screen.getByRole('button', { name: catalogs.en.management.considerRelease }) as HTMLButtonElement).disabled).toBe(false);

    await user.click(screen.getByRole('button', { name: catalogs.en.management.considerRelease }));
    expect(propose).toHaveBeenCalledWith('sav-deficit');
    expect(push).toHaveBeenCalledWith('/update-budget');
  });

  it.each(['ru', 'de', 'en'] as const)('renders translated compact overview in %s without raw keys', locale => {
    render(ui(
      <ManagementScreen
        initial={makeList()}
        kind="SAVING"
        actions={{ load: vi.fn(), history: vi.fn(), propose: vi.fn() }}
      />,
      locale,
    ));
    expect(screen.getByRole('heading', { level: 1, name: catalogs[locale].management.savings })).toBeTruthy();
    expect(screen.getByText(catalogs[locale].management.savingExplanation)).toBeTruthy();
  });

  it('M1 resets pending when onBudgetCommitted invalidates an unresolved history request', async () => {
    const user = userEvent.setup();
    const list = makeList();
    const updated = makeList({ revision: '11', knowledgeCut: '11' });

    let resolveHistory!: (result: ProjectionResult<ManagementHistory>) => void;
    const history = vi.fn<ManagementActions['history']>()
      .mockImplementationOnce(() => new Promise(resolve => {
        resolveHistory = resolve;
      }));
    const load = vi.fn(async () => ({ ok: true as const, value: updated }));

    const source = { id: id(), version: id(), title: 'Synthetic bill', amountCents: '2500', enabled: true };
    const seed: TemplateSeed = {
      schemaVersion: 1,
      revision: '10',
      today: '2026-12-06',
      originPeriod: '2026-12',
      configs: [source],
      offers: [source],
      decisions: [],
      placement: null,
    };
    const templateActions: TemplateActions = {
      load: vi.fn(async () => ({ ok: true as const, value: wire(seed) })),
      commit: vi.fn(async () => ({ ok: true as const, value: { updateId: id(), recordedSeq: '11', aggregateRevision: '11' } })),
      status: vi.fn(async () => ({ ok: true as const, value: null })),
    };

    render(ui(
      <>
        <ManagementScreen initial={list} kind="OBLIGATION" actions={{ load, history, propose: vi.fn() }} />
        <TemplateScreen today={day('2026-12-06')} initial={{ ok: true, value: wire(seed) }} actions={templateActions} />
      </>,
    ));

    // Start unresolved history request
    await user.click(screen.getByRole('button', { name: /Rent — Details and history/i }));
    expect((screen.getByRole('button', { name: catalogs.en.management.refresh }) as HTMLButtonElement).disabled).toBe(true);

    // Background commit resolves while history is still unresolved
    await user.click(screen.getByRole('button', { name: catalogs.en.recurring.accept }));
    await user.click(screen.getByRole('button', { name: catalogs.en.recurring.confirm }));
    await act(async () => {
      await Promise.resolve();
    });

    // Expanded panel closed and pending is reset so Refresh is enabled again
    expect((screen.getByRole('button', { name: catalogs.en.management.refresh }) as HTMLButtonElement).disabled).toBe(false);
    expect(screen.getByRole('button', { name: /Rent — Details and history/i }).getAttribute('aria-expanded')).toBe('false');

    // Resolving the obsolete history request late must keep the row closed and not break state
    await act(async () => {
      resolveHistory({ ok: true, value: makeHistory('10') });
    });
    expect(screen.queryByText(/History through/)).toBeNull();
    expect((screen.getByRole('button', { name: catalogs.en.management.refresh }) as HTMLButtonElement).disabled).toBe(false);
  });

  it('M2 ignores delayed suggestRelease proposals after collapsing or switching rows', async () => {
    const user = userEvent.setup();
    const list = makeDeficitSavingList();

    let resolveProposal!: (r: Awaited<ReturnType<ManagementActions['propose']>>) => void;
    const propose = vi.fn<ManagementActions['propose']>()
      .mockImplementationOnce(() => new Promise(resolve => {
        resolveProposal = resolve;
      }))
      .mockImplementationOnce(() => new Promise(resolve => {
        resolveProposal = resolve;
      }));
    const history = vi.fn(async () => ({ ok: true as const, value: makeHistory('10') }));

    render(ui(
      <ManagementScreen
        initial={list}
        kind="SAVING"
        actions={{ load: vi.fn(), history, propose }}
      />,
    ));

    // Case 1: collapse row while proposal is pending
    await user.click(screen.getByRole('button', { name: /Laptop — Details and history/i }));
    await screen.findByText(/History through/);
    await user.click(screen.getByRole('button', { name: catalogs.en.management.considerRelease }));
    await user.click(screen.getByRole('button', { name: /Laptop — Details and history/i }));

    await act(async () => {
      resolveProposal({
        ok: true,
        value: { identityId: forecastId(21), revisionId: forecastId(121), knowledgeCut: '10', revision: '10', amount: '15000' },
      });
    });
    expect(push).not.toHaveBeenCalled();

    // Case 2: switch to Vacation while Laptop proposal is pending
    await user.click(screen.getByRole('button', { name: /Laptop — Details and history/i }));
    await screen.findByText(/History through/);
    await user.click(screen.getByRole('button', { name: catalogs.en.management.considerRelease }));
    await user.click(screen.getByRole('button', { name: /Vacation — Details and history/i }));

    await act(async () => {
      resolveProposal({
        ok: true,
        value: { identityId: forecastId(21), revisionId: forecastId(121), knowledgeCut: '10', revision: '10', amount: '15000' },
      });
    });
    expect(push).not.toHaveBeenCalled();
  });

  it('M3 keeps actions fail-closed when hasNewData=true or history pagination fails, then unlocks on retry', async () => {
    const user = userEvent.setup();
    const list = makeList();

    const history = vi.fn<ManagementActions['history']>()
      .mockResolvedValueOnce({ ok: true, value: { ...makeHistory('10'), hasNewData: true } })
      .mockResolvedValueOnce({ ok: true, value: { ...makeHistory('10'), cursor: 'page-2' } })
      .mockResolvedValueOnce({ ok: false, code: 'STORAGE_ERROR' })
      .mockResolvedValueOnce({ ok: true, value: makeHistory('10') });

    render(ui(
      <ManagementScreen
        initial={list}
        kind="OBLIGATION"
        actions={{ load: vi.fn(), history, propose: vi.fn() }}
      />,
    ));

    // Case A: matching knowledgeCut='10' but hasNewData=true -> must stay disabled
    await user.click(screen.getByRole('button', { name: /Rent — Details and history/i }));
    await screen.findByText(catalogs.en.management.newData);
    expect((screen.getByRole('button', { name: catalogs.en.budgetUpdate.action.PAID }) as HTMLButtonElement).disabled).toBe(true);

    // Case B: page 1 succeeds with cursor, page 2 fails -> detailError disables actions until retry succeeds
    await user.click(screen.getAllByRole('button', { name: /Internet — Details and history/i })[0]);
    await screen.findByText(/History through/);
    await user.click(screen.getByRole('button', { name: catalogs.en.management.historyToggle }));
    await screen.findByRole('button', { name: catalogs.en.management.more });
    expect((screen.getByRole('button', { name: catalogs.en.budgetUpdate.action.PAID }) as HTMLButtonElement).disabled).toBe(false);

    await user.click(screen.getByRole('button', { name: catalogs.en.management.more }));
    await screen.findByRole('alert');
    expect((screen.getByRole('button', { name: catalogs.en.budgetUpdate.action.PAID }) as HTMLButtonElement).disabled).toBe(true);

    await user.click(screen.getByRole('button', { name: catalogs.en.management.retry }));
    await screen.findByText(/History through/);
    expect((screen.getByRole('button', { name: catalogs.en.budgetUpdate.action.PAID }) as HTMLButtonElement).disabled).toBe(false);
  });

  it('M5 avoids repeating identical months/reserve amounts on mobile collapsed rows and omits showAllItems shortcut', () => {
    setViewport(false);
    const list = makeList();
    // Only Rent (same origin=funding 2026-12, full reserve) vs Internet (Nov -> Dec)
    render(ui(
      <ManagementScreen
        initial={list}
        kind="OBLIGATION"
        actions={{ load: vi.fn(), history: vi.fn(), propose: vi.fn() }}
      />,
    ));

    const rentRow = screen.getByRole('button', { name: /Rent — Details and history/i });
    expect(rentRow.textContent).toContain('December 2026');
    expect(rentRow.textContent).not.toContain('Orig.');
    expect(rentRow.textContent).toContain(catalogs.en.management.fullReserveShort);
    // Reserve amount €500.00 appears once as primary amount, not duplicated in a second "Reserved: €500.00" line
    expect(rentRow.textContent?.match(/€500\.00/g)).toHaveLength(1);

    // Different origin/funding still shows both months clearly
    const internetNovRow = screen.getAllByRole('button', { name: /Internet — Details and history/i })[0];
    expect(internetNovRow.textContent).toContain('November 2026');
    expect(internetNovRow.textContent).toContain('December 2026');

    // Empty active items with closed items present does not show a redundant All statuses shortcut
    const paidOnly = makeList({
      obligations: makeList().obligations.filter(item => item.status === 'PAID'),
    });
    cleanup();
    render(ui(
      <ManagementScreen
        initial={paidOnly}
        kind="OBLIGATION"
        actions={{ load: vi.fn(), history: vi.fn(), propose: vi.fn() }}
      />,
    ));
    expect(screen.getByText(catalogs.en.management.emptyFilter)).toBeTruthy();
    expect(screen.queryByRole('button', { name: catalogs.en.management.allStatuses })).toBeNull();
  });

  it('R2-M1 invalidates pending suggestRelease when filtering hides the expanded saving', async () => {
    const user = userEvent.setup();
    const list = makeDeficitSavingList();

    let resolveProposal!: (r: Awaited<ReturnType<ManagementActions['propose']>>) => void;
    const propose = vi.fn<ManagementActions['propose']>(() => new Promise(resolve => {
      resolveProposal = resolve;
    }));
    const history = vi.fn(async () => ({ ok: true as const, value: makeHistory('10') }));

    render(ui(
      <ManagementScreen
        initial={list}
        kind="SAVING"
        actions={{ load: vi.fn(), history, propose }}
      />,
    ));

    await user.click(screen.getByRole('button', { name: /Laptop — Details and history/i }));
    await screen.findByText(/History through/);
    await user.click(screen.getByRole('button', { name: catalogs.en.management.considerRelease }));
    expect(propose).toHaveBeenCalledWith(forecastId(21));

    // Filter out Laptop while propose is still pending
    await user.type(screen.getByLabelText(catalogs.en.management.search), 'Vacation');
    expect(screen.queryByText(/History through/)).toBeNull();
    expect((screen.getByRole('button', { name: catalogs.en.management.refresh }) as HTMLButtonElement).disabled).toBe(false);

    // Resolving the stale proposal must NOT navigate to /update-budget
    await act(async () => {
      resolveProposal({
        ok: true,
        value: { identityId: forecastId(21), revisionId: forecastId(121), knowledgeCut: '10', revision: '10', amount: '15000' },
      });
    });
    expect(push).not.toHaveBeenCalled();
  });
});
