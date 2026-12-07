// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { NextIntlClientProvider } from 'next-intl';
import { catalogs } from '@/shared/i18n/catalogs';
import { AppThemeProvider } from '@/shared/ui/app-theme-provider';
import { BudgetDraftProvider } from '@/features/budget-updates/budget-draft-provider';
import { UpdateBudgetScreen } from '@/features/budget-updates/update-budget-screen';
import {
  canAutoSyncForm,
  computeFreshStartSuggestion,
  initialForm,
  isAutoEligibleSeed,
  isValidCurrentMonthObservedDate,
  makeBudgetCommand,
  reconcileFormAfterReload,
  type BudgetActions,
  type UpdateSeed,
} from '@/features/budget-updates/presentation';
import { planBudgetUpdate } from '@/domain/budget-update/planning';
import { parseBudgetDraft } from '@/domain/budget-update/validation';
import type { BudgetContext } from '@/domain/budget-update/contracts';
import type { CanonicalValue } from '@/domain/updates/contracts';
import { applied, checkpoint, coordinates, createObligation, createSaving, draft, emptyContext } from './fixtures/budget-update';
import { date, id, value } from './fixtures/checkpoints';

afterEach(cleanup);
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

const wire = (v: unknown): CanonicalValue => JSON.parse(JSON.stringify(v, (_, x) => (typeof x === 'bigint' ? x.toString() : x)));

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

function toSeed(context: BudgetContext): UpdateSeed {
  const periods = new Map(context.periods.map((p) => [p.id, p.period]));
  const cp = context.history.checkpoints.at(-1) ?? null;
  const vector = context.history.vectors.at(-1) ?? null;
  return wire({
    revision: context.revision,
    knowledgeCut: context.recordedSeq,
    today: context.today,
    baseCheckpointId: cp?.id ?? null,
    baseVectorId: vector?.id ?? null,
    bank: cp ? { balanceCents: cp.balanceCents, observedDate: cp.observedDate } : null,
    allocations: vector?.allocations ?? [],
    placement: null,
    obligations: context.obligations.map((o) => ({ ...o, fundingPeriod: periods.get(o.fundingPeriodId) })),
    savings: context.savings.map((s) => ({ ...s, fundingPeriod: periods.get(s.fundingPeriodId) })),
  }) as unknown as UpdateSeed;
}

function renderScreen(
  context: BudgetContext,
  locale: keyof typeof catalogs = 'en',
  overrides?: Partial<BudgetActions>,
) {
  const seed = toSeed(context);
  const receipt = { updateId: id(), recordedSeq: String(Number(seed.revision) + 1), aggregateRevision: String(Number(seed.revision) + 1) };
  const actions: BudgetActions = {
    load: vi.fn(async () => ({ ok: true as const, value: wire(seed) })),
    preview: vi.fn(async (input: unknown) => {
      const command = input as { payload: unknown };
      const planned = value(planBudgetUpdate(context, value(parseBudgetDraft(command.payload)), coordinates(context.recordedSeq + 1n)));
      return {
        ok: true as const,
        value: wire({
          ...(input as object),
          payload: { schemaVersion: 1, draft: command.payload, review: { financial: planned.review, reportImpact: [] }, proposalId: null },
        }),
      };
    }),
    confirm: vi.fn(async () => ({ ok: true as const, value: receipt })),
    status: vi.fn(async () => ({ ok: true as const, value: receipt })),
    history: vi.fn(async () => ({ ok: true as const, value: [] })),
    ...overrides,
  };
  const view = render(
    <NextIntlClientProvider locale={locale} messages={catalogs[locale]} timeZone="Europe/Berlin">
      <AppThemeProvider>
        <BudgetDraftProvider>
          <UpdateBudgetScreen initialSeed={seed} actions={actions} scopeKey="hb028-scope" />
        </BudgetDraftProvider>
      </AppThemeProvider>
    </NextIntlClientProvider>,
  );
  return { seed, actions, receipt, view, t: catalogs[locale].budgetUpdate, user: userEvent.setup({ delay: null }) };
}

function allocationInputs(): HTMLInputElement[] {
  return screen.getAllByRole('textbox', { name: /Allocated|Выделено|Zugewiesen/ }) as HTMLInputElement[];
}

function periodInputs(): HTMLInputElement[] {
  return Array.from(document.querySelectorAll('input[name^="period-"]')) as HTMLInputElement[];
}

function balanceInput(): HTMLInputElement {
  return document.querySelector('input[name="balance"]') as HTMLInputElement;
}

function observedDateInput(): HTMLInputElement {
  return document.querySelector('input[name="observedDate"]') as HTMLInputElement;
}

it('HB28-S01 empty account syncs valid balance to current month without extra controls and confirms without prior write', async () => {
  const ctx = buildContext({ empty: true, today: '2026-12-06' });
  const { actions, t, user } = renderScreen(ctx);

  expect(balanceInput().value).toBe('');
  expect(allocationInputs()[0].value).toBe('');
  expect(periodInputs()[0].value).toBe('2026-12');
  expect(screen.queryByRole('checkbox', { name: /restore/i })).toBeNull();
  expect(screen.queryByRole('button', { name: /auto-fill/i })).toBeNull();
  expect(screen.queryByText(t.autoModePausedInvalid.replace('{month}', 'December 2026'))).toBeNull();

  await user.type(balanceInput(), '500');
  await user.click(screen.getByRole('button', { name: t.editAllocations }));
  expect(allocationInputs()[0].value).toBe('500.00');
  expect(actions.preview).not.toHaveBeenCalled();
  expect(actions.confirm).not.toHaveBeenCalled();

  await user.click(screen.getByRole('button', { name: /^Review update/ }));
  await screen.findByRole('button', { name: /^Save balance/ });
  expect(actions.preview).toHaveBeenCalledTimes(1);
  expect(actions.confirm).not.toHaveBeenCalled();

  await user.click(screen.getByRole('button', { name: /^Save balance/ }));
  await screen.findByText(t.saved);
  expect(actions.confirm).toHaveBeenCalledTimes(1);
});

it.each(['ru', 'de', 'en'] as const)('HB28-S02 changed, explicit zero, and equal B create ACTUAL_CHECK in %s', async (locale) => {
  const ctx = buildContext({
    today: '2026-12-06',
    observedDate: '2026-12-01',
    balanceCents: '50000',
    allocations: { '2026-12': '50000' },
    obligations: [createObligation('20000', '2026-12')],
    savings: [createSaving('5000', '2026-12')],
  });
  const { actions, t, user } = renderScreen(ctx, locale);

  await user.click(screen.getByRole('button', { name: t.editAllocations }));

  await user.clear(balanceInput());
  await user.type(balanceInput(), locale === 'en' ? '420.50' : '420,50');
  expect(allocationInputs()[0].value).toBe('420.50');

  await user.clear(balanceInput());
  await user.type(balanceInput(), '0');
  expect(allocationInputs()[0].value).toBe('0.00');

  await user.clear(balanceInput());
  await user.type(balanceInput(), '500.00');
  expect(allocationInputs()[0].value).toBe('500.00');

  await user.click(screen.getByRole('button', { name: /Проверить обновление|Prüfung: Kontostand|Review update/ }));
  await screen.findByRole('button', { name: /Сохранить остаток|Kontostand .* speichern|Save balance/ });

  const command = vi.mocked(actions.preview).mock.calls[0][0] as {
    payload: { checkpoint: { balanceCents: string; observedDate: string } | null; allocationChange: unknown };
  };
  expect(command.payload.checkpoint).toMatchObject({ balanceCents: '50000', observedDate: '2026-12-06' });
  expect(command.payload.allocationChange).toBeNull();
});

it('HB28-S03 past zero rows remain untouched while current month auto-syncs', async () => {
  const ctx = buildContext({
    today: '2026-12-06',
    observedDate: '2026-12-01',
    balanceCents: '80000',
    allocations: { '2026-11': '0', '2026-12': '80000' },
    obligations: [createObligation('20000', '2026-12')],
  });
  const { seed, t, user } = renderScreen(ctx);

  expect(isAutoEligibleSeed(seed)).toBe(true);
  await user.click(screen.getByRole('button', { name: t.editAllocations }));
  expect(periodInputs().map((input) => input.value)).toEqual(['2026-11', '2026-12']);

  await user.clear(balanceInput());
  await user.type(balanceInput(), '750');
  expect(allocationInputs()[0].value).toBe('0.00');
  expect(allocationInputs()[1].value).toBe('750.00');
});

it('HB28-S04 invalid, incomplete, or negative balance clears current month, focuses balance, and resumes on valid input', async () => {
  const ctx = buildContext({
    today: '2026-12-06',
    observedDate: '2026-12-01',
    balanceCents: '80000',
    allocations: { '2026-11': '0', '2026-12': '80000' },
  });
  const { actions, t, user } = renderScreen(ctx);

  await user.click(screen.getByRole('button', { name: t.editAllocations }));
  for (const invalid of ['', '12.', '-10', '1,000', 'abc']) {
    await user.clear(balanceInput());
    if (invalid) {
      await user.type(balanceInput(), invalid);
      expect(screen.getByText(/Enter a valid nonnegative card balance/)).toBeTruthy();
    }
    expect(allocationInputs()[0].value).toBe('0.00');
    expect(allocationInputs()[1].value).toBe('');
  }

  await user.click(screen.getByRole('button', { name: /^Review update/ }));
  expect(actions.preview).not.toHaveBeenCalled();
  expect(document.activeElement).toBe(balanceInput());

  await user.clear(balanceInput());
  await user.type(balanceInput(), '610.25');
  expect(allocationInputs()[0].value).toBe('0.00');
  expect(allocationInputs()[1].value).toBe('610.25');
  expect(screen.queryByText(/Enter a valid nonnegative card balance/)).toBeNull();
});

it('HB28-S05 focus/click/hover/selection keep auto-fill; manual edits lock draft and reuse pauses temporarily', async () => {
  const ctx = buildContext({
    today: '2026-12-06',
    observedDate: '2026-12-01',
    balanceCents: '50000',
    allocations: { '2026-12': '50000' },
  });

  // Non-destructive focus, click, hover, and text selection must NOT disable auto-fill
  const focusOnly = renderScreen(ctx);
  await focusOnly.user.click(screen.getByRole('button', { name: focusOnly.t.editAllocations }));
  await focusOnly.user.hover(allocationInputs()[0]);
  await focusOnly.user.click(allocationInputs()[0]);
  allocationInputs()[0].setSelectionRange(0, 3);
  await focusOnly.user.hover(periodInputs()[0]);
  await focusOnly.user.click(periodInputs()[0]);
  await focusOnly.user.clear(balanceInput());
  await focusOnly.user.type(balanceInput(), '525.00');
  expect(allocationInputs()[0].value).toBe('525.00');
  cleanup();

  // Branch (a): edit allocation amount -> gap €200.00 when balance becomes 600.00
  const branchA = renderScreen(ctx);
  await branchA.user.click(screen.getByRole('button', { name: branchA.t.editAllocations }));
  await branchA.user.clear(allocationInputs()[0]);
  await branchA.user.type(allocationInputs()[0], '400.00');
  await branchA.user.clear(balanceInput());
  await branchA.user.type(balanceInput(), '600.00');
  expect(allocationInputs()[0].value).toBe('400.00');
  await branchA.user.click(screen.getByRole('button', { name: /^Review update/ }));
  expect((await screen.findByRole('alert')).textContent).toContain('€200.00');
  expect(document.activeElement).toBe(allocationInputs()[0]);
  cleanup();

  // Branch (b): edit period -> gap €100.00 when balance becomes 600.00
  const branchB = renderScreen(ctx);
  await branchB.user.click(screen.getByRole('button', { name: branchB.t.editAllocations }));
  fireEvent.change(periodInputs()[0], { target: { value: '2027-01' } });
  await branchB.user.clear(balanceInput());
  await branchB.user.type(balanceInput(), '600.00');
  expect(allocationInputs()[0].value).toBe('500.00');
  await branchB.user.click(screen.getByRole('button', { name: /^Review update/ }));
  expect((await screen.findByRole('alert')).textContent).toContain('€100.00');
  cleanup();

  // Branch (c): addMonth / remove locks manual permanently in draft
  const branchC = renderScreen(ctx);
  await branchC.user.click(screen.getByRole('button', { name: branchC.t.editAllocations }));
  await branchC.user.click(screen.getByRole('button', { name: branchC.t.addMonth }));
  fireEvent.change(periodInputs()[1], { target: { value: '2027-01' } });
  await branchC.user.type(allocationInputs()[1], '100.00');
  await branchC.user.clear(balanceInput());
  await branchC.user.type(balanceInput(), '650.00');
  expect(allocationInputs().map((i) => i.value)).toEqual(['500.00', '100.00']);
  cleanup();

  // Branch (d): reuse and CARRY/DEFER pause temporarily, and returning to eligible ordinary mode restores sync immediately (M2)
  const branchD = renderScreen(ctx);
  await branchD.user.click(screen.getByRole('button', { name: branchD.t.editAllocations }));
  await branchD.user.click(screen.getByRole('button', { name: branchD.t.otherActions }));
  await branchD.user.click(screen.getByRole('combobox', { name: branchD.t.mode }));
  await branchD.user.click(screen.getByRole('option', { name: branchD.t.modeLabel.CARRY }));
  await branchD.user.clear(balanceInput());
  await branchD.user.type(balanceInput(), '600.00');
  expect(allocationInputs()[0].value).toBe('500.00');

  await branchD.user.click(screen.getByRole('combobox', { name: branchD.t.mode }));
  await branchD.user.click(screen.getByRole('option', { name: branchD.t.noTransition }));
  expect(allocationInputs()[0].value).toBe('600.00');

  fireEvent.change(observedDateInput(), { target: { value: '2026-11-28' } });
  await branchD.user.clear(balanceInput());
  await branchD.user.type(balanceInput(), '640.00');
  await branchD.user.click(screen.getByRole('checkbox', { name: branchD.t.reuse }));
  expect(balanceInput().disabled).toBe(true);
  fireEvent.change(observedDateInput(), { target: { value: '2026-12-05' } });
  expect(allocationInputs()[0].value).toBe('600.00');
  await branchD.user.click(screen.getByRole('checkbox', { name: branchD.t.reuse }));
  expect(balanceInput().disabled).toBe(false);
  expect(allocationInputs()[0].value).toBe('640.00');
});

it('HB28-S06 parseBerlinDate pauses temporarily on invalid/future/out-of-month dates without setting manual lock', async () => {
  expect(isValidCurrentMonthObservedDate('2026-12-05', '2026-12-06')).toBe(true);
  expect(isValidCurrentMonthObservedDate('2026-12-99', '2026-12-06')).toBe(false);
  expect(isValidCurrentMonthObservedDate('2026-12', '2026-12-06')).toBe(false);
  expect(isValidCurrentMonthObservedDate('2026-12-15', '2026-12-06')).toBe(false);

  const ctx = buildContext({
    today: '2026-12-06',
    observedDate: '2026-12-01',
    balanceCents: '50000',
    allocations: { '2026-12': '50000' },
  });
  const { actions, t, user } = renderScreen(ctx);

  await user.click(screen.getByRole('button', { name: t.editAllocations }));

  // Same-month date preserves auto
  fireEvent.change(observedDateInput(), { target: { value: '2026-12-04' } });
  await user.clear(balanceInput());
  await user.type(balanceInput(), '510.00');
  expect(allocationInputs()[0].value).toBe('510.00');

  // Temporarily empty / future date pauses sync without permanently locking manual
  fireEvent.change(observedDateInput(), { target: { value: '' } });
  await user.clear(balanceInput());
  await user.type(balanceInput(), '525.00');
  expect(allocationInputs()[0].value).toBe('510.00');

  fireEvent.change(observedDateInput(), { target: { value: '2026-12-15' } });
  await user.click(screen.getByRole('button', { name: /^Review update/ }));
  expect(actions.preview).not.toHaveBeenCalled();

  // Restoring valid current-month date resumes auto-sync
  fireEvent.change(observedDateInput(), { target: { value: '2026-12-05' } });
  expect(allocationInputs()[0].value).toBe('525.00');

  // Out-of-month date pauses while out-of-month without overwriting; after real manual edit, returning date never overwrites
  fireEvent.change(observedDateInput(), { target: { value: '2026-11-28' } });
  await user.clear(balanceInput());
  await user.type(balanceInput(), '480.00');
  expect(allocationInputs()[0].value).toBe('525.00');
  await user.clear(allocationInputs()[0]);
  await user.type(allocationInputs()[0], '300.00');
  fireEvent.change(observedDateInput(), { target: { value: '2026-12-06' } });
  expect(allocationInputs()[0].value).toBe('300.00');
});

it('HB28-S07 unified FRESH_START follows balance when unedited, protects future/B<future, and locks after manual edit', async () => {
  const ctx = buildContext({
    today: '2026-12-06',
    observedDate: '2026-11-20',
    balanceCents: '100000',
    allocations: { '2026-11': '40000', '2026-12': '50000', '2027-01': '10000' },
    obligations: [createObligation('20000', '2026-11')],
  });

  // Auto-follow lifecycle when allocations have not been manually edited
  const flowA = renderScreen(ctx);
  await flowA.user.clear(balanceInput());
  await flowA.user.type(balanceInput(), '800.00');
  expect(allocationInputs().map((i) => i.value)).toEqual(['400.00', '500.00', '100.00']);

  await flowA.user.click(screen.getByRole('button', { name: flowA.t.startFresh }));
  await flowA.user.click(screen.getByRole('button', { name: flowA.t.editAllocations }));
  expect(periodInputs().map((i) => i.value)).toEqual(['2026-11', '2026-12', '2027-01']);
  expect(allocationInputs().map((i) => i.value)).toEqual(['0.00', '700.00', '100.00']);
  expect(screen.queryByRole('checkbox', { name: flowA.t.vectorConsent })).toBeNull();
  expect(screen.queryByRole('checkbox', { name: flowA.t.fundingConsent })).toBeNull();
  expect(screen.queryByRole('checkbox', { name: flowA.t.nonCarryConsent })).toBeNull();
  expect(screen.queryByRole('button', { name: /apply/i })).toBeNull();

  // Changing B continues updating current = B - future automatically
  await flowA.user.clear(balanceInput());
  await flowA.user.type(balanceInput(), '950.00');
  expect(allocationInputs().map((i) => i.value)).toEqual(['0.00', '850.00', '100.00']);

  // B < futureSum clears current month safely without negative or future overwrite, then resumes on valid B
  await flowA.user.clear(balanceInput());
  await flowA.user.type(balanceInput(), '50.00');
  expect(screen.getByText(/retained future allocations.*€100\.00/)).toBeTruthy();
  expect(allocationInputs().map((i) => i.value)).toEqual(['0.00', '', '100.00']);
  expect(computeFreshStartSuggestion(flowA.seed, { ...initialForm(flowA.seed), balance: '50.00' }, 'en')).toEqual({
    kind: 'INSUFFICIENT_FOR_FUTURE',
    futureSumCents: '10000',
  });
  await flowA.user.clear(balanceInput());
  await flowA.user.type(balanceInput(), '400.00');
  expect(allocationInputs().map((i) => i.value)).toEqual(['0.00', '300.00', '100.00']);

  // Manual allocation edit permanently stops FRESH_START auto-updates in the same draft
  await flowA.user.clear(allocationInputs()[1]);
  await flowA.user.type(allocationInputs()[1], '250.00');
  await flowA.user.clear(balanceInput());
  await flowA.user.type(balanceInput(), '900.00');
  expect(allocationInputs().map((i) => i.value)).toEqual(['0.00', '250.00', '100.00']);
  cleanup();

  // Manual edit BEFORE clicking FRESH_START also prevents overwrite (matching D-07 / D-15 flow)
  const flowB = renderScreen(ctx);
  await flowB.user.clear(allocationInputs()[1]);
  await flowB.user.type(allocationInputs()[1], '600.00');
  await flowB.user.click(screen.getByRole('button', { name: flowB.t.startFresh }));
  expect(allocationInputs().map((i) => i.value)).toEqual(['400.00', '600.00', '100.00']);
});

it('HB28-S08 clean reopen re-enables auto-fill, reloadBase keeps draft and blocks stale auto-overwrite', async () => {
  const novCtx = buildContext({
    today: '2026-11-30',
    observedDate: '2026-11-28',
    balanceCents: '50000',
    allocations: { '2026-11': '50000' },
  });
  const decSeed = toSeed(buildContext({
    today: '2026-12-01',
    observedDate: '2026-11-30',
    balanceCents: '50000',
    allocations: { '2026-11': '40000', '2026-12': '10000' },
  }));

  const novSeed = toSeed(novCtx);
  const form = { ...initialForm(novSeed), balance: '620.00', allocations: [{ key: 'a0', period: '2026-11', amount: '620.00' }], vectorConfirmed: true };
  const pure = reconcileFormAfterReload(novSeed, decSeed, form, 'en');
  expect(pure.autoPausedByReload).toBe(true);
  expect(pure.form.autoBlockedByReload).toBe(true);
  expect(canAutoSyncForm(decSeed, pure.form)).toBe(false);
  expect(pure.form.balance).toBe('620.00');
  expect(pure.form.allocations[0].amount).toBe('620.00');
  expect(pure.form.vectorConfirmed).toBe(false);

  // M1: multi-month oldSeed -> single-month newSeed must block auto-fill so old multi-month draft is not partially overwritten
  const multiOldSeed = toSeed(buildContext({
    today: '2026-12-06',
    observedDate: '2026-11-20',
    balanceCents: '90000',
    allocations: { '2026-11': '40000', '2026-12': '50000' },
  }));
  const singleNewSeed = toSeed(buildContext({
    today: '2026-12-06',
    observedDate: '2026-12-06',
    balanceCents: '90000',
    allocations: { '2026-12': '90000' },
  }));
  const multiDraft = initialForm(multiOldSeed);
  const multiReload = reconcileFormAfterReload(multiOldSeed, singleNewSeed, multiDraft, 'en');
  expect(multiReload.autoPausedByReload).toBe(true);
  expect(multiReload.form.autoBlockedByReload).toBe(true);
  expect(multiReload.form.allocations.map((r) => r.amount)).toEqual(['400.00', '500.00']);
  expect(canAutoSyncForm(singleNewSeed, multiReload.form)).toBe(false);

  // M1: CARRY/DEFER temporary pause across month rollover also blocks auto-fill after reloadBase
  const carryRollover = reconcileFormAfterReload(novSeed, decSeed, { ...form, mode: 'CARRY' }, 'en');
  expect(carryRollover.autoPausedByReload).toBe(true);
  expect(carryRollover.form.autoBlockedByReload).toBe(true);
  expect(canAutoSyncForm(decSeed, { ...carryRollover.form, mode: '' })).toBe(false);

  // Component reload flow preserves user input and stops auto-overwrite
  const load = vi.fn(async () => ({ ok: true as const, value: wire(decSeed) }));
  const screenRun = renderScreen(novCtx, 'en', { load });
  await screenRun.user.click(screen.getByRole('button', { name: screenRun.t.editAllocations }));
  await screenRun.user.clear(balanceInput());
  await screenRun.user.type(balanceInput(), '620.00');
  expect(allocationInputs()[0].value).toBe('620.00');
  await screenRun.user.click(screen.getByRole('button', { name: screenRun.t.reloadBase }));
  expect(balanceInput().value).toBe('620.00');
  expect(allocationInputs()[0].value).toBe('620.00');
  expect(screen.getByText(screenRun.t.reloadAutoPaused)).toBeTruthy();

  // Subsequent balance edit no longer overwrites the retained draft
  await screenRun.user.clear(balanceInput());
  await screenRun.user.type(balanceInput(), '700.00');
  expect(allocationInputs()[0].value).toBe('620.00');
  cleanup();

  // Clean reopen after finishing a draft re-evaluates auto-fill eligibility
  const cleanReopen = renderScreen(novCtx, 'en');
  await cleanReopen.user.click(screen.getByRole('button', { name: cleanReopen.t.editAllocations }));
  await cleanReopen.user.clear(allocationInputs()[0]);
  await cleanReopen.user.type(allocationInputs()[0], '450.00');
  await cleanReopen.user.clear(balanceInput());
  await cleanReopen.user.type(balanceInput(), '450.00');
  await cleanReopen.user.click(screen.getByRole('button', { name: /^Review update/ }));
  await cleanReopen.user.click(await screen.findByRole('button', { name: /^Save balance/ }));
  await screen.findByText(cleanReopen.t.saved);
  cleanup();

  const nextClean = renderScreen(novCtx, 'en');
  await nextClean.user.click(screen.getByRole('button', { name: nextClean.t.editAllocations }));
  await nextClean.user.clear(balanceInput());
  await nextClean.user.type(balanceInput(), '540.00');
  expect(allocationInputs()[0].value).toBe('540.00');

  // Verify makeBudgetCommand validates balance before allocations when !reuse
  const badForm = { ...initialForm(novSeed), balance: '12.', allocations: [{ key: 'a0', period: '2026-11', amount: '' }] };
  expect(() => makeBudgetCommand(novSeed, badForm, 'en', id())).toThrowError();
  try {
    makeBudgetCommand(novSeed, badForm, 'en', id());
  } catch (err) {
    expect((err as { field?: string }).field).toBe('balance');
  }
});
