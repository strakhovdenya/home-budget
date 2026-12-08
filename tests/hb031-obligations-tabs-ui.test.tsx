// @vitest-environment jsdom
import {
  act,
  cleanup,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextIntlClientProvider } from 'next-intl';
import type { ManagementHistory, ManagementList } from '@/domain/management/contracts';
import { projectAccount } from '@/domain/forecast/budget';
import { encodeProjection } from '@/domain/forecast/serialization';
import type { TemplateActions, TemplateSeed } from '@/domain/recurring/ports';
import type { CanonicalValue, CommitReceipt } from '@/domain/updates/contracts';
import {
  BudgetDraftProvider,
  BudgetSession,
  requestEntry,
  useBudgetState,
  useBudgetWorkspace,
} from '@/features/budget-updates/budget-draft-provider';
import { UpdateBudgetScreen } from '@/features/budget-updates/update-budget-screen';
import type { BudgetActions, UpdateSeed } from '@/features/budget-updates/presentation';
import { DashboardScreen } from '@/features/dashboard/dashboard-screen';
import {
  dashboardPresentation,
  parseDashboardQuery,
} from '@/features/dashboard/presentation';
import {
  ManagementScreen,
  type ManagementActions,
} from '@/features/management/management-screen';
import { ObligationsWorkspace } from '@/features/obligations/obligations-workspace';
import {
  obligationsHref,
  parseObligationsQuery,
  parseObligationsSearch,
} from '@/features/obligations/presentation';
import { TemplateScreen } from '@/features/recurring/template-screen';
import { catalogs } from '@/shared/i18n/catalogs';
import { AppThemeProvider } from '@/shared/ui/app-theme-provider';
import {
  day as forecastDay,
  id as forecastId,
  obligation as makeForecastObligation,
  period as forecastPeriod,
  state as forecastState,
  value as forecastValue,
} from './fixtures/forecast';
import { id as makeUuid } from './fixtures/checkpoints';

const routing = vi.hoisted(() => ({
  refresh: vi.fn(),
  push: vi.fn(),
}));

vi.mock('next/navigation', () => ({
  useRouter: () => routing,
}));

function setViewport(desktop: boolean) {
  window.matchMedia = vi.fn((query: string) => ({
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

function wire<T>(input: T): CanonicalValue {
  return JSON.parse(
    JSON.stringify(input, (_key, val) => (typeof val === 'bigint' ? val.toString() : val)),
  ) as CanonicalValue;
}

function ui(children: React.ReactNode, locale: keyof typeof catalogs = 'ru') {
  return (
    <NextIntlClientProvider
      locale={locale}
      messages={catalogs[locale]}
      timeZone="Europe/Berlin"
    >
      <AppThemeProvider>
        <BudgetDraftProvider>{children}</BudgetDraftProvider>
      </AppThemeProvider>
    </NextIntlClientProvider>
  );
}

function makeSixObligationsList(): ManagementList {
  const o1 = {
    ...makeForecastObligation(80000n, '2026-12', 1),
    title: 'Аренда',
    original: 80000n,
    originPeriod: forecastPeriod('2026-12'),
    dueDate: null,
    effectiveDate: forecastDay('2026-12-08'),
  };
  const o2 = {
    ...makeForecastObligation(4500n, '2026-12', 2),
    title: 'Интернет',
    original: 4500n,
    originPeriod: forecastPeriod('2026-11'),
    dueDate: forecastDay('2026-12-15'),
    effectiveDate: forecastDay('2026-12-08'),
  };
  const o3 = {
    ...makeForecastObligation(12000n, '2026-12', 3),
    title: 'Страховка',
    original: 12000n,
    isPossible: true,
    reserveFull: true,
    originPeriod: forecastPeriod('2026-12'),
    dueDate: null,
    effectiveDate: forecastDay('2026-12-08'),
  };
  const o4 = {
    ...makeForecastObligation(10000n, '2026-12', 4),
    title: 'Ремонт',
    original: 10000n,
    isPossible: true,
    reserveFull: false,
    originPeriod: forecastPeriod('2026-12'),
    dueDate: null,
    effectiveDate: forecastDay('2026-12-08'),
  };
  const o5 = {
    ...makeForecastObligation(0n, '2026-11', 5),
    title: 'Связь',
    original: 2000n,
    status: 'PAID' as const,
    isPossible: false,
    reserveFull: false,
    originPeriod: forecastPeriod('2026-11'),
    dueDate: null,
    effectiveDate: forecastDay('2026-11-20'),
  };
  const o6 = {
    ...makeForecastObligation(2500n, '2026-10', 6),
    title: 'Спортзал',
    original: 2500n,
    status: 'CANCELLED' as const,
    isPossible: false,
    reserveFull: false,
    originPeriod: forecastPeriod('2026-10'),
    dueDate: null,
    effectiveDate: forecastDay('2026-10-15'),
  };

  const baseState = forecastState(
    150000n,
    { '2026-12': 150000n },
    [o1, o2, o3, o4, o5, o6],
    [],
  );
  const snapshot = {
    ...baseState,
    checkpoint: {
      ...baseState.checkpoint,
      observedDate: forecastDay('2026-12-08'),
    },
    allocationEffectiveDate: forecastDay('2026-12-08'),
    provenance: {
      ...baseState.provenance,
      historicalThroughDate: forecastDay('2026-12-08'),
    },
  };
  const projection = forecastValue(
    encodeProjection(forecastValue(projectAccount(snapshot, forecastDay('2026-12-08')))),
  );

  return {
    scopeKey: 'owner-1:acc-1',
    revision: '5',
    knowledgeCut: '5',
    today: '2026-12-08',
    obligations: [
      {
        identityId: forecastId(1),
        revisionId: forecastId(101),
        title: 'Аренда',
        original: '80000',
        outstanding: '80000',
        status: 'UNPAID',
        isPossible: false,
        reserveFull: true,
        dueDate: null,
        originPeriod: '2026-12',
        fundingPeriod: '2026-12',
      },
      {
        identityId: forecastId(2),
        revisionId: forecastId(102),
        title: 'Интернет',
        original: '4500',
        outstanding: '4500',
        status: 'UNPAID',
        isPossible: false,
        reserveFull: true,
        dueDate: '2026-12-15',
        originPeriod: '2026-11',
        fundingPeriod: '2026-12',
      },
      {
        identityId: forecastId(3),
        revisionId: forecastId(103),
        title: 'Страховка',
        original: '12000',
        outstanding: '12000',
        status: 'UNPAID',
        isPossible: true,
        reserveFull: true,
        dueDate: null,
        originPeriod: '2026-12',
        fundingPeriod: '2026-12',
      },
      {
        identityId: forecastId(4),
        revisionId: forecastId(104),
        title: 'Ремонт',
        original: '10000',
        outstanding: '10000',
        status: 'UNPAID',
        isPossible: true,
        reserveFull: false,
        dueDate: null,
        originPeriod: '2026-12',
        fundingPeriod: '2026-12',
      },
      {
        identityId: forecastId(5),
        revisionId: forecastId(105),
        title: 'Связь',
        original: '2000',
        outstanding: '0',
        status: 'PAID',
        isPossible: false,
        reserveFull: false,
        dueDate: null,
        originPeriod: '2026-11',
        fundingPeriod: '2026-11',
      },
      {
        identityId: forecastId(6),
        revisionId: forecastId(106),
        title: 'Спортзал',
        original: '2500',
        outstanding: '2500',
        status: 'CANCELLED',
        isPossible: false,
        reserveFull: false,
        dueDate: null,
        originPeriod: '2026-10',
        fundingPeriod: '2026-10',
      },
    ],
    savings: [],
    projection,
  } as unknown as ManagementList;
}

function makeSimpleList(reservedCents: bigint, revision: string): ManagementList {
  const obligations = [];
  if (reservedCents > 0n) {
    obligations.push({
      ...makeForecastObligation(reservedCents, '2026-12', 10),
      title: 'Интернет',
      original: reservedCents,
      originPeriod: forecastPeriod('2026-11'),
      dueDate: null,
      effectiveDate: forecastDay('2026-12-08'),
    });
  }
  const baseState = forecastState(100000n, { '2026-12': 100000n }, obligations, []);
  const snapshot = {
    ...baseState,
    checkpoint: {
      ...baseState.checkpoint,
      observedDate: forecastDay('2026-12-08'),
    },
    allocationEffectiveDate: forecastDay('2026-12-08'),
    provenance: {
      ...baseState.provenance,
      historicalThroughDate: forecastDay('2026-12-08'),
    },
  };
  const projection = forecastValue(
    encodeProjection(forecastValue(projectAccount(snapshot, forecastDay('2026-12-08')))),
  );

  return {
    scopeKey: 'owner-1:acc-1',
    revision,
    knowledgeCut: revision,
    today: '2026-12-08',
    obligations: obligations.map((item) => ({
      identityId: item.identityId,
      revisionId: item.revisionId,
      title: item.title,
      original: item.original.toString(),
      outstanding: item.outstanding.toString(),
      status: item.status,
      isPossible: item.isPossible,
      reserveFull: item.reserveFull,
      dueDate: null,
      originPeriod: '2026-11',
      fundingPeriod: '2026-12',
    })),
    savings: [],
    projection,
  } as unknown as ManagementList;
}

function makeHistory(
  knowledgeCut = '5',
  cursor: string | null = null,
): ManagementHistory {
  return {
    through: '2026-12-08',
    knowledgeCut,
    hasNewData: false,
    cursor,
    entries: [
      {
        id: forecastId(201),
        action: 'CREATE',
        effectiveDate: '2026-12-01',
        recordedAt: '2026-12-01T10:00:00.000Z',
        originPeriod: '2026-12',
        fundingPeriod: '2026-12',
        beforeFundingPeriod: null,
        supersededBy: null,
        supersedesId: null,
        previousRevisionId: null,
        positionId: forecastId(202),
        recordedSeq: '5',
        confirmedAt: '2026-12-01T10:00:00.000Z',
        actorId: forecastId(203),
        reason: 'Synthetic creation',
        before: null,
        after: {
          title: 'Аренда',
          status: 'UNPAID',
          originalCents: '80000',
          outstandingCents: '80000',
          reserveFull: true,
          isPossible: false,
        },
        payment: null,
        increase: null,
        released: null,
        bankDate: null,
        fundingProof: null,
      },
    ],
  } as unknown as ManagementHistory;
}

function makeSeed(overrides?: Partial<TemplateSeed>): TemplateSeed {
  const internetId = makeUuid();
  const kindergartenId = makeUuid();
  const mobileId = makeUuid();
  const internet = {
    id: internetId,
    version: makeUuid(),
    title: 'Интернет',
    amountCents: '4500',
    enabled: true,
  };
  const kindergarten = {
    id: kindergartenId,
    version: makeUuid(),
    title: 'Садик',
    amountCents: '5000',
    enabled: true,
  };
  const mobile = {
    id: mobileId,
    version: makeUuid(),
    title: 'Текущая связь',
    amountCents: '1500',
    enabled: true,
  };

  return {
    schemaVersion: 1,
    revision: '5',
    today: '2026-12-08',
    originPeriod: '2026-12',
    configs: [internet, kindergarten, mobile],
    offers: [internet, kindergarten],
    decisions: [
      {
        title: 'Мобильная связь',
        input: {
          action: 'DECLINE',
          templateId: mobileId,
          originPeriod: '2026-12',
        },
        receipt: {
          updateId: makeUuid(),
          recordedSeq: '4',
          aggregateRevision: '4',
        },
      },
    ],
    placement: null,
    ...overrides,
  };
}

function makeTemplateActions(seed: TemplateSeed): TemplateActions {
  const receipt: CommitReceipt = {
    updateId: makeUuid(),
    recordedSeq: '6',
    aggregateRevision: '6',
  };
  return {
    load: vi.fn(async () => ({
      ok: true as const,
      value: wire({ ...seed, revision: '6' }),
    })),
    commit: vi.fn(async () => ({ ok: true as const, value: receipt })),
    status: vi.fn(async () => ({ ok: true as const, value: null })),
  };
}

describe('HB-031 Obligations workspace tabs, UX and invariants', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    setViewport(false);
    localStorage.clear();
    sessionStorage.clear();
    window.history.replaceState(null, '', '/obligations');
  });

  afterEach(() => {
    cleanup();
  });

  it('HB31-S01 enforces strict query parsing, tab pushState without DB calls, legacy hash fallback, and server error/NO_ACCOUNT boundaries', async () => {
    expect(parseObligationsQuery({})).toEqual({
      ok: true,
      value: { period: null, tab: 'obligations' },
    });
    expect(parseObligationsQuery({ tab: 'to-add' })).toEqual({
      ok: true,
      value: { period: null, tab: 'to-add' },
    });
    expect(parseObligationsQuery({ tab: 'templates', period: '2027-01' })).toEqual({
      ok: true,
      value: { period: '2027-01', tab: 'templates' },
    });
    expect(parseObligationsQuery({ tab: 'invalid' })).toEqual({ ok: false });
    expect(parseObligationsQuery({ period: '2026-13' })).toEqual({ ok: false });
    expect(parseObligationsQuery({ tab: 'to-add', owner: 'forged' })).toEqual({
      ok: false,
    });
    expect(parseObligationsQuery({ tab: ['to-add', 'templates'] })).toEqual({
      ok: false,
    });
    expect(parseObligationsSearch('?tab=to-add&tab=templates')).toEqual({
      ok: false,
    });
    expect(parseDashboardQuery({ period: '2027-01', tab: 'to-add' })).toEqual({
      ok: false,
    });

    expect(obligationsHref('obligations', null)).toBe('/obligations');
    expect(obligationsHref('obligations', '2027-01')).toBe('/obligations?period=2027-01');
    expect(obligationsHref('to-add', null)).toBe('/obligations?tab=to-add');
    expect(obligationsHref('to-add', '2027-01')).toBe(
      '/obligations?tab=to-add&period=2027-01',
    );
    expect(obligationsHref('templates', '2027-01')).toBe(
      '/obligations?tab=templates&period=2027-01',
    );
    expect(() => obligationsHref('to-add', '2026-13')).toThrow('INVALID_PERIOD');

    const user = userEvent.setup();
    const list = makeSimpleList(4500n, '5');
    const seed = makeSeed({ originPeriod: '2027-01' });
    const mgmtActions: ManagementActions = {
      load: vi.fn(async () => ({ ok: true as const, value: list })),
      history: vi.fn(async () => ({ ok: true as const, value: makeHistory('5') })),
      propose: vi.fn(),
    };
    const tmplActions = makeTemplateActions(seed);

    window.history.replaceState(null, '', '/obligations?period=2027-01');
    const rendered = render(
      ui(
        <ObligationsWorkspace
          key="owner-1:acc-1"
          initialTab="obligations"
          initialPeriod={'2027-01' as never}
          requestedPeriod="2027-01"
          today="2026-12-08"
          scopeKey="owner-1:acc-1"
          managementInitial={list}
          managementActions={mgmtActions}
          templateInitial={{ ok: true, value: wire(seed) }}
          templateActions={tmplActions}
        />,
      ),
    );

    const tabs = catalogs.ru.obligationsTabs;
    expect(
      screen.getByRole('tab', { name: tabs.obligations }).getAttribute('aria-selected'),
    ).toBe('true');

    await user.click(screen.getByRole('tab', { name: tabs.toAdd }));
    expect(window.location.pathname + window.location.search).toBe(
      '/obligations?tab=to-add&period=2027-01',
    );
    expect(screen.getByText(/К добавлению за январь 2027/i)).toBeTruthy();

    await user.click(screen.getByRole('tab', { name: tabs.templates }));
    expect(window.location.pathname + window.location.search).toBe(
      '/obligations?tab=templates&period=2027-01',
    );

    window.history.replaceState(null, '', '/obligations?tab=to-add&period=2027-01');
    act(() => {
      window.dispatchEvent(new PopStateEvent('popstate'));
    });
    expect(
      screen.getByRole('tab', { name: tabs.toAdd }).getAttribute('aria-selected'),
    ).toBe('true');

    expect(mgmtActions.load).not.toHaveBeenCalled();
    expect(tmplActions.load).not.toHaveBeenCalled();
    expect(localStorage.length).toBe(0);
    expect(sessionStorage.length).toBe(0);
    rendered.unmount();

    // Legacy #monthly-offers activates To add on mount
    window.history.replaceState(null, '', '/obligations#monthly-offers');
    render(
      ui(
        <ObligationsWorkspace
          key="owner-1:acc-1"
          initialTab="obligations"
          initialPeriod={null}
          requestedPeriod="2026-12"
          today="2026-12-08"
          scopeKey="owner-1:acc-1"
          managementInitial={list}
          managementActions={mgmtActions}
          templateInitial={{ ok: true, value: wire(makeSeed()) }}
          templateActions={tmplActions}
        />,
      ),
    );
    await waitFor(() => {
      expect(
        screen.getByRole('tab', { name: tabs.toAdd }).getAttribute('aria-selected'),
      ).toBe('true');
    });
    expect(window.location.pathname + window.location.search + window.location.hash).toBe(
      '/obligations?tab=to-add',
    );
  });

  it('HB31-S01 server ObligationsPage rejects invalid query without loadTemplates and keeps management error fallback embedded', async () => {
    vi.resetModules();
    const managementList = vi.fn();
    const resolveDashboardAccount = vi.fn();
    const loadTemplates = vi.fn();

    vi.doMock('@/app/require-page-owner', () => ({
      requirePageOwner: vi.fn(async () => ({ id: 'owner-1', email: 'owner@example.test' })),
    }));
    vi.doMock('@/app/dashboard-account-boundary', () => ({
      resolveDashboardAccount,
    }));
    vi.doMock('@/app/management-boundary', () => ({
      management: { list: managementList },
    }));
    vi.doMock('@/app/obligations/template-actions', () => ({
      loadTemplates,
      confirmTemplateCommand: vi.fn(),
      templateCommandStatus: vi.fn(),
    }));
    vi.doMock('@/app/obligations/actions', () => ({
      loadManagement: vi.fn(),
      loadManagementHistory: vi.fn(),
      proposeRelease: vi.fn(),
    }));
    vi.doMock('next-intl/server', () => ({
      getTranslations: vi.fn(async () => (key: string) => key),
    }));

    const { default: ObligationsPage } = await import('@/app/obligations/page');

    // Invalid query fails closed without loadTemplates
    resolveDashboardAccount.mockResolvedValueOnce({ kind: 'ACCOUNT', accountId: 'acc-1' });
    const invalidTree = await ObligationsPage({
      searchParams: Promise.resolve({ tab: 'invalid' }),
    });
    expect(invalidTree).toBeTruthy();
    expect(loadTemplates).not.toHaveBeenCalled();

    // Foreign query key fails closed without loadTemplates
    resolveDashboardAccount.mockResolvedValueOnce({ kind: 'ACCOUNT', accountId: 'acc-1' });
    await ObligationsPage({
      searchParams: Promise.resolve({ tab: 'to-add', owner: 'forged' }),
    });
    expect(loadTemplates).not.toHaveBeenCalled();

    // management.list STORAGE_ERROR keeps embedded ManagementPage fallback and usable templates
    resolveDashboardAccount.mockResolvedValueOnce({ kind: 'ACCOUNT', accountId: 'acc-1' });
    managementList.mockResolvedValueOnce({ ok: false, code: 'STORAGE_ERROR' });
    loadTemplates.mockResolvedValueOnce({ ok: true, value: wire(makeSeed()) });
    const errTree = (await ObligationsPage({
      searchParams: Promise.resolve({}),
    })) as {
      key: string;
      props: {
        managementInitial: unknown;
        managementFallback: { props: { embedded?: boolean } };
        templateInitial: { ok: boolean };
      };
    };
    expect(errTree.key).toBe('owner-1:acc-1');
    expect(errTree.props.managementInitial).toBeNull();
    expect(errTree.props.managementFallback.props.embedded).toBe(true);
    expect(errTree.props.templateInitial.ok).toBe(true);

    // NO_ACCOUNT calls neither management.list nor loadTemplates
    resolveDashboardAccount.mockResolvedValueOnce({ kind: 'NO_ACCOUNT' });
    await ObligationsPage({ searchParams: Promise.resolve({}) });
    expect(managementList).toHaveBeenCalledTimes(1);
    expect(loadTemplates).toHaveBeenCalledTimes(1);
    vi.resetModules();
  });

  it('HB31-S02 preserves 4-state obligation card semantics, search clear, inline loading, action order, plain history toggle, and dialog deactivation without losing draft', async () => {
    const user = userEvent.setup();
    const list = makeSixObligationsList();
    let resolveHistory!: (r: Awaited<ReturnType<ManagementActions['history']>>) => void;
    const historyMock = vi.fn<ManagementActions['history']>(
      () =>
        new Promise((resolve) => {
          resolveHistory = resolve;
        }),
    );

    setViewport(false);
    const view = render(
      ui(
        <ManagementScreen
          initial={list}
          kind="OBLIGATION"
          showHeading={false}
          actions={{ load: vi.fn(), history: historyMock, propose: vi.fn() }}
        />,
      ),
    );

    // Exact safeDailyLimit = floor(53500 / 24) = 2229 -> 22,29 €
    expect(screen.getByText(/22,29/)).toBeTruthy();

    // 4-state mobile card semantics under default UNPAID filter
    const rentRow = screen.getByRole('button', { name: /Аренда — Детали и история/i });
    expect(rentRow.textContent).toContain('декабрь 2026');
    expect(rentRow.textContent).toContain(catalogs.ru.management.fullReserveShort);
    expect(rentRow.textContent).not.toContain(catalogs.ru.budgetUpdate.status.UNPAID);

    const internetRow = screen.getByRole('button', {
      name: /Интернет — Детали и история/i,
    });
    expect(internetRow.textContent).toContain(catalogs.ru.management.originShort);
    expect(internetRow.textContent).toContain(catalogs.ru.management.fundingShort);
    expect(internetRow.textContent).toContain(catalogs.ru.management.fullReserveShort);
    expect(internetRow.textContent).toContain('15 декабря 2026');

    const insuranceRow = screen.getByRole('button', {
      name: /Страховка — Детали и история/i,
    });
    expect(insuranceRow.textContent).toContain(catalogs.ru.budgetUpdate.possible);
    expect(insuranceRow.textContent).toContain(catalogs.ru.management.selectedReserve);
    expect(insuranceRow.textContent).not.toContain(catalogs.ru.management.noReserve);

    const repairRow = screen.getByRole('button', { name: /Ремонт — Детали и история/i });
    expect(repairRow.textContent).toContain(catalogs.ru.budgetUpdate.possible);
    expect(repairRow.textContent).toContain(catalogs.ru.management.noReserve);

    // Search clear button × + mobile quick reset while filters panel is collapsed
    const searchInput = screen.getByLabelText(catalogs.ru.management.search);
    await user.type(searchInput, 'Инт');
    expect(screen.getByRole('button', { name: catalogs.ru.management.clearFilters })).toBeTruthy();
    await user.click(screen.getByRole('button', { name: catalogs.ru.management.clearSearch }));
    expect((searchInput as HTMLInputElement).value).toBe('');

    // Switch to All statuses -> PAID and CANCELLED show explicit status + Not reserved
    await user.click(
      screen.getByRole('button', { name: new RegExp(catalogs.ru.management.filtersAndSort) }),
    );
    await user.click(screen.getByRole('combobox', { name: catalogs.ru.management.status }));
    await user.click(
      screen.getByRole('option', { name: catalogs.ru.management.allStatuses }),
    );
    const phoneRow = screen.getByRole('button', { name: /Связь — Детали и история/i });
    expect(phoneRow.textContent).toContain(catalogs.ru.budgetUpdate.status.PAID);
    expect(phoneRow.textContent).toContain(catalogs.ru.management.noReserve);
    const gymRow = screen.getByRole('button', { name: /Спортзал — Детали и история/i });
    expect(gymRow.textContent).toContain(catalogs.ru.budgetUpdate.status.CANCELLED);
    expect(gymRow.textContent).toContain(catalogs.ru.management.noReserve);
    expect(screen.getByText(/Неоплачено при отмене.*25,00/)).toBeTruthy();

    // Expand O1: inline loading + disabled actions -> then priority order + plain history toggle
    await user.click(
      screen.getByRole('button', { name: /Аренда — Детали и история/i }),
    );
    expect(
      (
        screen.getByRole('button', {
          name: catalogs.ru.budgetUpdate.action.PAID,
        }) as HTMLButtonElement
      ).disabled,
    ).toBe(true);
    expect(screen.getAllByText(catalogs.ru.management.loading).length).toBeGreaterThan(0);

    await act(async () => {
      resolveHistory({ ok: true, value: makeHistory('5', 'next-cursor') });
    });

    const paidBtn = screen.getByRole('button', {
      name: catalogs.ru.budgetUpdate.action.PAID,
    });
    const partialBtn = screen.getByRole('button', {
      name: catalogs.ru.budgetUpdate.action.PARTIAL_SETTLEMENT,
    });
    const amendBtn = screen.getByRole('button', {
      name: catalogs.ru.budgetUpdate.action.AMEND,
    });
    const cancelBtn = screen.getByRole('button', {
      name: catalogs.ru.budgetUpdate.action.CANCELLED,
    });
    expect(
      Boolean(paidBtn.compareDocumentPosition(partialBtn) & Node.DOCUMENT_POSITION_FOLLOWING),
    ).toBe(true);
    expect(
      Boolean(partialBtn.compareDocumentPosition(amendBtn) & Node.DOCUMENT_POSITION_FOLLOWING),
    ).toBe(true);
    expect(
      Boolean(amendBtn.compareDocumentPosition(cancelBtn) & Node.DOCUMENT_POSITION_FOLLOWING),
    ).toBe(true);

    // historyCut visible immediately; revisions & "more" hidden behind plain "История изменений"
    expect(screen.getByText(/История по/)).toBeTruthy();
    const toggleBtn = screen.getByRole('button', {
      name: catalogs.ru.management.historyToggle,
    });
    expect(toggleBtn.textContent).toBe(catalogs.ru.management.historyToggle);
    expect(screen.queryByRole('button', { name: catalogs.ru.management.more })).toBeNull();

    await user.click(toggleBtn);
    expect(screen.getByRole('button', { name: catalogs.ru.management.more })).toBeTruthy();
    view.unmount();

    // Desktop clickable title expands row
    setViewport(true);
    const desktopHistory = vi.fn(async () => ({ ok: true as const, value: makeHistory('5') }));
    render(
      ui(
        <ManagementScreen
          initial={list}
          kind="OBLIGATION"
          showHeading={false}
          actions={{ load: vi.fn(), history: desktopHistory, propose: vi.fn() }}
        />,
      ),
    );
    await user.click(screen.getByRole('button', { name: 'Аренда' }));
    expect(await screen.findByText(/История по/)).toBeTruthy();
    expect(desktopHistory).toHaveBeenCalledTimes(1);
    cleanup();

    // Local <Dialog> closes on tab deactivation without clearing BudgetDraftProvider dirty state
    function MarkDirty() {
      useBudgetState('dirty', true);
      return null;
    }

    function DirtyDraftHarness() {
      const store = useBudgetWorkspace('owner-1:acc-1');
      return (
        <>
          <BudgetSession store={store}>
            <MarkDirty />
          </BudgetSession>
          <ObligationsWorkspace
            key="owner-1:acc-1"
            initialTab="obligations"
            initialPeriod={null}
            requestedPeriod="2026-12"
            today="2026-12-08"
            scopeKey="owner-1:acc-1"
            managementInitial={list}
            managementActions={{ load: vi.fn(), history: desktopHistory, propose: vi.fn() }}
            templateInitial={{ ok: true, value: wire(makeSeed()) }}
            templateActions={makeTemplateActions(makeSeed())}
          />
        </>
      );
    }

    let capturedStore: ReturnType<typeof useBudgetWorkspace> | null = null;
    function StoreInspector() {
      capturedStore = useBudgetWorkspace('owner-1:acc-1');
      return null;
    }

    window.history.replaceState(null, '', '/obligations');
    render(
      ui(
        <>
          <StoreInspector />
          <DirtyDraftHarness />
        </>,
      ),
    );
    await user.click(screen.getByRole('button', { name: catalogs.ru.management.create }));
    expect(await screen.findByRole('dialog')).toBeTruthy();

    // External popstate switches away from tab 1 -> local Dialog closes, draft stays dirty!
    window.history.replaceState(null, '', '/obligations?tab=to-add');
    act(() => {
      window.dispatchEvent(new PopStateEvent('popstate'));
    });
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    expect(
      requestEntry(capturedStore!, {
        kind: 'OBLIGATION',
        identityId: null,
        revisionId: null,
        action: 'CREATE',
      }),
    ).toBe('DIRTY');
  });

  it('HB31-S03 supports on-demand pencil edit, local Later restore, COMMIT revision freshness floor across periods, and historical decisions', async () => {
    const user = userEvent.setup();
    const seed = makeSeed();
    const mgmtList5 = makeSimpleList(4500n, '5');
    const mgmtList6 = makeSimpleList(9500n, '6');

    const mgmtActions: ManagementActions = {
      load: vi.fn(async () => ({ ok: true as const, value: mgmtList6 })),
      history: vi.fn(async () => ({ ok: true as const, value: makeHistory('5') })),
      propose: vi.fn(),
    };
    const tmplActions: TemplateActions = {
      load: vi.fn(async () => ({
        ok: true as const,
        value: wire({
          ...seed,
          revision: '6',
          offers: [seed.offers[1]],
        }),
      })),
      commit: vi.fn(async () => ({
        ok: true as const,
        value: { updateId: makeUuid(), recordedSeq: '6', aggregateRevision: '6' },
      })),
      status: vi.fn(async () => ({ ok: true as const, value: null })),
    };

    const activeObligations = {
      scopeKey: 'owner-1:acc-1',
      revision: '5',
      items: [
        {
          obligationId: forecastId(10),
          title: 'Интернет',
          originPeriod: '2026-11',
          fundingPeriod: '2026-12',
          outstanding: '4500',
        },
      ],
    };

    render(
      ui(
        <ObligationsWorkspace
          key="owner-1:acc-1"
          initialTab="to-add"
          initialPeriod={null}
          requestedPeriod="2026-12"
          today="2026-12-08"
          scopeKey="owner-1:acc-1"
          managementInitial={mgmtList5}
          managementActions={mgmtActions}
          templateInitial={{ ok: true, value: wire(seed) }}
          templateActions={tmplActions}
          activeObligations={activeObligations}
        />,
      ),
    );

    // Picker collapsed by default, static amounts, fail-closed activeDebtNotice visible
    expect(screen.queryByRole('combobox', { name: catalogs.ru.periodNavigation.month })).toBeNull();
    expect(screen.getByText(/Уже есть активный счёт «Интернет»/)).toBeTruthy();

    // Hide both via Later, then restore with 0 DB calls
    const laterButtons = screen.getAllByRole('button', { name: catalogs.ru.recurring.later });
    await user.click(laterButtons[0]);
    await user.click(screen.getByRole('button', { name: catalogs.ru.recurring.later }));
    expect(screen.getByText('Скрыто на потом: 2')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: catalogs.ru.recurring.showHidden }));
    expect(tmplActions.load).not.toHaveBeenCalled();

    // Edit amount on T1 -> Add -> Confirm -> updates mounted ManagementScreen safeDaily to 37,70 €
    const editBtns = screen.getAllByRole('button', { name: catalogs.ru.recurring.editAmount });
    await user.click(editBtns[0]);
    const amountField = screen.getByRole('textbox', { name: catalogs.ru.recurring.amount });
    await user.clear(amountField);
    await user.type(amountField, '50,00');
    await user.click(screen.getAllByRole('button', { name: catalogs.ru.recurring.accept })[0]);
    expect(tmplActions.commit).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: catalogs.ru.recurring.confirm }));
    await waitFor(() => {
      expect(mgmtActions.load).toHaveBeenCalledTimes(1);
    });
    expect(tmplActions.commit).toHaveBeenCalledTimes(1);
    expect(vi.mocked(tmplActions.commit).mock.calls[0][0]).toMatchObject({
      payload: {
        action: 'ACCEPT',
        originPeriod: '2026-12',
        fundingPeriod: '2026-12',
        amountCents: '5000',
      },
    });
    // Switch to Obligations tab -> check safeDailyLimit = floor(90500 / 24) = 3770 -> 37,70 €
    await user.click(screen.getByRole('tab', { name: catalogs.ru.obligationsTabs.obligations }));
    expect(screen.getByText(/37,70/)).toBeTruthy();
    cleanup();

    // Branch 3 (R2-M2): post-commit load fails -> stale other-period initial & stale reload rejected; fresh rev >= 6n unlocks
    const seedStale = makeSeed();
    const loadMock = vi
      .fn<TemplateActions['load']>()
      .mockResolvedValueOnce({ ok: false, code: 'STORAGE_ERROR' })
      .mockResolvedValueOnce({
        ok: true,
        value: wire({ ...seedStale, originPeriod: '2026-11', revision: '5' }),
      })
      .mockResolvedValueOnce({
        ok: true,
        value: wire({ ...seedStale, originPeriod: '2026-11', revision: '6', offers: [] }),
      });
    const commitMock = vi.fn<TemplateActions['commit']>(async () => ({
      ok: true as const,
      value: { updateId: makeUuid(), recordedSeq: '6', aggregateRevision: '6' },
    }));
    const branchActions: TemplateActions = {
      load: loadMock,
      commit: commitMock,
      status: vi.fn(async () => ({ ok: true as const, value: null })),
    };

    const rendered = render(
      ui(
        <TemplateScreen
          today="2026-12-08"
          targetPeriod="2026-12"
          activePanel="to-add"
          initial={{ ok: true, value: wire(seedStale) }}
          actions={branchActions}
        />,
      ),
    );
    await user.click(screen.getAllByRole('button', { name: catalogs.ru.recurring.accept })[0]);
    await user.click(screen.getByRole('button', { name: catalogs.ru.recurring.confirm }));

    // Green saved banner preserved + error alert shown + actions disabled + NO retry of commit
    expect(await screen.findByText(/Интернет — добавлен за/i)).toBeTruthy();
    expect(screen.getByRole('alert')).toBeTruthy();
    expect(commitMock).toHaveBeenCalledTimes(1);
    expect(
      (
        screen.getAllByRole('button', {
          name: catalogs.ru.recurring.accept,
        })[0] as HTMLButtonElement
      ).disabled,
    ).toBe(true);

    // Incoming stale initial for DIFFERENT period 2026-11 with revision 5 (< 6) MUST NOT unlock or replace seed
    const staleNov = { ...seedStale, originPeriod: '2026-11', revision: '5' };
    rendered.rerender(
      ui(
        <TemplateScreen
          today="2026-12-08"
          targetPeriod="2026-11"
          activePanel="to-add"
          initial={{ ok: true, value: wire(staleNov) }}
          actions={branchActions}
        />,
      ),
    );
    expect(
      (
        screen.getAllByRole('button', {
          name: catalogs.ru.recurring.accept,
        })[0] as HTMLButtonElement
      ).disabled,
    ).toBe(true);
    expect(screen.getByText(/К добавлению за декабрь 2026/i)).toBeTruthy();

    // Manual reload returning revision 5 MUST NOT unlock
    await user.click(screen.getByRole('button', { name: catalogs.ru.recurring.load }));
    expect(
      (
        screen.getAllByRole('button', {
          name: catalogs.ru.recurring.accept,
        })[0] as HTMLButtonElement
      ).disabled,
    ).toBe(true);

    // Manual reload returning revision 6 for targetPeriod 2026-11 unlocks and auto-expands historical decisions
    await user.click(screen.getByRole('button', { name: catalogs.ru.recurring.load }));
    await waitFor(() => {
      expect(screen.getByText(/К добавлению за ноябрь 2026/i)).toBeTruthy();
    });
    expect(screen.getByText(/Мобильная связь/)).toBeTruthy();
    expect(screen.queryByText(/Текущая связь/)).toBeNull();
  });

  it('HB31-S04 sorts templates enabled-first alphabetically, syncs single TemplateScreen to To add, and restores cancel focus properly', async () => {
    const user = userEvent.setup();
    const disabledId = makeUuid();
    const electricId = makeUuid();
    const internetId = makeUuid();
    const waterId = makeUuid();

    const baseSeed: TemplateSeed = {
      schemaVersion: 1,
      revision: '5',
      today: '2026-12-08',
      originPeriod: '2026-12',
      configs: [
        {
          id: disabledId,
          version: makeUuid(),
          title: 'Абонемент',
          amountCents: '3000',
          enabled: false,
        },
        {
          id: electricId,
          version: makeUuid(),
          title: 'Электричество',
          amountCents: '6500',
          enabled: true,
        },
        {
          id: internetId,
          version: makeUuid(),
          title: 'Интернет',
          amountCents: '4500',
          enabled: true,
        },
      ],
      offers: [
        {
          id: internetId,
          version: makeUuid(),
          title: 'Интернет',
          amountCents: '4500',
          enabled: true,
        },
      ],
      decisions: [],
      placement: null,
    };

    const waterTemplate = {
      id: waterId,
      version: makeUuid(),
      title: 'Вода',
      amountCents: '2500',
      enabled: true,
    };

    const loadMock = vi.fn<TemplateActions['load']>().mockResolvedValueOnce({
      ok: true,
      value: wire({
        ...baseSeed,
        revision: '6',
        configs: [...baseSeed.configs, waterTemplate],
        offers: [...baseSeed.offers, waterTemplate],
      }),
    });
    const commitMock = vi.fn<TemplateActions['commit']>(async () => ({
      ok: true as const,
      value: { updateId: makeUuid(), recordedSeq: '6', aggregateRevision: '6' },
    }));

    render(
      ui(
        <ObligationsWorkspace
          key="owner-1:acc-1"
          initialTab="templates"
          initialPeriod={null}
          requestedPeriod="2026-12"
          today="2026-12-08"
          scopeKey="owner-1:acc-1"
          managementInitial={makeSimpleList(0n, '5')}
          managementActions={{
            load: vi.fn(async () => ({ ok: true as const, value: makeSimpleList(0n, '6') })),
            history: vi.fn(),
            propose: vi.fn(),
          }}
          templateInitial={{ ok: true, value: wire(baseSeed) }}
          templateActions={{ load: loadMock, commit: commitMock, status: vi.fn() }}
        />,
      ),
    );

    // Form collapsed by default
    expect(screen.queryByLabelText(catalogs.ru.recurring.name)).toBeNull();

    // Deterministic order: Интернет, Электричество, Абонемент
    const bodyText = document.body.textContent ?? '';
    expect(bodyText.indexOf('Интернет')).toBeLessThan(bodyText.indexOf('Электричество'));
    expect(bodyText.indexOf('Электричество')).toBeLessThan(bodyText.indexOf('Абонемент'));

    // Create "Вода" -> confirm -> immediately visible in "К добавлению" with 0 extra load calls
    await user.click(screen.getByRole('button', { name: catalogs.ru.recurring.addTemplate }));
    await user.type(screen.getByLabelText(/Название обязательства/), 'Вода');
    await user.type(screen.getByLabelText(/Сумма/), '25,00');
    await user.click(screen.getByRole('button', { name: catalogs.ru.recurring.reviewConfig }));
    await user.click(screen.getByRole('button', { name: catalogs.ru.recurring.confirm }));

    await waitFor(() => {
      expect(loadMock).toHaveBeenCalledTimes(1);
    });
    await user.click(screen.getByRole('tab', { name: catalogs.ru.obligationsTabs.toAdd }));
    expect(screen.getByText('Вода')).toBeTruthy();
    expect(loadMock).toHaveBeenCalledTimes(1);

    // Focus check on Templates: Edit (form open) -> Review -> Cancel focuses titleInput
    await user.click(screen.getByRole('tab', { name: catalogs.ru.obligationsTabs.templates }));
    const editButtons = screen.getAllByRole('button', { name: catalogs.ru.recurring.edit });
    await user.click(editButtons[0]);
    await user.click(screen.getByRole('button', { name: catalogs.ru.recurring.reviewConfig }));
    await user.click(screen.getByRole('button', { name: catalogs.ru.recurring.cancel }));
    expect(document.activeElement).toBe(screen.getByLabelText(/Название обязательства/));

    // Close form, then row Disable (form closed) -> Cancel focuses Templates panel (not body!)
    await user.click(screen.getByRole('button', { name: catalogs.ru.recurring.cancelEdit }));
    const disableButtons = screen.getAllByRole('button', {
      name: catalogs.ru.recurring.disable,
    });
    await user.click(disableButtons[0]);
    await user.click(screen.getByRole('button', { name: catalogs.ru.recurring.cancel }));
    expect(document.activeElement).not.toBe(document.body);
    expect(document.activeElement?.getAttribute('tabindex')).toBe('-1');
  });

  it('HB31-S05 guards in-flight commit and UNKNOWN across popstate/Back-Forward and uses live targetPeriodRef + confirmedRevision', async () => {
    const user = userEvent.setup();
    const decSeed = makeSeed({ originPeriod: '2026-12', revision: '5' });
    const staleNovSeed = { ...decSeed, originPeriod: '2026-11', revision: '5' };
    const freshNovSeed = { ...decSeed, originPeriod: '2026-11', revision: '6', offers: [] };

    // Branch I: Back/Forward while commit is in flight
    let resolveCommit!: (r: Awaited<ReturnType<TemplateActions['commit']>>) => void;
    const commitInFlight = vi.fn<TemplateActions['commit']>(
      () =>
        new Promise((resolve) => {
          resolveCommit = resolve;
        }),
    );
    const loadBranch1 = vi
      .fn<TemplateActions['load']>()
      .mockResolvedValueOnce({ ok: true, value: wire(staleNovSeed) })
      .mockResolvedValueOnce({ ok: true, value: wire(freshNovSeed) });

    window.history.replaceState(null, '', '/obligations?tab=to-add&period=2026-12');
    const view1 = render(
      ui(
        <ObligationsWorkspace
          key="owner-1:acc-1"
          initialTab="to-add"
          initialPeriod={'2026-12' as never}
          requestedPeriod="2026-12"
          today="2026-12-08"
          scopeKey="owner-1:acc-1"
          managementInitial={makeSimpleList(4500n, '5')}
          managementActions={{
            load: vi.fn(async () => ({ ok: true as const, value: makeSimpleList(4500n, '6') })),
            history: vi.fn(),
            propose: vi.fn(),
          }}
          templateInitial={{ ok: true, value: wire(decSeed) }}
          templateActions={{ load: loadBranch1, commit: commitInFlight, status: vi.fn() }}
        />,
      ),
    );

    await user.click(screen.getAllByRole('button', { name: catalogs.ru.recurring.accept })[0]);
    // Inactive tabs disabled during review
    expect(
      (
        screen.getByRole('tab', {
          name: catalogs.ru.obligationsTabs.obligations,
        }) as HTMLButtonElement
      ).disabled,
    ).toBe(true);
    expect(
      (
        screen.getByRole('tab', {
          name: catalogs.ru.obligationsTabs.templates,
        }) as HTMLButtonElement
      ).disabled,
    ).toBe(true);

    // Start in-flight commit
    await user.click(screen.getByRole('button', { name: catalogs.ru.recurring.confirm }));
    expect(commitInFlight).toHaveBeenCalledTimes(1);

    // While commit is pending, browser navigates Back to 2026-11 with stale initial rev=5
    window.history.replaceState(null, '', '/obligations?tab=to-add&period=2026-11');
    act(() => {
      window.dispatchEvent(new PopStateEvent('popstate'));
    });
    view1.rerender(
      ui(
        <ObligationsWorkspace
          key="owner-1:acc-1"
          initialTab="to-add"
          initialPeriod={'2026-11' as never}
          requestedPeriod="2026-11"
          today="2026-12-08"
          scopeKey="owner-1:acc-1"
          managementInitial={makeSimpleList(4500n, '5')}
          managementActions={{
            load: vi.fn(async () => ({ ok: true as const, value: makeSimpleList(4500n, '6') })),
            history: vi.fn(),
            propose: vi.fn(),
          }}
          templateInitial={{ ok: true, value: wire(staleNovSeed) }}
          templateActions={{ load: loadBranch1, commit: commitInFlight, status: vi.fn() }}
        />,
      ),
    );

    // Resolve commit with aggregateRevision = '6'
    await act(async () => {
      resolveCommit({
        ok: true,
        value: { updateId: makeUuid(), recordedSeq: '6', aggregateRevision: '6' },
      });
    });

    // Must load LIVE targetPeriod '2026-11', NOT stale '2026-12'!
    await waitFor(() => {
      expect(loadBranch1).toHaveBeenCalledWith('2026-11');
    });
    // First load returned stale rev=5 -> actions remain disabled
    expect(
      (
        screen.getAllByRole('button', {
          name: catalogs.ru.recurring.accept,
        })[0] as HTMLButtonElement
      ).disabled,
    ).toBe(true);

    // Fresh reload returns rev=6 for 2026-11 -> unlocks and shows Nov 2026
    await user.click(screen.getByRole('button', { name: catalogs.ru.recurring.load }));
    await waitFor(() => {
      expect(screen.getByText(/К добавлению за ноябрь 2026/i)).toBeTruthy();
    });
    view1.unmount();

    // Branch II-A: UNKNOWN + popstate to tab=obligations -> retry identical frozen command -> unlocks to obligations
    const mgmtLoad = vi.fn(async () => ({
      ok: true as const,
      value: makeSimpleList(9500n, '6'),
    }));
    const commitUnknown = vi
      .fn<TemplateActions['commit']>()
      .mockResolvedValueOnce({ ok: false, code: 'COMMIT_OUTCOME_UNKNOWN' })
      .mockResolvedValueOnce({
        ok: true,
        value: { updateId: makeUuid(), recordedSeq: '6', aggregateRevision: '6' },
      });
    const statusNull = vi.fn<TemplateActions['status']>(async () => ({
      ok: true as const,
      value: null,
    }));
    const loadDecFresh = vi.fn<TemplateActions['load']>(async () => ({
      ok: true as const,
      value: wire({ ...decSeed, revision: '6' }),
    }));

    window.history.replaceState(null, '', '/obligations?tab=to-add');
    render(
      ui(
        <ObligationsWorkspace
          key="owner-1:acc-1"
          initialTab="to-add"
          initialPeriod={null}
          requestedPeriod="2026-12"
          today="2026-12-08"
          scopeKey="owner-1:acc-1"
          managementInitial={makeSimpleList(4500n, '5')}
          managementActions={{ load: mgmtLoad, history: vi.fn(), propose: vi.fn() }}
          templateInitial={{ ok: true, value: wire(decSeed) }}
          templateActions={{
            load: loadDecFresh,
            commit: commitUnknown,
            status: statusNull,
          }}
        />,
      ),
    );

    await user.click(screen.getAllByRole('button', { name: catalogs.ru.recurring.accept })[0]);
    await user.click(screen.getByRole('button', { name: catalogs.ru.recurring.confirm }));
    expect(await screen.findByText(catalogs.ru.recurring.unknown)).toBeTruthy();

    // Popstate back to obligations tab during UNKNOWN -> locked on to-add
    window.history.replaceState(null, '', '/obligations');
    act(() => {
      window.dispatchEvent(new PopStateEvent('popstate'));
    });
    expect(screen.getByText(catalogs.ru.recurring.unknown)).toBeTruthy();

    await user.click(screen.getByRole('button', { name: catalogs.ru.recurring.status }));
    await user.click(screen.getByRole('button', { name: catalogs.ru.recurring.retry }));
    expect(commitUnknown).toHaveBeenCalledTimes(2);
    expect(commitUnknown.mock.calls[1][0]).toEqual(commitUnknown.mock.calls[0][0]);

    await waitFor(() => {
      expect(
        screen
          .getByRole('tab', { name: catalogs.ru.obligationsTabs.obligations })
          .getAttribute('aria-selected'),
      ).toBe('true');
    });
    expect(mgmtLoad).toHaveBeenCalledTimes(1);
    cleanup();

    // Branch II-B: UNKNOWN + popstate to different period 2026-11 (stale rev=5) -> retry identical 2026-12 command -> loads 2026-11, rejects stale rev=5, unlocks on fresh rev=6
    const commitUnknownB = vi
      .fn<TemplateActions['commit']>()
      .mockResolvedValueOnce({ ok: false, code: 'COMMIT_OUTCOME_UNKNOWN' })
      .mockResolvedValueOnce({
        ok: true,
        value: { updateId: makeUuid(), recordedSeq: '6', aggregateRevision: '6' },
      });
    const statusNullB = vi.fn<TemplateActions['status']>(async () => ({
      ok: true as const,
      value: null,
    }));
    const loadNovB = vi
      .fn<TemplateActions['load']>()
      .mockResolvedValueOnce({ ok: true, value: wire(staleNovSeed) })
      .mockResolvedValueOnce({ ok: true, value: wire(freshNovSeed) });

    window.history.replaceState(null, '', '/obligations?tab=to-add&period=2026-12');
    const viewB = render(
      ui(
        <ObligationsWorkspace
          key="owner-1:acc-1"
          initialTab="to-add"
          initialPeriod={'2026-12' as never}
          requestedPeriod="2026-12"
          today="2026-12-08"
          scopeKey="owner-1:acc-1"
          managementInitial={makeSimpleList(4500n, '5')}
          managementActions={{
            load: vi.fn(async () => ({ ok: true as const, value: makeSimpleList(9500n, '6') })),
            history: vi.fn(),
            propose: vi.fn(),
          }}
          templateInitial={{ ok: true, value: wire(decSeed) }}
          templateActions={{
            load: loadNovB,
            commit: commitUnknownB,
            status: statusNullB,
          }}
        />,
      ),
    );

    await user.click(screen.getAllByRole('button', { name: catalogs.ru.recurring.accept })[0]);
    await user.click(screen.getByRole('button', { name: catalogs.ru.recurring.confirm }));
    expect(await screen.findByText(catalogs.ru.recurring.unknown)).toBeTruthy();

    window.history.replaceState(null, '', '/obligations?tab=to-add&period=2026-11');
    act(() => {
      window.dispatchEvent(new PopStateEvent('popstate'));
    });
    viewB.rerender(
      ui(
        <ObligationsWorkspace
          key="owner-1:acc-1"
          initialTab="to-add"
          initialPeriod={'2026-11' as never}
          requestedPeriod="2026-11"
          today="2026-12-08"
          scopeKey="owner-1:acc-1"
          managementInitial={makeSimpleList(4500n, '5')}
          managementActions={{
            load: vi.fn(async () => ({ ok: true as const, value: makeSimpleList(9500n, '6') })),
            history: vi.fn(),
            propose: vi.fn(),
          }}
          templateInitial={{ ok: true, value: wire(staleNovSeed) }}
          templateActions={{
            load: loadNovB,
            commit: commitUnknownB,
            status: statusNullB,
          }}
        />,
      ),
    );

    await user.click(screen.getByRole('button', { name: catalogs.ru.recurring.status }));
    await user.click(screen.getByRole('button', { name: catalogs.ru.recurring.retry }));
    expect(commitUnknownB).toHaveBeenCalledTimes(2);
    expect(commitUnknownB.mock.calls[1][0]).toEqual(commitUnknownB.mock.calls[0][0]);
    expect(commitUnknownB.mock.calls[1][0]).toMatchObject({
      payload: { originPeriod: '2026-12', fundingPeriod: '2026-12' },
    });

    await waitFor(() => {
      expect(loadNovB).toHaveBeenCalledWith('2026-11');
    });
    expect(
      (
        screen.getAllByRole('button', {
          name: catalogs.ru.recurring.accept,
        })[0] as HTMLButtonElement
      ).disabled,
    ).toBe(true);

    await user.click(screen.getByRole('button', { name: catalogs.ru.recurring.load }));
    await waitFor(() => {
      expect(screen.getByText(/К добавлению за ноябрь 2026/i)).toBeTruthy();
    });
    viewB.unmount();
  });

  it.each(['ru', 'de', 'en'] as const)(
    'HB31-S06 aligns RU/DE/EN terminology across tabs, Dashboard, UpdateBudgetScreen and /history labels without changing recurring.reason (%s)',
    async (locale) => {
      const cat = catalogs[locale];
      const expectedTabs = {
        ru: ['Обязательства', 'К добавлению', 'Шаблоны'],
        en: ['Obligations', 'To add', 'Templates'],
        de: ['Verpflichtungen', 'Zu prüfen', 'Vorlagen'],
      }[locale];
      expect([
        cat.obligationsTabs.obligations,
        cat.obligationsTabs.toAdd,
        cat.obligationsTabs.templates,
      ]).toEqual(expectedTabs);

      // No "offers/предложения/Angebote" in dashboard month-start copy or UpdateBudget link
      expect(cat.dashboard.monthStartOffersLink).toBe(cat.obligationsTabs.toAdd);
      expect(cat.dashboard.monthStartBody.toLowerCase()).not.toContain('предложени');
      expect(cat.dashboard.monthStartBody.toLowerCase()).not.toContain('offers');
      expect(cat.dashboard.monthStartBody.toLowerCase()).not.toContain('angebote');
      expect(cat.budgetUpdate.offersAfterTransitionLink.toLowerCase()).not.toContain('предложени');
      expect(cat.budgetUpdate.offersAfterTransitionLink.toLowerCase()).not.toContain('offers');
      expect(cat.budgetUpdate.offersAfterTransitionLink.toLowerCase()).not.toContain('angebote');

      // Dashboard link href -> /obligations?tab=to-add
      const pastState = {
        ...forecastState(100000n, { '2026-11': 100000n }, [], []),
        provenance: {
          ...forecastState(100000n, { '2026-11': 100000n }, [], []).provenance,
          historicalThroughDate: forecastDay('2026-12-08'),
        },
      };
      const dashView = dashboardPresentation(
        forecastValue(
          encodeProjection(
            forecastValue(projectAccount(pastState, forecastDay('2026-12-08'))),
          ),
        ),
      );
      const dashRendered = render(ui(<DashboardScreen view={dashView} base="/" />, locale));
      const dashLink = screen.getByRole('link', { name: cat.dashboard.monthStartOffersLink });
      expect(dashLink.getAttribute('href')).toBe('/obligations?tab=to-add');
      dashRendered.unmount();

      // UpdateBudgetScreen after FRESH_START link href -> /obligations?tab=to-add
      const updateSeed: UpdateSeed = {
        revision: '1',
        knowledgeCut: '1',
        today: '2026-12-08',
        baseCheckpointId: forecastId(301),
        baseVectorId: forecastId(302),
        bank: { balanceCents: '100000', observedDate: '2026-11-20' },
        allocations: [{ period: '2026-11', amountCents: '100000' }],
        placement: null,
        obligations: [],
        savings: [],
      };
      const receipt: CommitReceipt = {
        updateId: makeUuid(),
        recordedSeq: '2',
        aggregateRevision: '2',
      };
      const budgetActions: BudgetActions = {
        load: vi.fn(async () => ({ ok: true as const, value: wire(updateSeed) })),
        preview: vi.fn(async (input: unknown) => ({
          ok: true as const,
          value: wire({
            ...(input as Record<string, unknown>),
            payload: {
              schemaVersion: 1,
              draft: (input as { payload: unknown }).payload,
              review: {
                financial: {
                  effectiveDate: '2026-12-08',
                  bank: { balanceCents: '100000', observedDate: '2026-12-08' },
                  allocations: [{ period: '2026-12', amountCents: '100000' }],
                  fundingPeriods: [],
                  projection: {
                    bank: { balance: '100000', observedDate: '2026-12-08' },
                    periods: [],
                  },
                  obligations: [],
                  savings: [],
                  transition: { mode: 'FRESH_START', notCarriedPeriods: ['2026-11'] },
                },
                reportImpact: [],
              },
              proposalId: null,
            },
          }),
        })),
        confirm: vi.fn(async () => ({ ok: true as const, value: receipt })),
        status: vi.fn(async () => ({ ok: true as const, value: null })),
        history: vi.fn(async () => ({ ok: true as const, value: [] })),
      };

      const user = userEvent.setup();
      const budgetView = render(
        ui(<UpdateBudgetScreen initialSeed={updateSeed} actions={budgetActions} />, locale),
      );
      await user.click(screen.getByRole('button', { name: cat.budgetUpdate.startFresh }));
      const submitBtn = document.querySelector('button[type="submit"]') as HTMLButtonElement;
      expect(submitBtn).toBeTruthy();
      await user.click(submitBtn);
      const confirmPattern = new RegExp(
        cat.budgetUpdate.confirmFreshStart
          .replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
          .replace('\\{month\\}', '.+')
          .replace('\\{amount\\}', '.+'),
        'i',
      );
      await user.click(
        await screen.findByRole('button', { name: confirmPattern }),
      );
      const afterLink = await screen.findByRole('link', {
        name: cat.budgetUpdate.offersAfterTransitionLink,
      });
      expect(afterLink.getAttribute('href')).toBe('/obligations?tab=to-add');
      budgetView.unmount();

      // /history user-facing labels aligned while recurring.reason stays untouched
      const expectedReasons = {
        ru: 'Явное решение по ежемесячному шаблону',
        en: 'Explicit monthly template decision',
        de: 'Ausdrückliche Entscheidung zur monatlichen Vorlage',
      };
      expect(cat.recurring.reason).toBe(expectedReasons[locale]);
      expect(cat.financialHistory.templateTitle).toBeTruthy();
      expect(cat.financialHistory.acceptTitle).toBeTruthy();
      expect(cat.financialHistory.declineTitle).toBeTruthy();
      // Sanity check within-tab rendering without raw i18n keys
      const ws = render(
        ui(
          <ObligationsWorkspace
            key="owner-1:acc-1"
            initialTab="obligations"
            initialPeriod={null}
            requestedPeriod="2026-12"
            today="2026-12-08"
            scopeKey="owner-1:acc-1"
            managementInitial={makeSimpleList(4500n, '5')}
            managementActions={{ load: vi.fn(), history: vi.fn(), propose: vi.fn() }}
            templateInitial={{ ok: true, value: wire(makeSeed()) }}
            templateActions={makeTemplateActions(makeSeed())}
          />,
          locale,
        ),
      );
      const tablist = screen.getByRole('tablist');
      for (const label of expectedTabs) {
        expect(within(tablist).getByRole('tab', { name: label })).toBeTruthy();
      }
      ws.unmount();
    },
  );

  it('HB31-S04 R2-M1 collapsed offer amount matches prepared ACCEPT payload and never substitutes default for invalid input', async () => {
    window.history.replaceState(null, '', '/obligations?tab=to-add');
    const user = userEvent.setup();
    const internetTemplate = {
      id: makeUuid(),
      version: makeUuid(),
      title: 'Интернет',
      amountCents: '4500',
      enabled: true,
    };
    const decSeed = makeSeed({
      originPeriod: '2026-12',
      revision: '5',
      configs: [internetTemplate],
      offers: [internetTemplate],
      decisions: [],
    });
    const janSeed = makeSeed({
      originPeriod: '2027-01',
      revision: '5',
      configs: [internetTemplate],
      offers: [internetTemplate],
      decisions: [],
    });
    const receipt6: CommitReceipt = {
      updateId: makeUuid(),
      recordedSeq: '6',
      aggregateRevision: '6',
    };
    const commitMock = vi.fn<TemplateActions['commit']>(async () => ({
      ok: true as const,
      value: receipt6,
    }));
    const loadMock = vi.fn<TemplateActions['load']>(async (period) => ({
      ok: true as const,
      value: wire(
        period === '2027-01'
          ? janSeed
          : makeSeed({
              originPeriod: '2026-12',
              revision: '6',
              configs: [internetTemplate],
              offers: [],
              decisions: [],
            }),
      ),
    }));

    const view = render(
      ui(
        <ObligationsWorkspace
          key="owner-1:acc-1"
          initialTab="to-add"
          initialPeriod={null}
          requestedPeriod="2026-12"
          today="2026-12-08"
          scopeKey="owner-1:acc-1"
          managementInitial={makeSimpleList(4500n, '5')}
          managementActions={{
            load: vi.fn(async () => ({ ok: true as const, value: makeSimpleList(4500n, '6') })),
            history: vi.fn(),
            propose: vi.fn(),
          }}
          templateInitial={{ ok: true, value: wire(decSeed) }}
          templateActions={{ load: loadMock, commit: commitMock, status: vi.fn() }}
        />,
        'ru',
      ),
    );

    const panel = screen.getByRole('tabpanel');
    expect(within(panel).getByText('45,00 €')).toBeTruthy();

    // Edit 45.00 -> 50.00 and collapse via pencil
    const pencil = within(panel).getByRole('button', {
      name: catalogs.ru.recurring.editAmount,
    });
    await user.click(pencil);
    const amountInput = within(panel).getByRole('textbox', {
      name: catalogs.ru.recurring.amount,
    });
    await user.clear(amountInput);
    await user.type(amountInput, '50');
    await user.click(pencil);

    // Collapsed card displays 50,00 €, NOT stale 45,00 €
    expect(within(panel).queryByRole('textbox', { name: catalogs.ru.recurring.amount })).toBeNull();
    expect(within(panel).getByText('50,00 €')).toBeTruthy();
    expect(within(panel).queryByText('45,00 €')).toBeNull();

    // Add opens review with 50,00 € without committing before confirmation
    await user.click(within(panel).getByRole('button', { name: catalogs.ru.recurring.accept }));
    expect(commitMock).not.toHaveBeenCalled();
    expect(within(panel).getByText(`${catalogs.ru.recurring.amount}: 50,00 €`)).toBeTruthy();

    // Confirm commits exact 5000 cents
    await user.click(within(panel).getByRole('button', { name: catalogs.ru.recurring.confirm }));
    await waitFor(() => {
      expect(commitMock).toHaveBeenCalledTimes(1);
    });
    expect(commitMock.mock.calls[0][0]).toMatchObject({
      payload: {
        action: 'ACCEPT',
        originPeriod: '2026-12',
        fundingPeriod: '2026-12',
        amountCents: '5000',
      },
    });
    view.unmount();

    // Invalid / empty / zero input must NOT substitute 45,00 € and must fail with existing error
    const commitInvalid = vi.fn<TemplateActions['commit']>();
    const invalidView = render(
      ui(
        <ObligationsWorkspace
          key="owner-1:acc-1"
          initialTab="to-add"
          initialPeriod={null}
          requestedPeriod="2026-12"
          today="2026-12-08"
          scopeKey="owner-1:acc-1"
          managementInitial={makeSimpleList(4500n, '5')}
          managementActions={{ load: vi.fn(), history: vi.fn(), propose: vi.fn() }}
          templateInitial={{ ok: true, value: wire(decSeed) }}
          templateActions={{ load: loadMock, commit: commitInvalid, status: vi.fn() }}
        />,
        'ru',
      ),
    );
    const invalidPanel = screen.getByRole('tabpanel');
    const invalidPencil = within(invalidPanel).getByRole('button', {
      name: catalogs.ru.recurring.editAmount,
    });

    for (const badInput of ['abc', '0', '']) {
      await user.click(invalidPencil);
      const input = within(invalidPanel).getByRole('textbox', {
        name: catalogs.ru.recurring.amount,
      });
      await user.clear(input);
      if (badInput.length > 0) {
        await user.type(input, badInput);
      }
      await user.click(invalidPencil);

      expect(within(invalidPanel).queryByText('45,00 €')).toBeNull();
      await user.click(
        within(invalidPanel).getByRole('button', { name: catalogs.ru.recurring.accept }),
      );
      expect(screen.getByRole('alert').textContent).toBe(catalogs.ru.recurring.error);
      expect(screen.queryByRole('button', { name: catalogs.ru.recurring.confirm })).toBeNull();
      expect(commitInvalid).not.toHaveBeenCalled();
    }

    // Period change resets invalid draft back to template default
    invalidView.rerender(
      ui(
        <ObligationsWorkspace
          key="owner-1:acc-1"
          initialTab="to-add"
          initialPeriod={forecastPeriod('2027-01')}
          requestedPeriod="2027-01"
          today="2026-12-08"
          scopeKey="owner-1:acc-1"
          managementInitial={makeSimpleList(4500n, '5')}
          managementActions={{ load: vi.fn(), history: vi.fn(), propose: vi.fn() }}
          templateInitial={{ ok: true, value: wire(janSeed) }}
          templateActions={{ load: loadMock, commit: commitInvalid, status: vi.fn() }}
        />,
        'ru',
      ),
    );
    expect(within(screen.getByRole('tabpanel')).getByText('45,00 €')).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
    invalidView.unmount();
  });

  it('HB31-S02/S04/S05 R2-M2 incoming failed period load surfaces localized error and recovery on both recurring panels while preserving UNKNOWN', async () => {
    window.history.replaceState(null, '', '/obligations?tab=to-add');
    const user = userEvent.setup();
    const internetTemplate = {
      id: makeUuid(),
      version: makeUuid(),
      title: 'Интернет',
      amountCents: '4500',
      enabled: true,
    };
    const decSeed = makeSeed({
      originPeriod: '2026-12',
      revision: '5',
      configs: [internetTemplate],
      offers: [internetTemplate],
      decisions: [],
    });
    const janSeed = makeSeed({
      originPeriod: '2027-01',
      revision: '5',
      configs: [internetTemplate],
      offers: [internetTemplate],
      decisions: [],
    });
    const loadMock = vi.fn<TemplateActions['load']>(async (period) => ({
      ok: true as const,
      value: wire(period === '2027-01' ? janSeed : decSeed),
    }));

    // 1. Loaded December -> incoming failed January on To add
    const view = render(
      ui(
        <ObligationsWorkspace
          key="owner-1:acc-1"
          initialTab="to-add"
          initialPeriod={null}
          requestedPeriod="2026-12"
          today="2026-12-08"
          scopeKey="owner-1:acc-1"
          managementInitial={makeSimpleList(4500n, '5')}
          managementActions={{ load: vi.fn(), history: vi.fn(), propose: vi.fn() }}
          templateInitial={{ ok: true, value: wire(decSeed) }}
          templateActions={{ load: loadMock, commit: vi.fn(), status: vi.fn() }}
        />,
        'ru',
      ),
    );

    expect(within(screen.getByRole('tabpanel')).getByText('Интернет')).toBeTruthy();

    view.rerender(
      ui(
        <ObligationsWorkspace
          key="owner-1:acc-1"
          initialTab="to-add"
          initialPeriod={forecastPeriod('2027-01')}
          requestedPeriod="2027-01"
          today="2026-12-08"
          scopeKey="owner-1:acc-1"
          managementInitial={makeSimpleList(4500n, '5')}
          managementActions={{ load: vi.fn(), history: vi.fn(), propose: vi.fn() }}
          templateInitial={{ ok: false, code: 'STORAGE_ERROR' }}
          templateActions={{ load: loadMock, commit: vi.fn(), status: vi.fn() }}
        />,
        'ru',
      ),
    );

    // Localized storage error shown; stale December offer hidden under January; Retry recovers
    expect(screen.getByRole('alert').textContent).toBe(catalogs.ru.recurring.storageError);
    expect(screen.getByText(/К добавлению за январь 2027/i)).toBeTruthy();
    expect(screen.queryByRole('button', { name: catalogs.ru.recurring.accept })).toBeNull();

    // Switch to Templates while failed -> error + Retry remain visible and template controls stay disabled
    await user.click(screen.getByRole('tab', { name: catalogs.ru.obligationsTabs.templates }));
    expect(screen.getByRole('alert').textContent).toBe(catalogs.ru.recurring.storageError);
    expect(
      (screen.getByRole('button', { name: catalogs.ru.recurring.addTemplate }) as HTMLButtonElement)
        .disabled,
    ).toBe(true);
    expect(
      (screen.getByRole('button', { name: catalogs.ru.recurring.edit }) as HTMLButtonElement)
        .disabled,
    ).toBe(true);

    // Retry from Templates loads acceptable January seed -> clears error and re-enables actions
    await user.click(screen.getByRole('button', { name: catalogs.ru.management.retry }));
    await waitFor(() => {
      expect(loadMock).toHaveBeenCalledWith('2027-01');
    });
    await waitFor(() => {
      expect(screen.queryByRole('alert')).toBeNull();
    });
    expect(
      (screen.getByRole('button', { name: catalogs.ru.recurring.addTemplate }) as HTMLButtonElement)
        .disabled,
    ).toBe(false);

    // Switch back to To add -> January offer is now usable
    await user.click(screen.getByRole('tab', { name: catalogs.ru.obligationsTabs.toAdd }));
    expect(
      (screen.getByRole('button', { name: catalogs.ru.recurring.accept }) as HTMLButtonElement)
        .disabled,
    ).toBe(false);

    // 2. Scope/auth errors remain distinct from storage errors
    view.rerender(
      ui(
        <ObligationsWorkspace
          key="owner-1:acc-1"
          initialTab="templates"
          initialPeriod={forecastPeriod('2027-01')}
          requestedPeriod="2027-01"
          today="2026-12-08"
          scopeKey="owner-1:acc-1"
          managementInitial={makeSimpleList(4500n, '5')}
          managementActions={{ load: vi.fn(), history: vi.fn(), propose: vi.fn() }}
          templateInitial={{ ok: false, code: 'FORBIDDEN' }}
          templateActions={{ load: loadMock, commit: vi.fn(), status: vi.fn() }}
        />,
        'ru',
      ),
    );
    expect(screen.getByRole('alert').textContent).toBe(catalogs.ru.recurring.scopeError);
    view.unmount();

    // 3. Incoming failed initial during UNKNOWN preserves frozen command & recovery controls
    const receipt6: CommitReceipt = {
      updateId: makeUuid(),
      recordedSeq: '6',
      aggregateRevision: '6',
    };
    const unknownCommit = vi
      .fn<TemplateActions['commit']>()
      .mockResolvedValueOnce({ ok: false, code: 'COMMIT_OUTCOME_UNKNOWN' })
      .mockResolvedValueOnce({ ok: true, value: receipt6 });
    const unknownLoad = vi.fn<TemplateActions['load']>(async () => ({
      ok: true as const,
      value: wire(
        makeSeed({
          originPeriod: '2026-12',
          revision: '6',
          configs: [internetTemplate],
          offers: [],
          decisions: [],
        }),
      ),
    }));
    const unknownView = render(
      ui(
        <ObligationsWorkspace
          key="owner-1:acc-1"
          initialTab="to-add"
          initialPeriod={null}
          requestedPeriod="2026-12"
          today="2026-12-08"
          scopeKey="owner-1:acc-1"
          managementInitial={makeSimpleList(4500n, '5')}
          managementActions={{
            load: vi.fn(async () => ({ ok: true as const, value: makeSimpleList(4500n, '6') })),
            history: vi.fn(),
            propose: vi.fn(),
          }}
          templateInitial={{ ok: true, value: wire(decSeed) }}
          templateActions={{ load: unknownLoad, commit: unknownCommit, status: vi.fn() }}
        />,
        'ru',
      ),
    );

    await user.click(screen.getByRole('button', { name: catalogs.ru.recurring.accept }));
    await user.click(screen.getByRole('button', { name: catalogs.ru.recurring.confirm }));
    expect(await screen.findByText(catalogs.ru.recurring.unknown)).toBeTruthy();

    // Incoming failed initial arrives while UNKNOWN is active -> must not discard frozen command
    unknownView.rerender(
      ui(
        <ObligationsWorkspace
          key="owner-1:acc-1"
          initialTab="to-add"
          initialPeriod={null}
          requestedPeriod="2026-12"
          today="2026-12-08"
          scopeKey="owner-1:acc-1"
          managementInitial={makeSimpleList(4500n, '5')}
          managementActions={{
            load: vi.fn(async () => ({ ok: true as const, value: makeSimpleList(4500n, '6') })),
            history: vi.fn(),
            propose: vi.fn(),
          }}
          templateInitial={{ ok: false, code: 'STORAGE_ERROR' }}
          templateActions={{ load: unknownLoad, commit: unknownCommit, status: vi.fn() }}
        />,
        'ru',
      ),
    );

    expect(screen.getByText(catalogs.ru.recurring.unknown)).toBeTruthy();
    await user.click(screen.getByRole('button', { name: catalogs.ru.recurring.retry }));
    await waitFor(() => {
      expect(unknownCommit).toHaveBeenCalledTimes(2);
    });
    expect(unknownCommit.mock.calls[1][0]).toEqual(unknownCommit.mock.calls[0][0]);
    await waitFor(() => {
      expect(screen.queryByRole('alert')).toBeNull();
    });
    unknownView.unmount();
  });

  it('HB31-S02/S04 R2-M3 activeDebtNotice fails closed on known-stale post-commit seed and restores only on fresh matching revision', async () => {
    window.history.replaceState(null, '', '/obligations?tab=to-add');
    const user = userEvent.setup();
    const firstTemplate = {
      id: makeUuid(),
      version: makeUuid(),
      title: 'Интернет',
      amountCents: '4500',
      enabled: true,
    };
    const secondTemplate = {
      id: makeUuid(),
      version: makeUuid(),
      title: 'Хостинг',
      amountCents: '1800',
      enabled: true,
    };
    const receipt6: CommitReceipt = {
      updateId: makeUuid(),
      recordedSeq: '6',
      aggregateRevision: '6',
    };
    const seedRev5 = makeSeed({
      originPeriod: '2026-12',
      revision: '5',
      configs: [firstTemplate, secondTemplate],
      offers: [firstTemplate, secondTemplate],
      decisions: [],
    });
    const seedRev6 = makeSeed({
      originPeriod: '2026-12',
      revision: '6',
      configs: [firstTemplate, secondTemplate],
      offers: [firstTemplate],
      decisions: [
        {
          title: secondTemplate.title,
          input: {
            action: 'DECLINE',
            templateId: secondTemplate.id,
            originPeriod: '2026-12',
          },
          receipt: receipt6,
        },
      ],
    });
    const debtItems = [
      {
        obligationId: makeUuid(),
        title: 'Интернет',
        originPeriod: '2026-11',
        fundingPeriod: '2026-12',
        outstanding: '4500',
      },
    ];

    const commitMock = vi.fn<TemplateActions['commit']>(async () => ({
      ok: true as const,
      value: receipt6,
    }));
    const loadMock = vi
      .fn<TemplateActions['load']>()
      .mockResolvedValueOnce({ ok: false, code: 'STORAGE_ERROR' })
      .mockResolvedValueOnce({ ok: true, value: wire(seedRev6) });

    const view = render(
      ui(
        <ObligationsWorkspace
          key="owner-1:acc-1"
          initialTab="to-add"
          initialPeriod={null}
          requestedPeriod="2026-12"
          today="2026-12-08"
          scopeKey="owner-1:acc-1"
          managementInitial={makeSimpleList(4500n, '5')}
          managementActions={{
            load: vi.fn(async () => ({ ok: false as const, code: 'STORAGE_ERROR' as const })),
            history: vi.fn(),
            propose: vi.fn(),
          }}
          templateInitial={{ ok: true, value: wire(seedRev5) }}
          templateActions={{ load: loadMock, commit: commitMock, status: vi.fn() }}
          activeObligations={{
            scopeKey: 'owner-1:acc-1',
            revision: '5',
            items: debtItems,
          }}
        />,
        'ru',
      ),
    );

    // Matching scope & rev 5 initially show activeDebtNotice for Интернет
    expect(screen.getByText(/Уже есть активный счёт «Интернет»/)).toBeTruthy();

    // Decline Хостинг -> commit returns aggregateRevision=6, post-commit load fails while seed & activeObligations remain rev 5
    const declineButtons = screen.getAllByRole('button', {
      name: catalogs.ru.recurring.decline,
    });
    await user.click(declineButtons[1]);
    await user.click(screen.getByRole('button', { name: catalogs.ru.recurring.confirm }));

    await waitFor(() => {
      expect(screen.getByRole('alert').textContent).toBe(catalogs.ru.recurring.storageError);
    });

    // Old hint MUST be hidden even though seed.revision === activeObligations.revision === '5'
    expect(screen.queryByText(/Уже есть активный счёт «Интернет»/)).toBeNull();
    // Saved outcome preserved, no auto-repeat commit
    expect(within(screen.getByRole('tabpanel')).getByRole('status').textContent).toContain(
      'Хостинг',
    );
    expect(commitMock).toHaveBeenCalledTimes(1);

    // Manual retry loads fresh rev 6 seed, while activeObligations is still rev 5 -> hint still hidden
    await user.click(screen.getByRole('button', { name: catalogs.ru.management.retry }));
    await waitFor(() => {
      expect(screen.queryByRole('alert')).toBeNull();
    });
    expect(screen.queryByText(/Уже есть активный счёт «Интернет»/)).toBeNull();

    // Matching fresh activeObligations rev 6 restores the hint
    view.rerender(
      ui(
        <ObligationsWorkspace
          key="owner-1:acc-1"
          initialTab="to-add"
          initialPeriod={null}
          requestedPeriod="2026-12"
          today="2026-12-08"
          scopeKey="owner-1:acc-1"
          managementInitial={makeSimpleList(4500n, '6')}
          managementActions={{ load: vi.fn(), history: vi.fn(), propose: vi.fn() }}
          templateInitial={{ ok: true, value: wire(seedRev6) }}
          templateActions={{ load: loadMock, commit: commitMock, status: vi.fn() }}
          activeObligations={{
            scopeKey: 'owner-1:acc-1',
            revision: '6',
            items: debtItems,
          }}
        />,
        'ru',
      ),
    );
    expect(screen.getByText(/Уже есть активный счёт «Интернет»/)).toBeTruthy();
    expect(commitMock).toHaveBeenCalledTimes(1);
    view.unmount();
  });

  it('HB31-S05 R3-M2.1 canceling template form preserves active load failure and Retry action while still clearing local validation errors when fresh', async () => {
    window.history.replaceState(null, '', '/obligations?tab=templates');
    const user = userEvent.setup();
    const internetTemplate = {
      id: makeUuid(),
      version: makeUuid(),
      title: 'Интернет',
      amountCents: '4500',
      enabled: true,
    };
    const decSeed = makeSeed({
      originPeriod: '2026-12',
      revision: '5',
      configs: [internetTemplate],
      offers: [internetTemplate],
      decisions: [],
    });
    const janSeed = makeSeed({
      originPeriod: '2027-01',
      revision: '6',
      configs: [internetTemplate],
      offers: [internetTemplate],
      decisions: [],
    });
    const loadMock = vi.fn<TemplateActions['load']>(async () => ({
      ok: true as const,
      value: wire(janSeed),
    }));

    const view = render(
      ui(
        <ObligationsWorkspace
          key="owner-1:acc-1"
          initialTab="templates"
          initialPeriod={null}
          requestedPeriod="2026-12"
          today="2026-12-08"
          scopeKey="owner-1:acc-1"
          managementInitial={makeSimpleList(4500n, '5')}
          managementActions={{ load: vi.fn(), history: vi.fn(), propose: vi.fn() }}
          templateInitial={{ ok: true, value: wire(decSeed) }}
          templateActions={{ load: loadMock, commit: vi.fn(), status: vi.fn() }}
        />,
        'ru',
      ),
    );

    // 1. When seed is fresh, canceling after a form validation error clears that validation error
    await user.click(screen.getByRole('button', { name: catalogs.ru.recurring.addTemplate }));
    await user.type(screen.getByRole('textbox', { name: catalogs.ru.recurring.name }), 'Вода');
    await user.type(screen.getByRole('textbox', { name: catalogs.ru.recurring.amount }), '0');
    await user.click(screen.getByRole('button', { name: catalogs.ru.recurring.reviewConfig }));
    expect(screen.getByRole('alert').textContent).toBe(catalogs.ru.recurring.error);
    await user.click(screen.getByRole('button', { name: catalogs.ru.recurring.cancelEdit }));
    expect(screen.queryByRole('alert')).toBeNull();

    // 2. Open form -> incoming load failure -> cancel form -> error and Retry MUST remain visible
    await user.click(screen.getByRole('button', { name: catalogs.ru.recurring.addTemplate }));
    expect(screen.getByRole('textbox', { name: catalogs.ru.recurring.name })).toBeTruthy();

    view.rerender(
      ui(
        <ObligationsWorkspace
          key="owner-1:acc-1"
          initialTab="templates"
          initialPeriod={forecastPeriod('2027-01')}
          requestedPeriod="2027-01"
          today="2026-12-08"
          scopeKey="owner-1:acc-1"
          managementInitial={makeSimpleList(4500n, '5')}
          managementActions={{ load: vi.fn(), history: vi.fn(), propose: vi.fn() }}
          templateInitial={{ ok: false, code: 'STORAGE_ERROR' }}
          templateActions={{ load: loadMock, commit: vi.fn(), status: vi.fn() }}
        />,
        'ru',
      ),
    );

    expect(screen.getByRole('alert').textContent).toBe(catalogs.ru.recurring.storageError);
    expect(screen.getByRole('button', { name: catalogs.ru.management.retry })).toBeTruthy();

    await user.click(screen.getByRole('button', { name: catalogs.ru.recurring.cancelEdit }));

    // Form collapsed, but load error and Retry button remain visible for recovery
    await waitFor(() => {
      expect(screen.queryByRole('textbox', { name: catalogs.ru.recurring.name })).toBeNull();
    });
    expect(screen.getByRole('alert').textContent).toBe(catalogs.ru.recurring.storageError);
    const retryBtn = screen.getByRole('button', { name: catalogs.ru.management.retry });
    expect(retryBtn).toBeTruthy();

    // Clicking Retry recovers cleanly
    await user.click(retryBtn);
    await waitFor(() => {
      expect(loadMock).toHaveBeenCalledWith('2027-01');
    });
    await waitFor(() => {
      expect(screen.queryByRole('alert')).toBeNull();
    });
    expect(
      (screen.getByRole('button', { name: catalogs.ru.recurring.addTemplate }) as HTMLButtonElement)
        .disabled,
    ).toBe(false);
    view.unmount();
  });

  it('HB31-S02 R3-M2.2 newer incoming initial snapshot (rev 7) arriving during deferred load returning rev 6 is applied rather than discarded', async () => {
    window.history.replaceState(null, '', '/obligations?tab=to-add');
    const user = userEvent.setup();
    const tplId = makeUuid();
    const makeTpl = (title: string, amountCents: string) => ({
      id: tplId,
      version: makeUuid(),
      title,
      amountCents,
      enabled: true,
    });
    const tpl5 = makeTpl('Интернет v5', '4500');
    const tpl6 = makeTpl('Интернет v6', '6600');
    const tpl7 = makeTpl('Интернет v7', '7700');

    const seedRev5 = makeSeed({
      originPeriod: '2026-12',
      revision: '5',
      configs: [tpl5],
      offers: [tpl5],
      decisions: [],
    });
    const seedRev6 = makeSeed({
      originPeriod: '2026-12',
      revision: '6',
      configs: [tpl6],
      offers: [tpl6],
      decisions: [],
    });
    const seedRev7 = makeSeed({
      originPeriod: '2026-12',
      revision: '7',
      configs: [tpl7],
      offers: [tpl7],
      decisions: [],
    });

    // Branch A: deferred manual reload returning rev 6 while incoming initial rev 7 arrives
    let resolveReload!: (value: { ok: true; value: CanonicalValue }) => void;
    const reloadPromise = new Promise<{ ok: true; value: CanonicalValue }>((resolve) => {
      resolveReload = resolve;
    });
    const loadMock = vi.fn<TemplateActions['load']>(() => reloadPromise);

    const view = render(
      ui(
        <ObligationsWorkspace
          key="owner-1:acc-1"
          initialTab="to-add"
          initialPeriod={null}
          requestedPeriod="2026-12"
          today="2026-12-08"
          scopeKey="owner-1:acc-1"
          managementInitial={makeSimpleList(4500n, '5')}
          managementActions={{ load: vi.fn(), history: vi.fn(), propose: vi.fn() }}
          templateInitial={{ ok: true, value: wire(seedRev5) }}
          templateActions={{ load: loadMock, commit: vi.fn(), status: vi.fn() }}
        />,
        'ru',
      ),
    );

    const panel = screen.getByRole('tabpanel');
    expect(within(panel).getByText('Интернет v5')).toBeTruthy();

    // Start deferred reload (busy=true)
    await user.click(within(panel).getByRole('button', { name: catalogs.ru.recurring.load }));
    expect(loadMock).toHaveBeenCalledTimes(1);

    // Newer incoming initial snapshot (rev 7) arrives while reload is still in flight
    view.rerender(
      ui(
        <ObligationsWorkspace
          key="owner-1:acc-1"
          initialTab="to-add"
          initialPeriod={null}
          requestedPeriod="2026-12"
          today="2026-12-08"
          scopeKey="owner-1:acc-1"
          managementInitial={makeSimpleList(4500n, '7')}
          managementActions={{ load: vi.fn(), history: vi.fn(), propose: vi.fn() }}
          templateInitial={{ ok: true, value: wire(seedRev7) }}
          templateActions={{ load: loadMock, commit: vi.fn(), status: vi.fn() }}
        />,
        'ru',
      ),
    );

    // Complete deferred reload with older rev 6 -> rev 7 MUST win once reload settles
    await act(async () => {
      resolveReload({ ok: true, value: wire(seedRev6) });
    });

    await waitFor(() => {
      expect(within(panel).getByText('Интернет v7')).toBeTruthy();
    });
    expect(within(panel).getByText('77,00 €')).toBeTruthy();
    expect(within(panel).queryByText('Интернет v6')).toBeNull();
    view.unmount();

    // Branch B: same race during committed() post-commit load (receipt rev 6, load returns rev 6, incoming initial rev 7)
    let resolvePostCommitLoad!: (value: { ok: true; value: CanonicalValue }) => void;
    const postCommitPromise = new Promise<{ ok: true; value: CanonicalValue }>((resolve) => {
      resolvePostCommitLoad = resolve;
    });
    const receipt6: CommitReceipt = {
      updateId: makeUuid(),
      recordedSeq: '6',
      aggregateRevision: '6',
    };
    const commitMock = vi.fn<TemplateActions['commit']>(async () => ({
      ok: true as const,
      value: receipt6,
    }));
    const postLoadMock = vi.fn<TemplateActions['load']>(() => postCommitPromise);
    const mgmtLoadMock = vi.fn(async () => ({
      ok: true as const,
      value: makeSimpleList(4500n, '6'),
    }));

    const view2 = render(
      ui(
        <ObligationsWorkspace
          key="owner-1:acc-1"
          initialTab="to-add"
          initialPeriod={null}
          requestedPeriod="2026-12"
          today="2026-12-08"
          scopeKey="owner-1:acc-1"
          managementInitial={makeSimpleList(4500n, '5')}
          managementActions={{ load: mgmtLoadMock, history: vi.fn(), propose: vi.fn() }}
          templateInitial={{ ok: true, value: wire(seedRev5) }}
          templateActions={{ load: postLoadMock, commit: commitMock, status: vi.fn() }}
        />,
        'ru',
      ),
    );

    const panel2 = screen.getByRole('tabpanel');
    await user.click(within(panel2).getByRole('button', { name: catalogs.ru.recurring.decline }));
    await user.click(within(panel2).getByRole('button', { name: catalogs.ru.recurring.confirm }));

    await waitFor(() => {
      expect(postLoadMock).toHaveBeenCalledTimes(1);
    });

    // Newer rev 7 arrives from router.refresh while post-commit load is still pending
    view2.rerender(
      ui(
        <ObligationsWorkspace
          key="owner-1:acc-1"
          initialTab="to-add"
          initialPeriod={null}
          requestedPeriod="2026-12"
          today="2026-12-08"
          scopeKey="owner-1:acc-1"
          managementInitial={makeSimpleList(4500n, '7')}
          managementActions={{ load: mgmtLoadMock, history: vi.fn(), propose: vi.fn() }}
          templateInitial={{ ok: true, value: wire(seedRev7) }}
          templateActions={{ load: postLoadMock, commit: commitMock, status: vi.fn() }}
        />,
        'ru',
      ),
    );

    await act(async () => {
      resolvePostCommitLoad({ ok: true, value: wire(seedRev6) });
    });

    await waitFor(() => {
      expect(within(panel2).getByText('Интернет v7')).toBeTruthy();
    });
    expect(within(panel2).getByText('77,00 €')).toBeTruthy();
    expect(within(panel2).getByRole('status').textContent).toContain('Интернет v5');
    expect(commitMock).toHaveBeenCalledTimes(1);
    view2.unmount();
  });

  it('HB31-S04 R3-L2 long invalid collapsed amount applies overflow ellipsis without losing the original editable input', async () => {
    window.history.replaceState(null, '', '/obligations?tab=to-add');
    const user = userEvent.setup();
    const internetTemplate = {
      id: makeUuid(),
      version: makeUuid(),
      title: 'Интернет',
      amountCents: '4500',
      enabled: true,
    };
    const decSeed = makeSeed({
      originPeriod: '2026-12',
      revision: '5',
      configs: [internetTemplate],
      offers: [internetTemplate],
      decisions: [],
    });
    const longInvalid = '999999999999999999999999999999abcde';

    const view = render(
      ui(
        <ObligationsWorkspace
          key="owner-1:acc-1"
          initialTab="to-add"
          initialPeriod={null}
          requestedPeriod="2026-12"
          today="2026-12-08"
          scopeKey="owner-1:acc-1"
          managementInitial={makeSimpleList(4500n, '5')}
          managementActions={{ load: vi.fn(), history: vi.fn(), propose: vi.fn() }}
          templateInitial={{ ok: true, value: wire(decSeed) }}
          templateActions={{ load: vi.fn(), commit: vi.fn(), status: vi.fn() }}
        />,
        'ru',
      ),
    );

    const panel = screen.getByRole('tabpanel');
    const pencil = within(panel).getByRole('button', {
      name: catalogs.ru.recurring.editAmount,
    });
    await user.click(pencil);
    const input = within(panel).getByRole('textbox', {
      name: catalogs.ru.recurring.amount,
    });
    await user.clear(input);
    await user.type(input, longInvalid);
    await user.click(pencil);

    // Collapsed invalid display stays constrained with ellipsis styling
    const collapsedDisplay = within(panel).getByText(longInvalid);
    const computed = window.getComputedStyle(collapsedDisplay);
    expect(computed.overflow).toBe('hidden');
    expect(computed.textOverflow).toBe('ellipsis');
    expect(computed.whiteSpace).toBe('nowrap');

    // Reopening pencil preserves the exact original editable input verbatim
    await user.click(pencil);
    const reopened = within(panel).getByRole('textbox', {
      name: catalogs.ru.recurring.amount,
    }) as HTMLInputElement;
    expect(reopened.value).toBe(longInvalid);
    view.unmount();
  });
});
