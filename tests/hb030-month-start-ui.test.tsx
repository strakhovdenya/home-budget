// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextIntlClientProvider } from 'next-intl';
import { catalogs } from '@/shared/i18n/catalogs';
import { AppThemeProvider } from '@/shared/ui/app-theme-provider';
import { BudgetDraftProvider } from '@/features/budget-updates/budget-draft-provider';
import { UpdateBudgetScreen } from '@/features/budget-updates/update-budget-screen';
import { DashboardScreen } from '@/features/dashboard/dashboard-screen';
import { dashboardPresentation } from '@/features/dashboard/presentation';
import { ManagementScreen, type ManagementActions } from '@/features/management/management-screen';
import { TemplateScreen } from '@/features/recurring/template-screen';
import {
  computeFutureAllocationDiffs,
  evaluatePaymentConfirmationRequirement,
  initialForm,
  isAutoEligibleSeed,
  isPriorBankKnown,
  makeBudgetCommand,
  withExplicitPreviewConsents,
  type BudgetActions,
  type UpdateSeed,
} from '@/features/budget-updates/presentation';
import { planBudgetUpdate } from '@/domain/budget-update/planning';
import { parseBudgetDraft } from '@/domain/budget-update/validation';
import { projectAccount, projectPeriod } from '@/domain/forecast/budget';
import type { CompleteSnapshot } from '@/domain/forecast/contracts';
import { encodeProjection } from '@/domain/forecast/serialization';
import type { BudgetContext } from '@/domain/budget-update/contracts';
import type { CanonicalValue } from '@/domain/updates/contracts';
import type { ManagementList } from '@/domain/management/contracts';
import type { TemplateActions, TemplateSeed } from '@/domain/recurring/ports';
import {
  applied,
  checkpoint,
  coordinates,
  createObligation,
  createSaving,
  draft,
  emptyContext,
} from './fixtures/budget-update';
import { date, id, value } from './fixtures/checkpoints';
import { day as forecastDay, obligation as forecastObligation, period as forecastPeriod, saving as forecastSaving, state as forecastState, value as forecastValue } from './fixtures/forecast';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}));

afterEach(() => {
  cleanup();
  localStorage.clear();
  sessionStorage.clear();
});

beforeEach(() => {
  vi.restoreAllMocks();
  window.matchMedia = vi.fn((query) => ({
    media: query,
    matches: false,
    onchange: null,
    addListener: vi.fn(),
    removeListener: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent: vi.fn(),
  }));
});

const wire = (v: unknown): CanonicalValue => (
  JSON.parse(JSON.stringify(v, (_, x) => (typeof x === 'bigint' ? x.toString() : x)))
);

const namedObligation = (amount: string, funding: string, title: string) => {
  const base = createObligation(amount, funding);
  return { ...base, data: { ...base.data, title } };
};

const namedSaving = (amount: string, funding: string, title: string) => {
  const base = createSaving(amount, funding);
  return { ...base, data: { ...base.data, title } };
};

function buildContext(options: {
  today?: string;
  observedDate?: string;
  balanceCents?: string;
  allocations?: Record<string, string>;
  obligations?: unknown[];
  savings?: unknown[];
  empty?: boolean;
}): BudgetContext {
  const today = options.today ?? '2026-12-06';
  const base = { ...emptyContext(), today: date(today), now: `${today}T12:00:00.000000Z` };
  if (options.empty) {
    return base;
  }
  const cp = checkpoint(
    options.observedDate ?? '2026-12-01',
    options.balanceCents ?? '50000',
    options.allocations ?? { '2026-12': '50000' },
  );
  const initial = draft(base, cp, options.obligations ?? [], options.savings ?? []);
  return applied(base, value(planBudgetUpdate(base, value(parseBudgetDraft(initial)), coordinates())));
}

function latestRevisionBy<T>(items: readonly T[], keyOf: (item: T) => string): T[] {
  const byId = new Map<string, T>();
  for (const item of items) {
    byId.set(keyOf(item), item);
  }
  return [...byId.values()];
}

function toForecastState(context: BudgetContext): CompleteSnapshot {
  const periods = new Map(context.periods.map((p) => [p.id, p.period]));
  const cp = [...context.history.checkpoints].sort((a, b) => a.observedDate.localeCompare(b.observedDate)).at(-1)!;
  const vector = [...context.history.vectors].sort((a, b) => a.effectiveDate.localeCompare(b.effectiveDate)).at(-1)!;
  const latestObligations = latestRevisionBy(context.obligations, (o) => o.obligationId).map((o) => ({
    identityId: o.obligationId,
    revisionId: o.id,
    accountId: context.scope.accountId,
    originPeriod: forecastPeriod(periods.get(o.originatingPeriodId)!),
    fundingPeriod: forecastPeriod(periods.get(o.fundingPeriodId)!),
    effectiveDate: o.effectiveDate,
    positionId: o.positionId,
    transitionDecisionId: o.transitionDecisionId ?? null,
    title: o.title,
    dueDate: o.dueDate,
    original: o.originalCents,
    outstanding: o.outstandingCents,
    status: o.status,
    isPossible: o.isPossible,
    reserveFull: o.reserveFull,
  }));
  const latestSavings = latestRevisionBy(context.savings, (s) => s.savingsId).map((s) => ({
    identityId: s.savingsId,
    revisionId: s.id,
    accountId: context.scope.accountId,
    originPeriod: forecastPeriod(periods.get(s.originatingPeriodId)!),
    fundingPeriod: forecastPeriod(periods.get(s.fundingPeriodId)!),
    effectiveDate: s.effectiveDate,
    positionId: s.positionId,
    transitionDecisionId: s.transitionDecisionId ?? null,
    title: s.title,
    amount: s.amountCents,
    status: s.status,
  }));
  return {
    kind: 'ACTIVE_COMPLETE',
    accountId: context.scope.accountId,
    provenance: {
      selectionVersion: 1,
      knowledgeCut: context.recordedSeq,
      capturedAggregateRevision: context.revision,
      historicalThroughDate: context.today,
      orderingRevisionIds: context.history.orderings.map((o) => o.id),
    },
    checkpoint: { revisionId: cp.id, balance: cp.balanceCents, observedDate: cp.observedDate, observedAt: cp.observedAt },
    allocationRevisionId: vector.id,
    anchorCheckpointRevisionId: cp.id,
    allocationEffectiveDate: cp.observedDate,
    allocations: vector.allocations.map((a) => ({ period: forecastPeriod(a.period), amount: a.amountCents })),
    obligations: latestObligations,
    savings: latestSavings,
  };
}

function toSeed(context: BudgetContext, withPlacement = false): UpdateSeed {
  const periods = new Map(context.periods.map((p) => [p.id, p.period]));
  const cp = context.history.checkpoints.at(-1) ?? null;
  const vector = context.history.vectors.at(-1) ?? null;
  const ordering = withPlacement
    ? context.history.orderings.filter((o) => o.historicalDate === context.today).at(-1) ?? null
    : null;
  const latestObligations = latestRevisionBy(context.obligations, (o) => o.obligationId);
  const latestSavings = latestRevisionBy(context.savings, (s) => s.savingsId);
  return wire({
    revision: context.revision,
    knowledgeCut: context.recordedSeq,
    today: context.today,
    baseCheckpointId: cp?.id ?? null,
    baseVectorId: vector?.id ?? null,
    bank: cp ? { balanceCents: cp.balanceCents, observedDate: cp.observedDate } : null,
    allocations: vector?.allocations ?? [],
    placement: ordering ? { id: ordering.id, afterPositionId: ordering.positionIds.at(-1) ?? null } : null,
    obligations: latestObligations.map((o) => ({ ...o, fundingPeriod: periods.get(o.fundingPeriodId) })),
    savings: latestSavings.map((s) => ({ ...s, fundingPeriod: periods.get(s.fundingPeriodId) })),
  }) as unknown as UpdateSeed;
}

function renderBudget(
  context: BudgetContext,
  options?: {
    locale?: keyof typeof catalogs;
    withPlacement?: boolean;
    overrides?: Partial<BudgetActions>;
  },
) {
  const locale = options?.locale ?? 'ru';
  const seed = toSeed(context, options?.withPlacement ?? false);
  const receipt = {
    updateId: id(),
    recordedSeq: String(Number(seed.revision) + 1),
    aggregateRevision: String(Number(seed.revision) + 1),
  };
  const actions: BudgetActions = {
    load: vi.fn(async () => ({ ok: true as const, value: wire(seed) })),
    preview: vi.fn(async (input: unknown) => {
      const command = input as { payload: unknown };
      const parsed = parseBudgetDraft(command.payload);
      if (!parsed.ok) {
        return { ok: false as const, code: parsed.code };
      }
      const planned = planBudgetUpdate(context, parsed.value, coordinates(context.recordedSeq + 1n));
      if (!planned.ok) {
        return { ok: false as const, code: planned.code };
      }
      return {
        ok: true as const,
        value: wire({
          ...(input as object),
          payload: {
            schemaVersion: 1,
            draft: command.payload,
            review: { financial: planned.value.review, reportImpact: [] },
            proposalId: null,
          },
        }),
      };
    }),
    confirm: vi.fn(async () => ({ ok: true as const, value: receipt })),
    status: vi.fn(async () => ({ ok: true as const, value: receipt })),
    history: vi.fn(async () => ({ ok: true as const, value: [] })),
    ...options?.overrides,
  };
  render(
    <NextIntlClientProvider locale={locale} messages={catalogs[locale]} timeZone="Europe/Berlin">
      <AppThemeProvider>
        <BudgetDraftProvider>
          <UpdateBudgetScreen initialSeed={seed} actions={actions} scopeKey="hb030-scope" />
        </BudgetDraftProvider>
      </AppThemeProvider>
    </NextIntlClientProvider>,
  );
  return {
    seed,
    actions,
    receipt,
    t: catalogs[locale].budgetUpdate,
    user: userEvent.setup({ delay: null }),
  };
}

function balanceInput(): HTMLInputElement {
  return document.querySelector('input[name="balance"]') as HTMLInputElement;
}

function observedDateInput(): HTMLInputElement {
  return document.querySelector('input[name="observedDate"]') as HTMLInputElement;
}

function allocationInputs(): HTMLInputElement[] {
  return Array.from(document.querySelectorAll('input[name^="allocation-"]')) as HTMLInputElement[];
}

function periodInputs(): HTMLInputElement[] {
  return Array.from(document.querySelectorAll('input[name^="period-"]')) as HTMLInputElement[];
}

describe('HB-030 simplified confirmations and guided month start', () => {
  it('HB30-S01(a) routine update without future rows uses 0 checkboxes, 1 preview -> 1 confirm, and invalidates review on edit', async () => {
    const ctx = buildContext({
      today: '2026-12-07',
      observedDate: '2026-12-06',
      balanceCents: '90000',
      allocations: { '2026-12': '90000' },
      obligations: [namedObligation('59000', '2026-12', 'Internet')],
      savings: [namedSaving('15000', '2026-12', 'Laptop')],
    });
    const { seed, actions, t, user } = renderBudget(ctx, { locale: 'ru' });

    expect(isAutoEligibleSeed(seed)).toBe(true);
    expect(screen.queryAllByRole('checkbox')).toHaveLength(0);

    // Direct makeBudgetCommand without explicit preview click remains strict
    const rawForm = initialForm(seed);
    expect(rawForm.vectorConfirmed).toBe(false);
    expect(parseBudgetDraft(makeBudgetCommand(seed, rawForm, 'ru', id()).payload)).toEqual({
      ok: false,
      code: 'INVALID_INPUT',
    });

    await user.clear(balanceInput());
    await user.type(balanceInput(), '850.00');
    expect(screen.queryAllByRole('checkbox')).toHaveLength(0);
    expect(allocationInputs()).toHaveLength(0);

    const previewBtn = screen.getByRole('button', { name: /Проверить обновление: остаток/ });
    expect(previewBtn.textContent).toContain('850,00');
    await user.click(previewBtn);

    const confirmBtn = await screen.findByRole('button', { name: /Сохранить остаток/ });
    expect(confirmBtn.textContent).toContain('850,00');
    expect(actions.preview).toHaveBeenCalledTimes(1);
    expect(actions.confirm).not.toHaveBeenCalled();

    const previewedCmd = vi.mocked(actions.preview).mock.calls[0][0] as {
      payload: {
        completeVectorConfirmed: boolean;
        checkpoint: { balanceCents: string; allocations: { period: string; amountCents: string }[] };
      };
    };
    expect(previewedCmd.payload.completeVectorConfirmed).toBe(true);
    expect(previewedCmd.payload.checkpoint.balanceCents).toBe('85000');
    expect(previewedCmd.payload.checkpoint.allocations).toEqual([{ period: '2026-12', amountCents: '85000' }]);

    const reviewPayload = (await vi.mocked(actions.preview).mock.results[0].value).value.payload.review.financial;
    expect(reviewPayload.projection.safe.safeAvailable).toBe('11000');
    expect(reviewPayload.projection.safe.safeDailyLimit).toBe('440');

    // Editing after preview clears reviewed state
    await user.type(balanceInput(), '1');
    expect(screen.queryByRole('button', { name: /Сохранить остаток/ })).toBeNull();

    await user.clear(balanceInput());
    await user.type(balanceInput(), '850.00');
    await user.click(screen.getByRole('button', { name: /Проверить обновление: остаток/ }));
    await user.click(await screen.findByRole('button', { name: /Сохранить остаток/ }));
    await screen.findByText(t.saved);
    expect(actions.confirm).toHaveBeenCalledTimes(1);
  });

  it('HB30-S01(b) preserves HB-028 future-row protection and auto-expands allocation inputs with 0 checkboxes', async () => {
    const ctx = buildContext({
      today: '2026-12-07',
      observedDate: '2026-12-06',
      balanceCents: '90000',
      allocations: { '2026-12': '80000', '2027-01': '10000' },
      obligations: [namedObligation('59000', '2026-12', 'Internet')],
      savings: [namedSaving('15000', '2026-12', 'Laptop')],
    });
    const { seed, actions, t, user } = renderBudget(ctx, { locale: 'ru' });

    expect(isAutoEligibleSeed(seed)).toBe(false);
    expect(screen.queryAllByRole('checkbox')).toHaveLength(0);
    expect(allocationInputs().map((i) => i.value)).toEqual(['800.00', '100.00']);

    await user.clear(balanceInput());
    await user.type(balanceInput(), '850.00');
    // HB-028 must NOT overwrite existing manual/future rows
    expect(allocationInputs().map((i) => i.value)).toEqual(['800.00', '100.00']);

    // Error keeps inputs expanded
    await user.click(screen.getByRole('button', { name: /Проверить обновление: остаток/ }));
    await screen.findByRole('alert');
    expect(allocationInputs()).toHaveLength(2);

    await user.clear(allocationInputs()[0]);
    await user.type(allocationInputs()[0], '750.00');
    await user.click(screen.getByRole('button', { name: /Проверить обновление: остаток/ }));
    await user.click(await screen.findByRole('button', { name: /Сохранить остаток/ }));
    await screen.findByText(t.saved);

    const previewedCmd = vi.mocked(actions.preview).mock.calls[0][0] as {
      payload: { checkpoint: { allocations: { period: string; amountCents: string }[] } };
    };
    expect(previewedCmd.payload.checkpoint.allocations).toEqual([
      { period: '2026-12', amountCents: '75000' },
      { period: '2027-01', amountCents: '10000' },
    ]);
    const reviewPayload = (await vi.mocked(actions.preview).mock.results[0].value).value.payload.review.financial;
    expect(reviewPayload.projection.safe.safeDailyLimit).toBe('40');
  });

  it('HB30-S02(a) FRESH_START uses 0 checkboxes when future cents match (including "100" === "100.00")', async () => {
    const ctx = buildContext({
      today: '2026-12-06',
      observedDate: '2026-11-20',
      balanceCents: '100000',
      allocations: { '2026-11': '90000', '2027-01': '10000' },
      obligations: [
        namedObligation('4500', '2026-11', 'Интернет'),
        namedObligation('3000', '2026-12', 'Связь'),
      ],
      savings: [namedSaving('15000', '2026-11', 'Ноутбук')],
    });

    const branchA = renderBudget(ctx, { locale: 'ru' });
    await branchA.user.clear(balanceInput());
    await branchA.user.type(balanceInput(), '900.00');
    await branchA.user.click(screen.getByRole('button', { name: branchA.t.startFresh }));
    expect(screen.queryAllByRole('checkbox')).toHaveLength(0);
    expect(screen.getByText(/Обнулятся прошлые распределения/)).toBeTruthy();
    expect(screen.getByText(/Интернет/)).toBeTruthy();
    expect(screen.getByText(/Ноутбук/)).toBeTruthy();

    // Editing "100.00" to "100" (equal in bigint cents) must NOT trigger D41 checkbox
    await branchA.user.click(screen.getByRole('button', { name: branchA.t.editAllocations }));
    await branchA.user.clear(allocationInputs()[2]);
    await branchA.user.type(allocationInputs()[2], '100');
    expect(screen.queryByRole('checkbox', { name: /Подтверждаю изменение будущих месяцев/ })).toBeNull();

    const fsPreviewBtn = screen.getByRole('button', { name: /Проверить начало/ });
    await branchA.user.click(fsPreviewBtn);
    await branchA.user.click(await screen.findByRole('button', { name: /Подтвердить начало/ }));
    await screen.findByText(branchA.t.saved);
  });

  it('HB30-S02(b) FRESH_START shows 1 conditional futureConfirmed checkbox when future changes in cents and blocks FUTURE_ALLOCATION_REVIEW_REQUIRED with focus', async () => {
    const ctx = buildContext({
      today: '2026-12-06',
      observedDate: '2026-11-20',
      balanceCents: '100000',
      allocations: { '2026-11': '90000', '2027-01': '10000' },
      obligations: [namedObligation('4500', '2026-11', 'Интернет')],
      savings: [namedSaving('15000', '2026-11', 'Ноутбук')],
    });

    const branchB = renderBudget(ctx, { locale: 'ru' });
    await branchB.user.clear(balanceInput());
    await branchB.user.type(balanceInput(), '900.00');
    await branchB.user.click(screen.getByRole('button', { name: branchB.t.startFresh }));
    await branchB.user.click(screen.getByRole('button', { name: branchB.t.editAllocations }));
    await branchB.user.clear(allocationInputs()[1]);
    await branchB.user.type(allocationInputs()[1], '850.00');
    await branchB.user.clear(allocationInputs()[2]);
    await branchB.user.type(allocationInputs()[2], '50.00');

    const futureCheckbox = screen.getByRole('checkbox', { name: /Подтверждаю изменение будущих месяцев/ }) as HTMLInputElement;
    expect(futureCheckbox.checked).toBe(false);
    expect(screen.getByText(/100,00.*50,00/)).toBeTruthy();

    // Strict makeBudgetCommand refuses without futureConfirmed
    const strictForm = {
      ...initialForm(branchB.seed),
      mode: 'FRESH_START' as const,
      balance: '900.00',
      allocations: [
        { key: '0', period: '2026-11', amount: '0.00' },
        { key: '1', period: '2026-12', amount: '850.00' },
        { key: '2', period: '2027-01', amount: '50.00' },
      ],
    };
    expect(() => makeBudgetCommand(branchB.seed, withExplicitPreviewConsents(branchB.seed, strictForm, 'ru'), 'ru', id()))
      .toThrow('FUTURE_ALLOCATION_REVIEW_REQUIRED');

    await branchB.user.click(screen.getByRole('button', { name: /Проверить начало/ }));
    expect(await screen.findByText(branchB.t.errors.futureReview)).toBeTruthy();
    expect(document.activeElement).toBe(futureCheckbox);

    await branchB.user.click(futureCheckbox);
    await branchB.user.click(screen.getByRole('button', { name: /Проверить начало/ }));
    const reviewResultB = (await vi.mocked(branchB.actions.preview).mock.results[0].value).value.payload.review.financial;
    expect(reviewResultB.projection.safe.safeAvailable).toBe('65500');
    expect(reviewResultB.projection.safe.safeDailyLimit).toBe('2519');

    // Verify pure cents comparison for added/removed future period rows
    expect(computeFutureAllocationDiffs(
      branchB.seed,
      [
        { key: '0', period: '2026-11', amount: '0' },
        { key: '1', period: '2026-12', amount: '900' },
      ],
      'ru',
    )).toEqual([{ period: '2027-01', beforeCents: '10000', afterCents: '0' }]);
    expect(computeFutureAllocationDiffs(
      branchB.seed,
      [
        { key: '0', period: '2026-11', amount: '0' },
        { key: '1', period: '2026-12', amount: '800' },
        { key: '2', period: '2027-01', amount: '100' },
        { key: '3', period: '2027-02', amount: '25.50' },
      ],
      'ru',
    )).toEqual([{ period: '2027-02', beforeCents: '0', afterCents: '2550' }]);
  });

  it('HB30-S02(c) distinguishes DEFER, CARRY (actual & reuse), and D-10 orthogonal payment', async () => {
    const ctx = buildContext({
      today: '2026-12-06',
      observedDate: '2026-11-20',
      balanceCents: '100000',
      allocations: { '2026-11': '90000', '2027-01': '10000' },
      obligations: [
        namedObligation('4500', '2026-11', 'Интернет'),
        namedObligation('3000', '2026-12', 'Связь'),
      ],
      savings: [namedSaving('15000', '2026-11', 'Ноутбук')],
    });

    const branchC = renderBudget(ctx, { locale: 'ru' });
    await branchC.user.click(screen.getByRole('button', { name: branchC.t.otherActions }));
    await branchC.user.click(screen.getByRole('combobox', { name: branchC.t.mode }));
    await branchC.user.click(screen.getByRole('option', { name: branchC.t.modeLabel.DEFER }));
    expect(screen.getByText(/Финансирование прошлых обязательств и накоплений остаётся на месте/)).toBeTruthy();
    await branchC.user.clear(balanceInput());
    await branchC.user.type(balanceInput(), '900.00');
    await branchC.user.click(screen.getByRole('button', { name: branchC.t.addMonth }));
    fireEvent.change(periodInputs()[2], { target: { value: '2026-12' } });
    await branchC.user.clear(allocationInputs()[0]);
    await branchC.user.type(allocationInputs()[0], '400.00');
    await branchC.user.type(allocationInputs()[2], '400.00');
    await branchC.user.click(screen.getByRole('button', { name: /Проверить обновление без переноса/ }));
    const deferCmd = vi.mocked(branchC.actions.preview).mock.calls[0][0] as {
      payload: { allocationChange: { mode: string; fundingRefs: unknown[] } };
    };
    expect(deferCmd.payload.allocationChange.mode).toBe('DEFER');
    expect(deferCmd.payload.allocationChange.fundingRefs).toEqual([]);

    // Switch to CARRY + reuse = true
    await branchC.user.click(screen.getByRole('combobox', { name: branchC.t.mode }));
    await branchC.user.click(screen.getByRole('option', { name: branchC.t.modeLabel.CARRY }));
    const sourceInput = document.querySelector('input[type="month"]') as HTMLInputElement;
    fireEvent.change(sourceInput, { target: { value: '2026-11' } });
    await branchC.user.click(screen.getByRole('checkbox', { name: branchC.t.reuse }));
    expect(screen.getByRole('button', { name: /без новой проверки карты/ })).toBeTruthy();

    // Switch back to CARRY actual + disjoint D-10 PAID on 'Связь' (already in 2026-12) with changed B (970.00)
    await branchC.user.click(screen.getByRole('checkbox', { name: branchC.t.reuse }));
    await branchC.user.clear(balanceInput());
    await branchC.user.type(balanceInput(), '970.00');
    await branchC.user.clear(allocationInputs()[0]);
    await branchC.user.type(allocationInputs()[0], '0.00');
    await branchC.user.clear(allocationInputs()[2]);
    await branchC.user.type(allocationInputs()[2], '870.00');
    await branchC.user.click(screen.getByRole('button', { name: branchC.t.addObligation }));
    const group = screen.getByRole('group', { name: branchC.t.obligation });
    await branchC.user.click(within(group).getByRole('combobox', { name: branchC.t.identity }));
    await branchC.user.click(screen.getByRole('option', { name: /Связь/ }));
    await branchC.user.click(within(group).getByRole('combobox', { name: branchC.t.actionLabel }));
    await branchC.user.click(screen.getByRole('option', { name: branchC.t.action.PAID }));
    expect(screen.queryByRole('checkbox', { name: /Подтверждаю: карта реально проверена/ })).toBeNull();
    await branchC.user.click(screen.getByRole('button', { name: /Проверить перенос из .* и оплату/ }));
    expect(await screen.findByRole('button', { name: /Подтвердить перенос из/ })).toBeTruthy();
  });

  it('HB30-S03 repeated same-day update has 0 checkboxes, distinguishes STALE_REVISION vs ORDERING_CONFLICT, and keeps 1 checkbox in reuse', async () => {
    const ctx = buildContext({
      today: '2026-12-06',
      observedDate: '2026-12-06',
      balanceCents: '90000',
      allocations: { '2026-12': '90000' },
    });
    const staleConfirm = vi.fn(async () => ({ ok: false as const, code: 'STALE_REVISION' as const }));
    const run1 = renderBudget(ctx, { locale: 'ru', withPlacement: true, overrides: { confirm: staleConfirm } });

    expect(screen.queryAllByRole('checkbox')).toHaveLength(0);
    expect(screen.getByText(run1.t.sameDayHint)).toBeTruthy();

    await run1.user.clear(balanceInput());
    await run1.user.type(balanceInput(), '880.00');
    await run1.user.click(screen.getByRole('button', { name: /Проверить обновление: остаток/ }));
    const cmd = vi.mocked(run1.actions.preview).mock.calls[0][0] as {
      payload: { checkpoint: { placement: { expectedOrderingRevisionId: string } | null } };
    };
    expect(cmd.payload.checkpoint.placement?.expectedOrderingRevisionId).toBe(run1.seed.placement?.id);

    await run1.user.click(await screen.findByRole('button', { name: /Сохранить остаток/ }));
    expect(await screen.findByText(run1.t.errors.stale)).toBeTruthy();
    cleanup();

    const orderingConfirm = vi.fn(async () => ({ ok: false as const, code: 'ORDERING_CONFLICT' as const }));
    const run2 = renderBudget(ctx, { locale: 'ru', withPlacement: true, overrides: { confirm: orderingConfirm } });
    await run2.user.click(screen.getByRole('button', { name: /Проверить обновление: остаток/ }));
    await run2.user.click(await screen.findByRole('button', { name: /Сохранить остаток/ }));
    expect(await screen.findByText(run2.t.errors.ordering)).toBeTruthy();

    // Rare REDISTRIBUTE mode (reuse = true && !mode) retains 1 unchangedFunding checkbox
    await run2.user.click(screen.getByRole('button', { name: run2.t.otherActions }));
    await run2.user.click(screen.getByRole('checkbox', { name: run2.t.reuse }));
    expect((screen.getByRole('checkbox', { name: run2.t.unchangedFundingConsent }) as HTMLInputElement).checked).toBe(false);
  });

  it('HB30-S04a D44 proactive split + Step 1 receipt + fresh actions.load() Step 2 for OBLIGATION and SAVING (incl. load failure)', async () => {
    const startCtx = buildContext({
      today: '2026-12-06',
      observedDate: '2026-11-20',
      balanceCents: '50000',
      allocations: { '2026-11': '50000' },
      obligations: [namedObligation('50000', '2026-11', 'Аренда')],
      savings: [namedSaving('15000', '2026-11', 'Ноутбук')],
    });
    const afterTransitionSeed: UpdateSeed = {
      ...toSeed(startCtx),
      revision: '2',
      knowledgeCut: '2',
      allocations: [
        { period: '2026-11', amountCents: '0' },
        { period: '2026-12', amountCents: '50000' },
      ],
      placement: { id: id(), afterPositionId: id() },
      obligations: toSeed(startCtx).obligations.map((o) => ({
        ...o,
        id: id(),
        fundingPeriod: '2026-12',
      })),
      savings: toSeed(startCtx).savings.map((s) => ({
        ...s,
        id: id(),
        fundingPeriod: '2026-12',
      })),
    };

    const loadMock = vi.fn()
      .mockResolvedValueOnce({ ok: false as const, code: 'STORAGE_ERROR' as const })
      .mockResolvedValueOnce({ ok: true as const, value: wire(afterTransitionSeed) });

    const f = renderBudget(startCtx, { locale: 'ru', overrides: { load: loadMock } });

    await f.user.click(screen.getByRole('button', { name: f.t.startFresh }));
    await f.user.click(screen.getByRole('button', { name: f.t.addObligation }));
    const obGroup = screen.getByRole('group', { name: f.t.obligation });
    await f.user.click(within(obGroup).getByRole('combobox', { name: f.t.identity }));
    await f.user.click(screen.getByRole('option', { name: /Аренда/ }));
    await f.user.click(within(obGroup).getByRole('combobox', { name: f.t.actionLabel }));
    await f.user.click(screen.getByRole('option', { name: f.t.action.PAID }));

    // Proactive D44 warning + 1 split button
    expect(screen.getByText(/можно в два шага/)).toBeTruthy();

    // Without splitting (even with BR-02 checked), server still refuses SAME_IDENTITY_COMPOUND_NOT_SUPPORTED
    await f.user.click(screen.getByRole('checkbox', { name: /Подтверждаю: карта реально проверена/ }));
    await f.user.click(screen.getByRole('button', { name: /Проверить начало/ }));
    expect(await screen.findByText(f.t.errors.compound)).toBeTruthy();

    // Apply split helper -> removes conflicting edit from step 1, stores intended edit for step 2, 0 checkboxes left
    await f.user.click(screen.getByRole('button', { name: f.t.d44SplitAction }));
    expect(screen.queryByRole('group', { name: f.t.obligation })).toBeNull();
    expect(screen.queryAllByRole('checkbox')).toHaveLength(0);

    await f.user.click(screen.getByRole('button', { name: /Проверить начало/ }));
    await f.user.click(await screen.findByRole('button', { name: /Подтвердить начало/ }));
    await screen.findByText(f.t.saved);

    // Exactly ONE contextual Step-2 button (never a row of buttons for every transferred item)
    const step2Buttons = screen.getAllByRole('button', { name: /Перейти ко 2-му шагу:/ });
    expect(step2Buttons).toHaveLength(1);
    expect(step2Buttons[0].textContent).toContain('Аренда');

    // Negative branch: actions.load() failure keeps Step 1 receipt successful and reports Step 2 not executed
    await f.user.click(step2Buttons[0]);
    expect(await screen.findByText(f.t.d44Step2LoadFailed)).toBeTruthy();
    expect(screen.getByText(f.t.saved)).toBeTruthy();
    expect(f.actions.confirm).toHaveBeenCalledTimes(1);

    // Positive branch: fresh actions.load() prepares clean Step 2 form with new revision/id, NEVER auto-commits
    await f.user.click(screen.getByRole('button', { name: /Перейти ко 2-му шагу:/ }));
    expect(loadMock).toHaveBeenCalledTimes(2);
    expect(f.actions.confirm).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('checkbox', { name: f.t.orderConsent })).toBeNull();
    expect(screen.getByRole('checkbox', { name: /Подтверждаю: карта реально проверена/ })).toBeTruthy();
    expect(screen.getByRole('group', { name: f.t.obligation })).toBeTruthy();
    cleanup();

    // Verify D44 split + fresh actions.load() also works for SAVING
    const savingLoadMock = vi.fn().mockResolvedValueOnce({ ok: true as const, value: wire(afterTransitionSeed) });
    const fs = renderBudget(startCtx, { locale: 'ru', overrides: { load: savingLoadMock } });
    await fs.user.click(screen.getByRole('button', { name: fs.t.startFresh }));
    await fs.user.click(screen.getByRole('button', { name: fs.t.addSaving }));
    const svGroup = screen.getByRole('group', { name: fs.t.saving });
    await fs.user.click(within(svGroup).getByRole('combobox', { name: fs.t.identity }));
    await fs.user.click(screen.getByRole('option', { name: /Ноутбук/ }));
    await fs.user.click(within(svGroup).getByRole('combobox', { name: fs.t.actionLabel }));
    await fs.user.click(screen.getByRole('option', { name: fs.t.action.PARTIAL_RELEASE }));
    await fs.user.type(within(svGroup).getByRole('textbox', { name: fs.t.amount }), '50.00');
    await fs.user.click(screen.getByRole('button', { name: fs.t.d44SplitAction }));
    await fs.user.click(screen.getByRole('button', { name: /Проверить начало/ }));
    await fs.user.click(await screen.findByRole('button', { name: /Подтвердить начало/ }));
    await fs.user.click(await screen.findByRole('button', { name: /Перейти ко 2-му шагу:.*Ноутбук/ }));
    expect(savingLoadMock).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('group', { name: fs.t.saving })).toBeTruthy();
  });

  it('HB30-S04b/c hides BR-02 checkbox only for valid changed TRACKED_CARD balance with priorKnown; shows 1 honest checkbox for invalid B, OUTSIDE_TRACKED_CARD+reason, and !priorKnown', async () => {
    // S04b: TRACKED_CARD with changed B (1000.00 -> 500.00) & priorKnown -> 0 checkboxes
    const ctxB = buildContext({
      today: '2026-12-06',
      observedDate: '2026-12-01',
      balanceCents: '100000',
      allocations: { '2026-12': '100000' },
      obligations: [namedObligation('50000', '2026-12', 'Аренда')],
    });
    const runB = renderBudget(ctxB, { locale: 'ru' });
    await runB.user.clear(balanceInput());
    await runB.user.type(balanceInput(), '500.00');
    await runB.user.click(screen.getByRole('button', { name: runB.t.addObligation }));
    const groupB = screen.getByRole('group', { name: runB.t.obligation });
    await runB.user.click(within(groupB).getByRole('combobox', { name: runB.t.identity }));
    await runB.user.click(screen.getByRole('option', { name: /Аренда/ }));
    await runB.user.click(within(groupB).getByRole('combobox', { name: runB.t.actionLabel }));
    await runB.user.click(screen.getByRole('option', { name: runB.t.action.PAID }));

    expect(screen.queryAllByRole('checkbox')).toHaveLength(0);
    expect(screen.getByText(/Оплата с этой карты будет подтверждена вместе с новым остатком/)).toBeTruthy();

    await runB.user.click(screen.getByRole('button', { name: /Проверить оплату и новый остаток/ }));
    const reviewB = (await vi.mocked(runB.actions.preview).mock.results[0].value).value.payload.review.financial;
    expect(reviewB.projection.safe.safeAvailable).toBe('50000');
    expect(reviewB.projection.safe.safeDailyLimit).toBe('1923');

    // Invalid/empty B must NOT hide BR-02 checkbox
    await runB.user.clear(balanceInput());
    expect(screen.getByRole('checkbox', { name: /Подтверждаю: карта реально проверена/ })).toBeTruthy();

    // OUTSIDE_TRACKED_CARD must NOT hide BR-02 checkbox and reveals required reason
    await runB.user.type(balanceInput(), '1000.00');
    await runB.user.click(within(groupB).getByRole('combobox', { name: runB.t.paymentSource }));
    await runB.user.click(screen.getByRole('option', { name: runB.t.outsideCard }));
    expect(screen.getByText(runB.t.paymentOutsideWarning)).toBeTruthy();
    expect(screen.getByText(runB.t.outsideReasonRequired)).toBeTruthy();
    const reasonField = document.querySelector('input[name="reason"]') as HTMLInputElement;
    expect(reasonField).toBeTruthy();

    // Missing reason when checkbox is checked focuses reason with PAYMENT_CONFIRMATION_REQUIRED
    await runB.user.click(screen.getByRole('checkbox', { name: /Подтверждаю: карта реально проверена/ }));
    await runB.user.click(screen.getByRole('button', { name: /Проверить оплату и подтверждённый остаток/ }));
    expect(await screen.findByText(runB.t.errors.payment)).toBeTruthy();
    expect(document.activeElement).toBe(reasonField);

    // Valid OUTSIDE_TRACKED_CARD positive branch: reason filled + BR-02 checked + unchanged B succeeds
    await runB.user.type(reasonField, 'Наличные');
    await runB.user.click(screen.getByRole('checkbox', { name: /Подтверждаю: карта реально проверена/ }));
    await runB.user.click(screen.getByRole('button', { name: /Проверить оплату и подтверждённый остаток/ }));
    await runB.user.click(await screen.findByRole('button', { name: /Подтвердить оплату и остаток/ }));
    await screen.findByText(runB.t.saved);
    const outsideCmd = vi.mocked(runB.actions.confirm).mock.calls[0][0] as {
      payload: {
        draft: {
          checkpoint: { balanceCents: string };
          obligations: { payment: { source: string; bankStateAffirmed: boolean; unchangedBalanceAcknowledged: boolean } }[];
        };
      };
    };
    expect(outsideCmd.payload.draft.checkpoint.balanceCents).toBe('100000');
    expect(outsideCmd.payload.draft.obligations[0].payment).toEqual({
      source: 'OUTSIDE_TRACKED_CARD',
      bankStateAffirmed: true,
      unchangedBalanceAcknowledged: true,
    });
    cleanup();

    // S04c: authentic two-checkpoint retrospective fixture (C1=100000 on Dec 1, no events Dec 3, C2=100000 on Dec 6)
    const ctxC1 = buildContext({
      today: '2026-12-06',
      observedDate: '2026-12-01',
      balanceCents: '100000',
      allocations: { '2026-12': '100000' },
      obligations: [namedObligation('50000', '2026-12', 'Аренда')],
    });
    let liveCtxC = applied(
      ctxC1,
      value(planBudgetUpdate(ctxC1, value(parseBudgetDraft(draft(ctxC1, checkpoint('2026-12-06', '100000', { '2026-12': '100000' })))), coordinates(2n))),
    );
    const runC = renderBudget(liveCtxC, {
      locale: 'ru',
      overrides: {
        confirm: vi.fn(async (input: unknown) => {
          const command = input as { payload: { draft: unknown } };
          const planned = value(planBudgetUpdate(liveCtxC, value(parseBudgetDraft(command.payload.draft)), coordinates(3n)));
          liveCtxC = applied(liveCtxC, planned);
          return { ok: true as const, value: { updateId: id(), recordedSeq: '3', aggregateRevision: '3' } };
        }),
      },
    });
    expect(isPriorBankKnown(runC.seed, '2026-12-03')).toBe(false);
    expect(isPriorBankKnown(runC.seed, '2026-12-06')).toBe(true);

    fireEvent.change(observedDateInput(), { target: { value: '2026-12-03' } });
    await runC.user.click(screen.getByRole('button', { name: runC.t.addObligation }));
    const groupC = screen.getByRole('group', { name: runC.t.obligation });
    await runC.user.click(within(groupC).getByRole('combobox', { name: runC.t.identity }));
    await runC.user.click(screen.getByRole('option', { name: /Аренда/ }));
    await runC.user.click(within(groupC).getByRole('combobox', { name: runC.t.actionLabel }));
    await runC.user.click(screen.getByRole('option', { name: runC.t.action.PAID }));

    expect(screen.getByText(/Для выбранной даты предыдущая проверка карты не определена/)).toBeTruthy();
    const br02Check = screen.getByRole('checkbox', { name: /Подтверждаю: карта реально проверена/ }) as HTMLInputElement;
    expect(br02Check.checked).toBe(false);
    await runC.user.click(screen.getByRole('button', { name: /Проверить оплату и подтверждённый остаток/ }));
    expect(await screen.findByText(runC.t.errors.payment)).toBeTruthy();
    expect(runC.actions.preview).not.toHaveBeenCalled();

    // Checked BR-02 consent reaches real domain planner on observedDate=2026-12-03 and preserves newer C2=2026-12-06
    await runC.user.click(br02Check);
    await runC.user.click(screen.getByRole('button', { name: /Проверить оплату и подтверждённый остаток/ }));
    await runC.user.click(await screen.findByRole('button', { name: /Подтвердить оплату и остаток/ }));
    await screen.findByText(runC.t.saved);
    const currentAfterRetro = [...liveCtxC.history.checkpoints]
      .sort((a, b) => a.observedDate.localeCompare(b.observedDate))
      .at(-1);
    expect(currentAfterRetro?.observedDate).toBe('2026-12-06');
    expect(currentAfterRetro?.balanceCents).toBe(100000n);
    expect(liveCtxC.history.checkpoints.some((c) => c.observedDate === '2026-12-03')).toBe(true);
    expect(liveCtxC.obligations.at(-1)?.status).toBe('PAID');
    const retroProj = value(projectAccount(toForecastState(liveCtxC), forecastDay('2026-12-06')));
    expect(retroProj.kind === 'ACCOUNT_ESTIMATE' && retroProj.bank.observedDate).toBe('2026-12-06');
    expect(retroProj.kind === 'ACCOUNT_ESTIMATE' && retroProj.currentLiquidity.safeAvailable).toBe(100000n);
    expect(retroProj.kind === 'ACCOUNT_ESTIMATE' && retroProj.currentLiquidity.safeDailyLimit).toBe(3846n);

    // Pure predicate verification
    const req = evaluatePaymentConfirmationRequirement(runC.seed, {
      ...initialForm(runC.seed),
      observedDate: '2026-12-03',
      balance: '500.00',
      edits: [{
        key: 'e1',
        kind: 'OBLIGATION',
        identityId: runC.seed.obligations[0].obligationId,
        action: 'PAID',
        title: 'Аренда',
        amount: '500.00',
        period: '2026-12',
        dueDate: '',
        bankDate: '',
        isPossible: false,
        reserveFull: true,
        source: 'TRACKED_CARD',
      }],
    }, 'ru');
    expect(req.priorKnown).toBe(false);
    expect(req.canHideCheckbox).toBe(false);
    expect(req.mode).toBe('UNKNOWN_PRIOR');
  });

  it('HB30-S05 ManagementScreen anchor + revision-guarded UNPAID same-title debt hint in TemplateScreen', async () => {
    const baseS = forecastState(100000n, { '2026-12': 100000n }, [
      { ...forecastObligation(4500n, '2026-12'), title: 'Интернет', originPeriod: '2026-11' as never },
    ], [
      { ...forecastSaving(15000n, '2026-12'), title: 'Ноутбук' },
    ]);
    const s = {
      ...baseS,
      provenance: { ...baseS.provenance, historicalThroughDate: forecastDay('2026-12-06') },
    };
    const listData = wire({
      scopeKey: 'owner-1:account-1',
      revision: '5',
      knowledgeCut: '5',
      today: '2026-12-06',
      obligations: s.obligations,
      savings: s.savings,
      projection: forecastValue(projectAccount(s, forecastDay('2026-12-06'))),
    }) as unknown as ManagementList;
    const templateSeed: TemplateSeed = {
      schemaVersion: 1,
      revision: '5',
      today: '2026-12-06',
      originPeriod: '2026-12',
      configs: [
        { id: id(), version: id(), title: 'Интернет', amountCents: '4500', enabled: true },
        { id: id(), version: id(), title: 'Садик', amountCents: '5000', enabled: true },
      ],
      offers: [
        { id: id(), version: id(), title: 'Интернет', amountCents: '4500', enabled: true },
        { id: id(), version: id(), title: 'Садик', amountCents: '5000', enabled: true },
      ],
      decisions: [],
      placement: null,
    };
    const mgmtActions: ManagementActions = {
      load: vi.fn(async () => ({
        ok: true as const,
        value: wire({ ...listData, revision: '6', knowledgeCut: '6' }) as unknown as ManagementList,
      })),
      history: vi.fn(),
      propose: vi.fn(),
    };
    const tmplActions: TemplateActions = { load: vi.fn(), commit: vi.fn(), status: vi.fn() };
    const activeObligations = {
      scopeKey: 'owner-1:account-1',
      revision: '5',
      items: [{
        obligationId: id(),
        title: 'Интернет',
        originPeriod: '2026-11',
        fundingPeriod: '2026-12',
        outstanding: '4500',
      }],
    };
    const user = userEvent.setup({ delay: null });

    const view = render(
      <NextIntlClientProvider locale="ru" messages={catalogs.ru} timeZone="Europe/Berlin">
        <AppThemeProvider>
          <ManagementScreen initial={listData} kind="OBLIGATION" actions={mgmtActions} />
          <TemplateScreen
            today="2026-12-06"
            initial={{ ok: true, value: wire(templateSeed) }}
            activeObligations={activeObligations}
            scopeKey="owner-1:account-1"
            actions={tmplActions}
          />
        </AppThemeProvider>
      </NextIntlClientProvider>,
    );

    const anchor = screen.getByRole('link', { name: catalogs.ru.management.monthlyOffersAnchor });
    expect(anchor.getAttribute('href')).toBe('#monthly-offers');
    expect(document.getElementById('monthly-offers')).toBeTruthy();
    expect(mgmtActions.load).not.toHaveBeenCalled();

    // Matching scope & revision shows UNPAID debt hint for Интернет
    expect(screen.getByText(/Уже есть активный счёт «Интернет»/)).toBeTruthy();
    expect(screen.getAllByText(/Если платёж уже оплачен и учтён в остатке карты/).length).toBe(2);

    // Fail-closed: omitted or mismatched scopeKey suppresses hints even when revisions match
    view.unmount();
    const viewNoScope = render(
      <NextIntlClientProvider locale="ru" messages={catalogs.ru} timeZone="Europe/Berlin">
        <AppThemeProvider>
          <TemplateScreen
            today="2026-12-06"
            initial={{ ok: true, value: wire(templateSeed) }}
            activeObligations={activeObligations}
            actions={tmplActions}
          />
        </AppThemeProvider>
      </NextIntlClientProvider>,
    );
    expect(screen.queryByText(/Уже есть активный счёт «Интернет»/)).toBeNull();
    viewNoScope.unmount();

    const viewMismatchScope = render(
      <NextIntlClientProvider locale="ru" messages={catalogs.ru} timeZone="Europe/Berlin">
        <AppThemeProvider>
          <TemplateScreen
            today="2026-12-06"
            initial={{ ok: true, value: wire(templateSeed) }}
            activeObligations={activeObligations}
            scopeKey="owner-1:other-account"
            actions={tmplActions}
          />
        </AppThemeProvider>
      </NextIntlClientProvider>,
    );
    expect(screen.queryByText(/Уже есть активный счёт «Интернет»/)).toBeNull();
    viewMismatchScope.unmount();

    // Diverged template revision hides stale debt hint
    const viewDiverged = render(
      <NextIntlClientProvider locale="ru" messages={catalogs.ru} timeZone="Europe/Berlin">
        <AppThemeProvider>
          <TemplateScreen
            today="2026-12-06"
            initial={{ ok: true, value: wire({ ...templateSeed, revision: '6' }) }}
            activeObligations={activeObligations}
            scopeKey="owner-1:account-1"
            actions={tmplActions}
          />
        </AppThemeProvider>
      </NextIntlClientProvider>,
    );
    expect(screen.queryByText(/Уже есть активный счёт «Интернет»/)).toBeNull();
    viewDiverged.unmount();

    // Matching scope & revision shows hint, then manual ManagementScreen refresh observes revision=6 -> suppresses stale hint
    render(
      <NextIntlClientProvider locale="ru" messages={catalogs.ru} timeZone="Europe/Berlin">
        <AppThemeProvider>
          <ManagementScreen initial={listData} kind="OBLIGATION" actions={mgmtActions} />
          <TemplateScreen
            today="2026-12-06"
            initial={{ ok: true, value: wire(templateSeed) }}
            activeObligations={activeObligations}
            scopeKey="owner-1:account-1"
            actions={tmplActions}
          />
        </AppThemeProvider>
      </NextIntlClientProvider>,
    );
    expect(screen.getByText(/Уже есть активный счёт «Интернет»/)).toBeTruthy();
    await user.click(screen.getByRole('button', { name: catalogs.ru.management.refresh }));
    expect(mgmtActions.load).toHaveBeenCalledTimes(1);
    expect(screen.queryByText(/Уже есть активный счёт «Интернет»/)).toBeNull();
    // Recurring offers remain available independently (DECLINE / ACCEPT / Later)
    expect(screen.getAllByRole('button', { name: catalogs.ru.recurring.accept })).toHaveLength(2);
    expect(screen.getAllByRole('button', { name: catalogs.ru.recurring.decline })).toHaveLength(2);
  });

  it('HB30-S06 derives CURRENT month-start guidance without extra reads, keeps UNKNOWN in live SPA session, and resets on full reload (Q-HB17-03)', async () => {
    // Derived month-start guidance on / only in CURRENT mode when MONTH_REVIEW_REQUIRED or hasUnresolvedPast
    const basePastState = forecastState(100000n, { '2026-11': 100000n });
    const pastState = {
      ...basePastState,
      provenance: { ...basePastState.provenance, historicalThroughDate: forecastDay('2026-12-15') },
    };
    const currentView = dashboardPresentation(
      forecastValue(encodeProjection(forecastValue(projectAccount(pastState, forecastDay('2026-12-15'))))),
    );
    expect(currentView.kind === 'READY' && currentView.monthStartPending).toBe(true);

    // M5: explicit current-period query (?period=2026-12 -> PERIOD_ESTIMATE) also keeps monthStartPending
    const explicitCurrentWithOldAlloc = dashboardPresentation(
      forecastValue(encodeProjection(forecastValue(projectPeriod(pastState, forecastDay('2026-12-15'), '2026-12')))),
    );
    expect(explicitCurrentWithOldAlloc.kind === 'READY' && explicitCurrentWithOldAlloc.mode === 'CURRENT' && explicitCurrentWithOldAlloc.monthStartPending).toBe(true);

    const oldUnpaidState = forecastState(100000n, { '2026-12': 100000n }, [
      { ...forecastObligation(4500n, '2026-11'), title: 'Интернет' },
    ]);
    const explicitCurrentWithOldObligation = dashboardPresentation(
      forecastValue(encodeProjection(forecastValue(projectPeriod({
        ...oldUnpaidState,
        provenance: { ...oldUnpaidState.provenance, historicalThroughDate: forecastDay('2026-12-06') },
      }, forecastDay('2026-12-06'), '2026-12')))),
    );
    expect(explicitCurrentWithOldObligation.kind === 'READY' && explicitCurrentWithOldObligation.mode === 'CURRENT' && explicitCurrentWithOldObligation.monthStartPending).toBe(true);

    const futureView = dashboardPresentation(
      forecastValue(encodeProjection(forecastValue(projectPeriod(pastState, forecastDay('2026-12-15'), '2027-01')))),
    );
    expect(futureView.kind === 'READY' && futureView.mode === 'FUTURE' && futureView.monthStartPending).toBe(false);

    const periodView = dashboardPresentation(
      forecastValue(encodeProjection(forecastValue(projectPeriod(pastState, forecastDay('2026-12-15'), '2026-11')))),
    );
    expect(periodView.kind === 'READY' && periodView.monthStartPending).toBe(false);

    const r1 = render(
      <NextIntlClientProvider locale="ru" messages={catalogs.ru} timeZone="Europe/Berlin">
        <AppThemeProvider>
          <DashboardScreen view={currentView} base="/" />
        </AppThemeProvider>
      </NextIntlClientProvider>,
    );
    expect(screen.getByText(catalogs.ru.dashboard.monthStartTitle)).toBeTruthy();
    expect(screen.getByRole('link', { name: catalogs.ru.dashboard.monthStartOffersLink }).getAttribute('href')).toBe('/obligations#monthly-offers');
    r1.unmount();

    // Not shown on /months
    const r2 = render(
      <NextIntlClientProvider locale="ru" messages={catalogs.ru} timeZone="Europe/Berlin">
        <AppThemeProvider>
          <DashboardScreen view={currentView} base="/months" />
        </AppThemeProvider>
      </NextIntlClientProvider>,
    );
    expect(screen.queryByText(catalogs.ru.dashboard.monthStartTitle)).toBeNull();
    r2.unmount();

    // Live SPA UNKNOWN retention vs full reload (new BudgetDraftProvider)
    const ctx = buildContext({
      today: '2027-01-05',
      observedDate: '2026-11-20',
      balanceCents: '100000',
      allocations: { '2026-11': '40000', '2026-12': '60000' },
    });
    const seed = toSeed(ctx);
    const receipt = { updateId: id(), recordedSeq: '2', aggregateRevision: '2' };
    const actions: BudgetActions = {
      load: vi.fn(async () => ({ ok: true as const, value: wire(seed) })),
      preview: vi.fn(async (input: unknown) => {
        const command = input as { payload: unknown };
        const parsed = value(parseBudgetDraft(command.payload));
        const planned = value(planBudgetUpdate(ctx, parsed, coordinates(2n)));
        return {
          ok: true as const,
          value: wire({ ...(input as object), payload: { schemaVersion: 1, draft: command.payload, review: { financial: planned.review, reportImpact: [] }, proposalId: null } }),
        };
      }),
      confirm: vi.fn(async () => ({ ok: false as const, code: 'COMMIT_OUTCOME_UNKNOWN' as const })),
      status: vi.fn(async () => ({ ok: true as const, value: receipt })),
      history: vi.fn(async () => ({ ok: true as const, value: [] })),
    };
    const user = userEvent.setup({ delay: null });

    function SpaHost({ mounted }: { mounted: boolean }) {
      return (
        <NextIntlClientProvider locale="ru" messages={catalogs.ru} timeZone="Europe/Berlin">
          <AppThemeProvider>
            <BudgetDraftProvider>
              {mounted ? <UpdateBudgetScreen initialSeed={seed} actions={actions} scopeKey="s06" /> : <div>other-route</div>}
            </BudgetDraftProvider>
          </AppThemeProvider>
        </NextIntlClientProvider>
      );
    }

    const spa = render(<SpaHost mounted={true} />);
    await user.clear(balanceInput());
    await user.type(balanceInput(), '800.00');
    await user.click(screen.getByRole('button', { name: catalogs.ru.budgetUpdate.startFresh }));
    await user.click(screen.getByRole('button', { name: /Проверить начало/ }));
    await user.click(await screen.findByRole('button', { name: /Подтвердить начало/ }));
    await screen.findByRole('button', { name: catalogs.ru.budgetUpdate.checkResult });
    const originalCmd = vi.mocked(actions.confirm).mock.calls[0][0] as { requestId: string };

    // SPA unmount & remount inside same BudgetDraftProvider preserves UNKNOWN & requestId
    spa.rerender(<SpaHost mounted={false} />);
    spa.rerender(<SpaHost mounted={true} />);
    expect(balanceInput().value).toBe('800.00');
    expect(balanceInput().disabled).toBe(true);
    await user.click(screen.getByRole('button', { name: catalogs.ru.budgetUpdate.checkResult }));
    expect(actions.status).toHaveBeenCalledWith(originalCmd.requestId);
    spa.unmount();

    // Full reload (fresh BudgetDraftProvider) does NOT recover unsaved drafts or original requestId
    expect(localStorage.length).toBe(0);
    expect(sessionStorage.length).toBe(0);
    render(
      <NextIntlClientProvider locale="ru" messages={catalogs.ru} timeZone="Europe/Berlin">
        <AppThemeProvider>
          <BudgetDraftProvider>
            <UpdateBudgetScreen initialSeed={seed} actions={actions} scopeKey="s06" />
          </BudgetDraftProvider>
        </AppThemeProvider>
      </NextIntlClientProvider>,
    );
    expect(balanceInput().value).toBe('1000.00');
    expect(balanceInput().disabled).toBe(false);
    expect(screen.queryByRole('button', { name: catalogs.ru.budgetUpdate.checkResult })).toBeNull();
  });

  it.each([
    ['ru', 'light'],
    ['de', 'dark'],
    ['en', 'light'],
  ] as const)('HB30-S07 renders clean localized UI in %s (%s) without raw i18n keys', (locale, mode) => {
    localStorage.setItem('home-budget-mode', mode);
    const ctx = buildContext({
      today: '2026-12-06',
      observedDate: '2026-11-20',
      balanceCents: '100000',
      allocations: { '2026-11': '90000', '2027-01': '10000' },
      obligations: [namedObligation('4500', '2026-11', 'Internet')],
    });
    renderBudget(ctx, { locale });
    const bodyText = document.body.textContent ?? '';
    expect(bodyText).not.toMatch(/undefined|NaN|FUTURE_ALLOCATION_REVIEW_REQUIRED|SAME_IDENTITY_COMPOUND_NOT_SUPPORTED/);
    expect(screen.getByRole('button', { name: catalogs[locale].budgetUpdate.startFresh })).toBeTruthy();
  });

  it('HB30-S05 ObligationsPage calls management.list once on ACCOUNT and skips it on NO_ACCOUNT', async () => {
    vi.resetModules();
    const requirePageOwner = vi.fn().mockResolvedValue({ id: 'owner-1' });
    const resolveDashboardAccount = vi.fn();
    const managementList = vi.fn();
    const loadTemplates = vi.fn().mockResolvedValue({
      ok: true,
      value: {
        schemaVersion: 1,
        revision: '7',
        today: '2026-12-06',
        originPeriod: '2026-12',
        configs: [],
        offers: [],
        decisions: [],
        placement: null,
      },
    });
    vi.doMock('@/app/require-page-owner', () => ({ requirePageOwner }));
    vi.doMock('@/app/dashboard-account-boundary', () => ({ resolveDashboardAccount }));
    vi.doMock('@/app/management-boundary', () => ({
      management: { list: managementList, history: vi.fn(), proposeRelease: vi.fn() },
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
      getTranslations: async () => (key: string) => key,
    }));
    vi.doMock('@/features/management/management-screen', () => ({ ManagementScreen: () => null }));
    vi.doMock('@/features/recurring/template-screen', () => ({ TemplateScreen: () => null }));

    const { default: ObligationsPage } = await import('@/app/obligations/page');

    resolveDashboardAccount.mockResolvedValueOnce({ kind: 'ACCOUNT', accountId: 'acc-1' });
    managementList.mockResolvedValueOnce({
      ok: true,
      value: {
        scopeKey: 'owner-1:acc-1',
        revision: '7',
        knowledgeCut: '7',
        today: '2026-12-06',
        obligations: [
          {
            identityId: 'ob-unpaid',
            title: 'Интернет',
            originPeriod: '2026-11',
            fundingPeriod: '2026-12',
            outstanding: '4500',
            status: 'UNPAID',
          },
          {
            identityId: 'ob-paid',
            title: 'Аренда',
            originPeriod: '2026-11',
            fundingPeriod: '2026-12',
            outstanding: '0',
            status: 'PAID',
          },
        ],
        savings: [],
        projection: { kind: 'UNAVAILABLE', reason: 'NO_OBSERVATION' },
      },
    });

    const tree = await ObligationsPage({ searchParams: Promise.resolve({}) });
    expect(resolveDashboardAccount).toHaveBeenCalledTimes(1);
    expect(managementList).toHaveBeenCalledTimes(1);
    expect(managementList).toHaveBeenCalledWith('acc-1');
    const children = (tree as { props: { children: { props: Record<string, unknown> }[] } }).props.children;
    expect(children[0].props).toMatchObject({
      kind: 'OBLIGATION',
      resolvedAccount: { kind: 'ACCOUNT', accountId: 'acc-1' },
    });
    expect(children[1].props).toMatchObject({
      scopeKey: 'owner-1:acc-1',
      activeObligations: {
        scopeKey: 'owner-1:acc-1',
        revision: '7',
        items: [
          {
            obligationId: 'ob-unpaid',
            title: 'Интернет',
            originPeriod: '2026-11',
            fundingPeriod: '2026-12',
            outstanding: '4500',
          },
        ],
      },
    });

    resolveDashboardAccount.mockResolvedValueOnce({ kind: 'NO_ACCOUNT' });
    await ObligationsPage({ searchParams: Promise.resolve({}) });
    expect(managementList).toHaveBeenCalledTimes(1);
    vi.resetModules();
  });

  it('H1 resets BR-02 and future consents on relevant draft changes without resetting orthogonal checkboxes', async () => {
    const ctx = buildContext({
      today: '2026-12-06',
      observedDate: '2026-11-20',
      balanceCents: '100000',
      allocations: { '2026-11': '90000', '2027-01': '10000' },
      obligations: [
        namedObligation('30000', '2026-12', 'Аренда'),
        namedObligation('20000', '2026-12', 'Связь'),
      ],
    });
    const r = renderBudget(ctx, { locale: 'ru' });

    await r.user.click(screen.getByRole('button', { name: r.t.startFresh }));
    await r.user.click(screen.getByRole('button', { name: r.t.editAllocations }));
    const allocInputs = allocationInputs();
    const janIdx = periodInputs().findIndex((p) => p.value === '2027-01');
    await r.user.clear(allocInputs[janIdx]);
    await r.user.type(allocInputs[janIdx], '50.00');
    const curIdx = periodInputs().findIndex((p) => p.value === '2026-12');
    await r.user.clear(allocInputs[curIdx]);
    await r.user.type(allocInputs[curIdx], '950.00');

    const futureBox = screen.getByRole('checkbox', { name: /Подтверждаю изменение будущих месяцев/ }) as HTMLInputElement;
    await r.user.click(futureBox);
    expect(futureBox.checked).toBe(true);

    // Adding an unrelated D-10 payment must NOT reset orthogonal futureConfirmed; checking BR-02 preserves both
    await r.user.click(screen.getByRole('button', { name: r.t.addObligation }));
    const group = screen.getByRole('group', { name: r.t.obligation });
    await r.user.click(within(group).getByRole('combobox', { name: r.t.identity }));
    await r.user.click(screen.getByRole('option', { name: /Аренда/ }));
    await r.user.click(within(group).getByRole('combobox', { name: r.t.actionLabel }));
    await r.user.click(screen.getByRole('option', { name: r.t.action.PAID }));
    expect((screen.getByRole('checkbox', { name: /Подтверждаю изменение будущих месяцев/ }) as HTMLInputElement).checked).toBe(true);

    let br02Box = screen.getByRole('checkbox', { name: /Подтверждаю: карта реально проверена/ }) as HTMLInputElement;
    await r.user.click(br02Box);
    expect(br02Box.checked).toBe(true);
    expect((screen.getByRole('checkbox', { name: /Подтверждаю изменение будущих месяцев/ }) as HTMLInputElement).checked).toBe(true);

    // Changing payment amount/action resets BR-02 unchangedAcknowledged -> preview rejects until re-affirmed
    await r.user.click(within(group).getByRole('combobox', { name: r.t.actionLabel }));
    await r.user.click(screen.getByRole('option', { name: r.t.action.PARTIAL_SETTLEMENT }));
    br02Box = screen.getByRole('checkbox', { name: /Подтверждаю: карта реально проверена/ }) as HTMLInputElement;
    expect(br02Box.checked).toBe(false);

    const partAmt = within(group).getByRole('textbox', { name: r.t.amount });
    await r.user.clear(partAmt);
    await r.user.type(partAmt, '100.00');
    await r.user.click(screen.getByRole('button', { name: /Проверить начало/ }));
    expect(await screen.findByText(r.t.errors.payment)).toBeTruthy();
    expect(r.actions.preview).not.toHaveBeenCalled();

    // Outside-card reason edit after checking BR-02 also resets BR-02
    await r.user.click(within(group).getByRole('combobox', { name: r.t.paymentSource }));
    await r.user.click(screen.getByRole('option', { name: r.t.outsideCard }));
    const reasonEl = document.querySelector('input[name="reason"]') as HTMLInputElement;
    await r.user.type(reasonEl, 'Наличные');
    br02Box = screen.getByRole('checkbox', { name: /Подтверждаю: карта реально проверена/ }) as HTMLInputElement;
    await r.user.click(br02Box);
    expect(br02Box.checked).toBe(true);

    await r.user.type(reasonEl, ' ещё');
    expect((screen.getByRole('checkbox', { name: /Подтверждаю: карта реально проверена/ }) as HTMLInputElement).checked).toBe(false);

    await r.user.click(screen.getByRole('checkbox', { name: /Подтверждаю: карта реально проверена/ }));
    await r.user.click(screen.getByRole('button', { name: /Проверить начало/ }));
    expect(r.actions.preview).toHaveBeenCalledTimes(1);
  });

  it('H2 binds D44 continuation to committed Step 1 receipt, accumulates splits, allows restore/cancel, and completes real coherent Step 2', async () => {
    let liveCtx = buildContext({
      today: '2026-12-06',
      observedDate: '2026-11-20',
      balanceCents: '80000',
      allocations: { '2026-11': '80000' },
      obligations: [namedObligation('30000', '2026-11', 'Аренда')],
      savings: [namedSaving('10000', '2026-11', 'Резерв')],
    });
    const receipts: { updateId: string; recordedSeq: string; aggregateRevision: string }[] = [];
    const confirmedPayloads: unknown[] = [];

    const actions: BudgetActions = {
      load: vi.fn(async () => ({ ok: true as const, value: wire(toSeed(liveCtx, true)) })),
      preview: vi.fn(async (input: unknown) => {
        const command = input as { payload: unknown };
        const parsed = parseBudgetDraft(command.payload);
        if (!parsed.ok) {
          return { ok: false as const, code: parsed.code };
        }
        const planned = planBudgetUpdate(liveCtx, parsed.value, coordinates(liveCtx.recordedSeq + 1n));
        if (!planned.ok) {
          return { ok: false as const, code: planned.code };
        }
        return {
          ok: true as const,
          value: wire({
            ...(input as object),
            payload: {
              schemaVersion: 1,
              draft: command.payload,
              review: { financial: planned.value.review, reportImpact: [] },
              proposalId: null,
            },
          }),
        };
      }),
      confirm: vi.fn(async (input: unknown) => {
        const command = input as { payload: { draft: unknown } };
        const parsed = value(parseBudgetDraft(command.payload.draft));
        const planned = value(planBudgetUpdate(liveCtx, parsed, coordinates(liveCtx.recordedSeq + 1n)));
        liveCtx = applied(liveCtx, planned);
        confirmedPayloads.push(command.payload);
        const rec = {
          updateId: id(),
          recordedSeq: liveCtx.recordedSeq.toString(),
          aggregateRevision: liveCtx.revision.toString(),
        };
        receipts.push(rec);
        return { ok: true as const, value: rec };
      }),
      status: vi.fn(async () => ({ ok: true as const, value: receipts.at(-1) ?? null })),
      history: vi.fn(async () => ({ ok: true as const, value: [] })),
    };

    const user = userEvent.setup({ delay: null });
    render(
      <NextIntlClientProvider locale="ru" messages={catalogs.ru} timeZone="Europe/Berlin">
        <AppThemeProvider>
          <BudgetDraftProvider>
            <UpdateBudgetScreen initialSeed={toSeed(liveCtx, false)} actions={actions} scopeKey="h2-scope" />
          </BudgetDraftProvider>
        </AppThemeProvider>
      </NextIntlClientProvider>,
    );
    const t = catalogs.ru.budgetUpdate;

    // 1. Old explicit-deferral receipt exists on screen
    await user.click(screen.getByRole('button', { name: t.otherActions }));
    await user.click(screen.getByRole('combobox', { name: t.mode }));
    await user.click(screen.getByRole('option', { name: t.modeLabel.DEFER }));
    await user.click(screen.getByRole('button', { name: /Проверить обновление без переноса/ }));
    await user.click(await screen.findByRole('button', { name: /Подтвердить обновление без переноса/ }));
    await screen.findByText(t.saved);
    expect(receipts).toHaveLength(1);
    await user.click(screen.getByRole('button', { name: t.reloadBase }));

    // 2. Start FRESH_START, add both moving obligation & saving, split sequentially -> accumulates & does NOT expose Step 2 on old receipt
    await user.click(screen.getByRole('button', { name: t.startFresh }));
    await user.click(screen.getByRole('button', { name: t.addObligation }));
    const g1 = screen.getByRole('group', { name: t.obligation });
    await user.click(within(g1).getByRole('combobox', { name: t.identity }));
    await user.click(screen.getByRole('option', { name: /Аренда/ }));
    await user.click(within(g1).getByRole('combobox', { name: t.actionLabel }));
    await user.click(screen.getByRole('option', { name: t.action.PAID }));
    await user.click(screen.getByRole('button', { name: t.d44SplitAction }));

    expect(screen.queryByRole('button', { name: /Перейти ко 2-му шагу:/ })).toBeNull();
    expect(screen.getByText(/Для шага 2 запланировано.*Аренда/)).toBeTruthy();

    await user.click(screen.getByRole('button', { name: t.addSaving }));
    const g2 = screen.getByRole('group', { name: t.saving });
    await user.click(within(g2).getByRole('combobox', { name: t.identity }));
    await user.click(screen.getByRole('option', { name: /Резерв/ }));
    await user.click(within(g2).getByRole('combobox', { name: t.actionLabel }));
    await user.click(screen.getByRole('option', { name: t.action.PARTIAL_RELEASE }));
    await user.type(within(g2).getByRole('textbox', { name: t.amount }), '20.00');
    await user.click(screen.getByRole('button', { name: t.d44SplitAction }));

    expect(screen.getByText(/Для шага 2 запланировано.*Аренда, Резерв/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Перейти ко 2-му шагу:/ })).toBeNull();

    // 3. Switching mode (FRESH_START -> DEFER) restores deferred edits cleanly to Step-1 draft (identity/action/source/bankDate/reason) without silent loss; switching CARRY source behaves identically
    await user.click(screen.getByRole('button', { name: t.d44RestoreToStep1 }));
    await user.click(within(screen.getByRole('group', { name: t.saving })).getByRole('button', { name: t.remove }));
    const restOblGroup = screen.getByRole('group', { name: t.obligation });
    fireEvent.change(within(restOblGroup).getByLabelText(t.bankDate), { target: { value: '2026-12-05' } });
    await user.click(within(restOblGroup).getByRole('combobox', { name: t.paymentSource }));
    await user.click(screen.getByRole('option', { name: t.outsideCard }));
    await user.type(document.querySelector('input[name="reason"]') as HTMLInputElement, 'Наличные в конверте');
    await user.click(screen.getByRole('button', { name: t.d44SplitAction }));
    expect(screen.getByText(/Для шага 2 запланировано.*Аренда/)).toBeTruthy();

    // While 1 obligation is uncommitted in Step 2, total capacity honors MAX=7 (at most 6 extra can be added)
    for (let i = 0; i < 6; i++) {
      await user.click(screen.getByRole('button', { name: t.addObligation }));
    }
    expect((screen.getByRole('button', { name: t.addObligation }) as HTMLButtonElement).disabled).toBe(true);
    for (let i = 0; i < 6; i++) {
      const emptyGroups = screen.getAllByRole('group', { name: t.obligation });
      await user.click(within(emptyGroups[emptyGroups.length - 1]).getByRole('button', { name: t.remove }));
    }

    await user.click(screen.getByRole('combobox', { name: t.mode }));
    await user.click(screen.getByRole('option', { name: t.modeLabel.DEFER }));
    expect(screen.queryByText(/Для шага 2 запланировано/)).toBeNull();
    const restoredAfterDefer = screen.getByRole('group', { name: t.obligation });
    expect((within(restoredAfterDefer).getByLabelText(t.bankDate) as HTMLInputElement).value).toBe('2026-12-05');
    expect((document.querySelector('input[name="reason"]') as HTMLInputElement).value).toBe('Наличные в конверте');
    expect(within(restoredAfterDefer).getByRole('combobox', { name: t.paymentSource }).textContent).toContain(t.outsideCard);

    // Switch back to CARRY source=2026-11 -> re-evaluates D44 conflict -> split -> switch CARRY source=2026-10 -> restores cleanly!
    await user.click(screen.getByRole('combobox', { name: t.mode }));
    await user.click(screen.getByRole('option', { name: t.modeLabel.CARRY }));
    fireEvent.change(screen.getByLabelText(t.source), { target: { value: '2026-11' } });
    await user.click(screen.getByRole('button', { name: t.d44SplitAction }));
    expect(screen.getByText(/Для шага 2 запланировано.*Аренда/)).toBeTruthy();
    fireEvent.change(screen.getByLabelText(t.source), { target: { value: '2026-10' } });
    expect(screen.queryByText(/Для шага 2 запланировано/)).toBeNull();
    const restoredAfterCarrySource = screen.getByRole('group', { name: t.obligation });
    expect(within(restoredAfterCarrySource).getByRole('combobox', { name: t.actionLabel }).textContent).toContain(t.action.PAID);

    // Re-select FRESH_START -> restored Аренда automatically triggers D44 again; reset source to TRACKED_CARD & execute real 2-step flow
    await user.click(within(restoredAfterCarrySource).getByRole('combobox', { name: t.paymentSource }));
    await user.click(screen.getByRole('option', { name: t.trackedCard }));
    await user.click(screen.getByRole('button', { name: t.startFresh }));
    await user.click(screen.getByRole('button', { name: t.d44SplitAction }));

    // Simulate UNKNOWN on Step 1 confirm after real domain commit (B=80000, O=30000, S=10000 -> A_current=80000, R=30000, S=10000, F=40000, daily=1538)
    const origConfirm = actions.confirm;
    vi.mocked(actions.confirm).mockImplementationOnce(async (input: unknown) => {
      await origConfirm(input);
      return { ok: false as const, code: 'COMMIT_OUTCOME_UNKNOWN' as const };
    });
    await user.click(screen.getByRole('button', { name: /Проверить начало/ }));
    await user.click(await screen.findByRole('button', { name: /Подтвердить начало/ }));
    await screen.findByRole('button', { name: t.checkResult });
    expect(screen.queryByRole('button', { name: /Перейти ко 2-му шагу:/ })).toBeNull();

    await user.click(screen.getByRole('button', { name: t.checkResult }));
    const step2Btn = await screen.findByRole('button', { name: /Перейти ко 2-му шагу:.*Аренда/ });
    expect(confirmedPayloads).toHaveLength(2);
    const afterStep1Proj = value(projectAccount(toForecastState(liveCtx), forecastDay('2026-12-06')));
    expect(afterStep1Proj.kind === 'ACCOUNT_ESTIMATE' && afterStep1Proj.periods.find((p) => p.period === '2026-12')?.allocated).toBe(80000n);
    expect(afterStep1Proj.kind === 'ACCOUNT_ESTIMATE' && afterStep1Proj.periods.find((p) => p.period === '2026-12')?.reserved).toBe(30000n);
    expect(afterStep1Proj.kind === 'ACCOUNT_ESTIMATE' && afterStep1Proj.periods.find((p) => p.period === '2026-12')?.savings).toBe(10000n);
    expect(afterStep1Proj.kind === 'ACCOUNT_ESTIMATE' && afterStep1Proj.currentLiquidity.safeAvailable).toBe(40000n);
    expect(afterStep1Proj.kind === 'ACCOUNT_ESTIMATE' && afterStep1Proj.currentLiquidity.safeDailyLimit).toBe(1538n);

    // Fail-closed access denial during Step-2 load hides sensitive UI without issuing another command
    vi.mocked(actions.load).mockResolvedValueOnce({ ok: false as const, code: 'FORBIDDEN' as const });
    await user.click(step2Btn);
    expect(await screen.findByText(t.errors.access)).toBeTruthy();
    expect(confirmedPayloads).toHaveLength(2);
  }, 15000);

  it('H2b completes Step 2 preview -> confirm at unchanged B=80000 and achieves R=0, S=10000, F=70000, daily=2692', async () => {
    let liveCtx = buildContext({
      today: '2026-12-06',
      observedDate: '2026-11-20',
      balanceCents: '80000',
      allocations: { '2026-11': '80000' },
      obligations: [namedObligation('30000', '2026-11', 'Аренда')],
      savings: [namedSaving('10000', '2026-11', 'Резерв')],
    });
    const receipts: { updateId: string; recordedSeq: string; aggregateRevision: string }[] = [];
    const actions: BudgetActions = {
      load: vi.fn(async () => ({ ok: true as const, value: wire(toSeed(liveCtx, true)) })),
      preview: vi.fn(async (input: unknown) => {
        const command = input as { payload: unknown };
        const parsed = parseBudgetDraft(command.payload);
        if (!parsed.ok) {
          return { ok: false as const, code: parsed.code };
        }
        const planned = planBudgetUpdate(liveCtx, parsed.value, coordinates(liveCtx.recordedSeq + 1n));
        if (!planned.ok) {
          return { ok: false as const, code: planned.code };
        }
        return {
          ok: true as const,
          value: wire({
            ...(input as object),
            payload: {
              schemaVersion: 1,
              draft: command.payload,
              review: { financial: planned.value.review, reportImpact: [] },
              proposalId: null,
            },
          }),
        };
      }),
      confirm: vi.fn(async (input: unknown) => {
        const command = input as { payload: { draft: unknown } };
        const planned = value(planBudgetUpdate(liveCtx, value(parseBudgetDraft(command.payload.draft)), coordinates(liveCtx.recordedSeq + 1n)));
        liveCtx = applied(liveCtx, planned);
        const rec = { updateId: id(), recordedSeq: liveCtx.recordedSeq.toString(), aggregateRevision: liveCtx.revision.toString() };
        receipts.push(rec);
        return { ok: true as const, value: rec };
      }),
      status: vi.fn(async () => ({ ok: true as const, value: receipts.at(-1) ?? null })),
      history: vi.fn(async () => ({ ok: true as const, value: [] })),
    };

    const user = userEvent.setup({ delay: null });
    render(
      <NextIntlClientProvider locale="ru" messages={catalogs.ru} timeZone="Europe/Berlin">
        <AppThemeProvider>
          <BudgetDraftProvider>
            <UpdateBudgetScreen initialSeed={toSeed(liveCtx, false)} actions={actions} scopeKey="h2b-scope" />
          </BudgetDraftProvider>
        </AppThemeProvider>
      </NextIntlClientProvider>,
    );
    const t = catalogs.ru.budgetUpdate;

    await user.click(screen.getByRole('button', { name: t.startFresh }));
    await user.click(screen.getByRole('button', { name: t.addObligation }));
    const g = screen.getByRole('group', { name: t.obligation });
    await user.click(within(g).getByRole('combobox', { name: t.identity }));
    await user.click(screen.getByRole('option', { name: /Аренда/ }));
    await user.click(within(g).getByRole('combobox', { name: t.actionLabel }));
    await user.click(screen.getByRole('option', { name: t.action.PAID }));
    await user.click(screen.getByRole('button', { name: t.d44SplitAction }));

    await user.click(screen.getByRole('button', { name: /Проверить начало/ }));
    await user.click(await screen.findByRole('button', { name: /Подтвердить начало/ }));
    await user.click(await screen.findByRole('button', { name: /Перейти ко 2-му шагу:.*Аренда/ }));
    await screen.findByRole('group', { name: t.obligation });

    await user.click(screen.getByRole('checkbox', { name: /Подтверждаю: карта реально проверена/ }));
    await user.click(screen.getByRole('button', { name: /Проверить оплату и подтверждённый остаток/ }));
    await user.click(await screen.findByRole('button', { name: /Подтвердить оплату и остаток/ }));
    await screen.findByText(t.saved);

    const finalProj = value(projectAccount(toForecastState(liveCtx), forecastDay('2026-12-06')));
    expect(finalProj.kind === 'ACCOUNT_ESTIMATE' && finalProj.bank.balance).toBe(80000n);
    expect(finalProj.kind === 'ACCOUNT_ESTIMATE' && finalProj.periods.find((p) => p.period === '2026-12')?.allocated).toBe(80000n);
    expect(finalProj.kind === 'ACCOUNT_ESTIMATE' && finalProj.periods.find((p) => p.period === '2026-12')?.reserved).toBe(0n);
    expect(finalProj.kind === 'ACCOUNT_ESTIMATE' && finalProj.periods.find((p) => p.period === '2026-12')?.savings).toBe(10000n);
    expect(finalProj.kind === 'ACCOUNT_ESTIMATE' && finalProj.currentLiquidity.safeAvailable).toBe(70000n);
    expect(finalProj.kind === 'ACCOUNT_ESTIMATE' && finalProj.currentLiquidity.safeDailyLimit).toBe(2692n);
    expect(liveCtx.obligations.at(-1)?.status).toBe('PAID');
  });

  it('M1/M2/M3 keep single primary dashboard CTA, 1-row management header keys, and clean routine form without transition box bloat', () => {
    const routineCtx = buildContext({
      today: '2026-12-07',
      observedDate: '2026-12-06',
      balanceCents: '85000',
      allocations: { '2026-12': '85000' },
    });
    const r = renderBudget(routineCtx, { locale: 'ru' });
    expect(screen.queryByText(r.t.sameMonthRoutine)).toBeNull();
    expect(screen.getByText(/Распределение:.*авто по остатку/)).toBeTruthy();
    expect(screen.getByRole('button', { name: r.t.addObligation })).toBeTruthy();
    expect(screen.getByRole('button', { name: r.t.addSaving })).toBeTruthy();
    expect(screen.getByRole('button', { name: r.t.otherActions })).toBeTruthy();
    cleanup();

    const s = {
      ...forecastState(100000n, { '2026-11': 100000n }, [], []),
      provenance: { ...forecastState(100000n, { '2026-11': 100000n }, [], []).provenance, historicalThroughDate: forecastDay('2026-12-06') },
    };
    const dashView = dashboardPresentation(value(encodeProjection(forecastValue(projectAccount(s, forecastDay('2026-12-06'))))));
    render(
      <NextIntlClientProvider locale="ru" messages={catalogs.ru} timeZone="Europe/Berlin">
        <AppThemeProvider>
          <DashboardScreen view={dashView} base="/" />
        </AppThemeProvider>
      </NextIntlClientProvider>,
    );
    expect(screen.getAllByRole('link', { name: catalogs.ru.budgetUpdate.title })).toHaveLength(1);
    expect(screen.getByRole('link', { name: catalogs.ru.dashboard.monthStartOffersLink })).toBeTruthy();

    // M2: CURRENT overview places bank and safe sections before period navigation
    const bodyText = document.body.textContent ?? '';
    const bankIdx = bodyText.indexOf(catalogs.ru.dashboard.bank);
    const safeIdx = bodyText.indexOf(catalogs.ru.dashboard.safeDaily);
    const navEl = screen.getByRole('navigation', { name: catalogs.ru.periodNavigation.label });
    const navIdx = bodyText.indexOf(navEl.textContent ?? '');
    expect(bankIdx).toBeGreaterThan(-1);
    expect(safeIdx).toBeGreaterThan(bankIdx);
    expect(navIdx).toBeGreaterThan(safeIdx);
  });

  it('R3 compactRoutineOrder yields to manual/invalid allocations without unmounting inputs or breaking error focus', async () => {
    const routineCtx = buildContext({
      today: '2026-12-07',
      observedDate: '2026-12-06',
      balanceCents: '85000',
      allocations: { '2026-12': '85000' },
    });
    const r = renderBudget(routineCtx, { locale: 'ru' });
    const initialBalanceEl = balanceInput();

    // Valid collapsed routine: compactRoutineOrder active (suppressed top description & moneyHint)
    expect(screen.queryByText(r.t.description)).toBeNull();
    expect(screen.queryByText(r.t.moneyHint)).toBeNull();
    expect(screen.getByRole('button', { name: r.t.editAllocations })).toBeTruthy();

    // Expanding manual allocations exits compactRoutineOrder without remounting balance
    await r.user.click(screen.getByRole('button', { name: r.t.editAllocations }));
    expect(balanceInput()).toBe(initialBalanceEl);
    expect(screen.getByText(r.t.description)).toBeTruthy();
    expect(screen.getByText(r.t.moneyHint)).toBeTruthy();
    expect(screen.getByRole('button', { name: r.t.addMonth })).toBeTruthy();

    // Collapsing before manual allocation edit restores compactRoutineOrder
    await r.user.click(screen.getByRole('button', { name: r.t.collapseAllocations }));
    expect(screen.queryByText(r.t.description)).toBeNull();

    // Typing invalid balance opens allocation inputs while preserving focus; valid balance collapses again
    await r.user.click(initialBalanceEl);
    await r.user.clear(initialBalanceEl);
    await r.user.type(initialBalanceEl, 'bad');
    expect(balanceInput()).toBe(initialBalanceEl);
    expect(document.activeElement).toBe(initialBalanceEl);
    expect(screen.getByText(r.t.description)).toBeTruthy();
    expect(screen.getByRole('button', { name: r.t.addMonth })).toBeTruthy();

    await r.user.clear(initialBalanceEl);
    await r.user.type(initialBalanceEl, '850.00');
    expect(balanceInput()).toBe(initialBalanceEl);
    expect(document.activeElement).toBe(initialBalanceEl);
    expect(screen.queryByText(r.t.description)).toBeNull();

    // HB-028 manual edit locks auto-sync (no collapse) and focuses allocation-0 on mismatch
    await r.user.click(screen.getByRole('button', { name: r.t.editAllocations }));
    const alloc0 = allocationInputs()[0];
    await r.user.clear(alloc0);
    await r.user.type(alloc0, '700.00');
    expect(screen.queryByRole('button', { name: r.t.collapseAllocations })).toBeNull();
    await r.user.click(screen.getByRole('button', { name: /Проверить распределение|Проверить обновление/ }));
    expect(document.activeElement).toBe(allocationInputs()[0]);
    expect(within(screen.getByRole('alert')).getByText(/Разница между остатком карты и распределением/)).toBeTruthy();
  });
});
