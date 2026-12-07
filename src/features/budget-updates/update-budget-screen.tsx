'use client';

import { useEffect, useId, useRef } from 'react';
import {notifyBudgetCommitted} from './refresh';
import { BudgetEditors } from './budget-editors';
import { BudgetSession, useBudgetWorkspace, useBudgetState, useBudgetRef, openBudgetSession } from './budget-draft-provider';
import Link from 'next/link';
import { useLocale, useTranslations } from 'next-intl';
import { Alert, Box, Button, Checkbox, FormControlLabel, FormLabel, MenuItem, Paper, Stack, TextField, Typography } from '@mui/material';
import type { CanonicalValue, CommitReceipt } from '@/domain/updates/contracts';
import { formatMoney } from '@/features/dashboard/format-money';
import { formatCalendarDate,formatMonth } from '@/features/dashboard/presentation';
import { parseBudgetDraft, cashVectorGap } from '@/domain/budget-update/validation';
import { parsePeriod } from '@/domain/periods/period';
import {
  canAutoSyncForm,
  computeFreshStartSuggestion,
  computeFutureAllocationDiffs,
  evaluatePaymentConfirmationRequirement,
  findMovingConflictingEdits,
  FormInputError,
  hasUnresolvedPast,
  initialForm,
  makeBudgetCommand,
  MAX_EDITS_PER_KIND,
  mergeDeferredStepTwo,
  parseBalanceCentsOrNull,
  parseBalanceEuroOrNull,
  prepareStepTwoFromSeed,
  reconcileFormAfterReload,
  restoreDeferredEditsToDraft,
  selectMovingTransitionTargets,
  syncAllocationsForDraft,
  withExplicitPreviewConsents,
  type BudgetActions,
  type DeferredStepTwo,
  type DraftEdit,
  type UpdateForm,
  type UpdateSeed,
} from './presentation';

import { BudgetReview as Review, type BudgetReviewData } from './budget-review';
const box={p:{xs:2,sm:3},minWidth:0} as const;
export function UpdateBudgetScreen({initialSeed,actions,scopeKey='standalone'}:{initialSeed:UpdateSeed;actions:BudgetActions;scopeKey?:string}){
  const store=useBudgetWorkspace(scopeKey);
  const opened=useRef<{store:typeof store;seed:UpdateSeed}|null>(null);
  if(opened.current?.store!==store||opened.current.seed!==initialSeed){
    openBudgetSession(store,initialSeed);opened.current={store,seed:initialSeed};}
  return <BudgetSession store={store}><UpdateBudgetForm initialSeed={initialSeed} actions={actions}/></BudgetSession>;
}
function UpdateBudgetForm({ initialSeed, actions }: { initialSeed: UpdateSeed; actions: BudgetActions }) {
  const reasonId = useId();
  const sourcePeriodId = useId();
  const t = useTranslations('budgetUpdate');
  const locale = useLocale();
  const [seed, setSeed] = useBudgetState('seed', initialSeed);
  const [form, setForm] = useBudgetState<UpdateForm>('form', () => initialForm(initialSeed));
  const [reviewed, setReviewed] = useBudgetState<CanonicalValue | null>('reviewed', null);
  const [pending, setPending] = useBudgetState('pending', false);
  const [dirty, setDirty] = useBudgetState('dirty', false);
  const [error, setError] = useBudgetState('error', '');
  const [unknown, setUnknown] = useBudgetState('unknown', false);
  const [receipt, setReceipt] = useBudgetState<CommitReceipt | null>('receipt', null);
  const [readFailed, setReadFailed] = useBudgetState('readFailed', false);
  const [accessLost, setAccessLost] = useBudgetState('accessLost', false);
  const [alternatives, setAlternatives] = useBudgetState('alternatives', false);
  const [allocationsExpanded, setAllocationsExpanded] = useBudgetState('allocationsExpanded', false);
  const [deferredStepTwo, setDeferredStepTwo] = useBudgetState<DeferredStepTwo | null>('deferredStepTwo', null);
  const [stepTwoError, setStepTwoError] = useBudgetState('stepTwoError', '');
  const [lastSavedMode, setLastSavedMode] = useBudgetState<UpdateForm['mode']>('lastSavedMode', '');
  const [entryError] = useBudgetState('entryError', false);
  const [fieldError, setFieldError] = useBudgetState('fieldError', '');
  const formRef = useRef<HTMLFormElement>(null);
  const resultRef = useRef<HTMLDivElement>(null);
  const [reloadAutoNotice, setReloadAutoNotice] = useBudgetState('reloadAutoNotice', false);
  const [history, setHistory] = useBudgetState<{ receipt: CommitReceipt; recordedAt: string; review: BudgetReviewData }[]>('history', []);
  const generation = useBudgetRef('generation', 0);
  const original = useBudgetRef<CanonicalValue | null>('original', null);
  const pendingStepTwoRef = useBudgetRef<{ requestId: string; snapshot: DeferredStepTwo } | null>('pendingStepTwo', null);
  const busy = useBudgetRef('busy', false);
  const errorRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (error) {
      const input = fieldError ? formRef.current?.elements.namedItem(fieldError) : null;
      if (input instanceof HTMLElement) {
        input.focus();
      } else {
        errorRef.current?.focus();
      }
    }
  }, [error, fieldError]);

  useEffect(() => {
    if (receipt) {
      resultRef.current?.focus();
    }
  }, [receipt]);

  useEffect(() => {
    if (!dirty && !unknown) {
      return;
    }
    const unload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
    };
    const navigate = (e: MouseEvent) => {
      const target = e.target instanceof Element ? e.target.closest('a[href]') : null;
      if (target && !window.confirm(t(unknown ? 'unknown' : 'unsaved'))) {
        e.preventDefault();
      }
    };
    window.addEventListener('beforeunload', unload);
    document.addEventListener('click', navigate, true);
    return () => {
      window.removeEventListener('beforeunload', unload);
      document.removeEventListener('click', navigate, true);
    };
  }, [dirty, unknown, t]);

  function change(patch: Partial<UpdateForm>) {
    if (unknown || busy.current) {
      return;
    }
    const nextPatch: Partial<UpdateForm> = { ...patch };
    let restoredUnchanged = false;
    if (deferredStepTwo && deferredStepTwo.confirmedUpdateId !== null) {
      setDeferredStepTwo(null);
    } else if (deferredStepTwo && deferredStepTwo.confirmedUpdateId === null) {
      const nextMode = 'mode' in patch && patch.mode !== undefined ? patch.mode : form.mode;
      const nextSource = 'source' in patch && patch.source !== undefined ? patch.source : form.source;
      const scopeChanged = nextMode !== deferredStepTwo.mode
        || (deferredStepTwo.mode === 'CARRY' && nextSource !== deferredStepTwo.source);
      if (scopeChanged) {
        const restored = restoreDeferredEditsToDraft(nextPatch.edits ?? form.edits, deferredStepTwo);
        nextPatch.edits = restored.edits;
        restoredUnchanged = true;
        if (!(nextPatch.reason ?? form.reason).trim() && deferredStepTwo.reason.trim()) {
          nextPatch.reason = deferredStepTwo.reason;
        }
        setDeferredStepTwo(
          restored.unmerged.length > 0
            ? { ...deferredStepTwo, edits: restored.unmerged }
            : null,
        );
      }
    }
    const paymentScopeChanged = 'edits' in nextPatch
      || 'balance' in patch
      || 'observedDate' in patch
      || 'reuse' in patch
      || restoredUnchanged
      || ('reason' in patch && paymentReq.hasOutsideCard);
    if (paymentScopeChanged && !('unchangedAcknowledged' in patch)) {
      nextPatch.unchangedAcknowledged = false;
    }
    if (('allocations' in patch || 'mode' in patch) && !('futureConfirmed' in patch)) {
      nextPatch.futureConfirmed = false;
    }
    if (
      ('allocations' in patch || 'mode' in patch || 'reuse' in patch || 'observedDate' in patch || 'edits' in patch)
      && !('unchangedFunding' in patch)
    ) {
      nextPatch.unchangedFunding = false;
    }
    generation.current += 1;
    setForm((old) => ({ ...old, ...nextPatch }));
    setReviewed(null);
    setDirty(true);
    setError('');
    setFieldError('');
    setReloadAutoNotice(false);
    setStepTwoError('');
  }

  function applyWithOptionalAutoSync(patch: Partial<UpdateForm>) {
    const candidate: UpdateForm = { ...form, ...patch };
    if (canAutoSyncForm(seed, candidate)) {
      patch.allocations = syncAllocationsForDraft(seed, candidate, locale);
      patch.vectorConfirmed = false;
    }
    change(patch);
  }

  function changeBalance(nextBalance: string) {
    applyWithOptionalAutoSync({ balance: nextBalance, unchangedAcknowledged: false });
  }

  function changeObservedDate(nextDate: string) {
    applyWithOptionalAutoSync({ observedDate: nextDate, unchangedAcknowledged: false });
  }

  function changeReuse(checked: boolean) {
    applyWithOptionalAutoSync({ reuse: checked, unchangedFunding: false, unchangedAcknowledged: false });
  }

  function updateManualAllocations(nextAllocations: UpdateForm['allocations']) {
    change({
      allocations: nextAllocations,
      manualVectorEdited: true,
      futureConfirmed: false,
    });
  }

  function selectTransitionMode(nextMode: UpdateForm['mode']) {
    const patch: Partial<UpdateForm> = {
      mode: nextMode,
      fundingConfirmed: false,
      nonCarryConfirmed: false,
      futureConfirmed: false,
      unchangedFunding: false,
    };
    if (nextMode === 'FRESH_START') {
      patch.reuse = false;
      const candidate: UpdateForm = { ...form, mode: 'FRESH_START', reuse: false };
      if (canAutoSyncForm(seed, candidate)) {
        const suggestion = computeFreshStartSuggestion(seed, candidate, locale);
        if (suggestion.kind === 'READY') {
          patch.allocations = suggestion.allocations;
          patch.vectorConfirmed = false;
        }
      }
      change(patch);
      return;
    }
    applyWithOptionalAutoSync(patch);
  }

  function edit(key: string, patch: Partial<DraftEdit>) {
    change({ edits: form.edits.map((e) => (e.key === key ? { ...e, ...patch } : e)) });
  }

  function add(kind: DraftEdit['kind']) {
    change({
      edits: [
        ...form.edits,
        {
          key: crypto.randomUUID(),
          kind,
          identityId: '',
          action: 'CREATE',
          title: '',
          amount: '',
          period: seed.today.slice(0, 7),
          dueDate: '',
          bankDate: '',
          isPossible: false,
          reserveFull: true,
          source: 'TRACKED_CARD',
        },
      ],
    });
  }

  const paymentReq = evaluatePaymentConfirmationRequirement(seed, form, locale);
  const paid = paymentReq.paidEdits.length > 0;
  const review = reviewed ? (reviewed as unknown as { payload: { review: BudgetReviewData } }).payload.review : null;
  const disabled = pending || unknown;
  const current = seed.today.slice(0, 7);
  const currentMonthLabel = formatMonth(current, locale);
  const unresolved = hasUnresolvedPast(seed);
  const autoSyncActive = canAutoSyncForm(seed, form);
  let balanceCents: bigint | null = null;
  if (form.reuse) {
    balanceCents = seed.bank ? BigInt(seed.bank.balanceCents) : null;
  } else {
    balanceCents = parseBalanceCentsOrNull(form.balance, locale);
  }
  const validFormBalance = parseBalanceEuroOrNull(form.balance, locale) !== null;
  const autoSyncPausedByInvalidBalance = autoSyncActive
    && form.balance.trim() !== ''
    && !validFormBalance;
  const freshStartCheck = form.mode === 'FRESH_START' && autoSyncActive
    ? computeFreshStartSuggestion(seed, form, locale)
    : null;
  const freshStartInsufficientAmount = freshStartCheck?.kind === 'INSUFFICIENT_FOR_FUTURE'
    ? freshStartCheck.futureSumCents
    : null;
  const autoSummaryValid = autoSyncActive
    && validFormBalance
    && freshStartInsufficientAmount === null
    && !/^(allocation|period)-/.test(fieldError);
  const showAllocationInputs = allocationsExpanded || !autoSummaryValid;
  const futureDiffs = form.mode === 'FRESH_START'
    ? computeFutureAllocationDiffs(seed, form.allocations, locale)
    : [];
  const movingConflicts = findMovingConflictingEdits(seed, form);
  const saved = history.find((h) => h.receipt.updateId === receipt?.updateId);

  const message = (code: string) => {
    if (code === 'SAME_IDENTITY_COMPOUND_NOT_SUPPORTED') {
      return t('errors.compound');
    }
    if (code === 'PAYMENT_CONFIRMATION_REQUIRED') {
      return t('errors.payment');
    }
    if (code === 'TRANSITION_CONFIRMATION_REQUIRED') {
      return t('chooseTransition');
    }
    if (code === 'OWNER_POLICY_REQUIRED') {
      return t('errors.policy');
    }
    if (code === 'FUTURE_ALLOCATION_REVIEW_REQUIRED') {
      return t('errors.futureReview');
    }
    if (code === 'UNAUTHORIZED' || code === 'FORBIDDEN') {
      setAccessLost(true);
      original.current = null;
      setReviewed(null);
      return t('errors.access');
    }
    if (code.startsWith('STALE_')) {
      return t('errors.stale');
    }
    if (code === 'ORDERING_CONFLICT') {
      return t('errors.ordering');
    }
    if (code === 'HISTORICAL_STATE_CONFLICT' || code === 'HISTORICAL_REPLAY_CONFLICT') {
      return t('errors.historical');
    }
    if (/CONFLICT|REPORT_IMPACT|TARGET_PERIOD/.test(code)) {
      return t('errors.conflict');
    }
    if (/STORAGE|TRANSACTION/.test(code)) {
      return t('errors.storage');
    }
    return t('errors.input');
  };

  async function preview() {
    if (busy.current || unknown) {
      return;
    }
    const version = generation.current;
    setError('');
    setFieldError('');
    setPending(true);
    try {
      const previewForm = withExplicitPreviewConsents(seed, form, locale);
      const command = makeBudgetCommand(seed, previewForm, locale, crypto.randomUUID());
      const valid = parseBudgetDraft(command.payload);
      if (!valid.ok) {
        const gap = cashVectorGap(command.payload);
        if (gap !== null) {
          setFieldError('allocation-0');
          setError(t('allocationGap', { amount: formatMoney(gap, locale) }));
          return;
        }
        let targetField = '';
        if (valid.code === 'PAYMENT_CONFIRMATION_REQUIRED') {
          if (paymentReq.hasOutsideCard && !form.reason.trim() && form.unchangedAcknowledged) {
            targetField = 'reason';
          } else {
            targetField = 'unchangedAcknowledged';
          }
        }
        throw new FormInputError(targetField, valid.code);
      }
      const r = await actions.preview(command);
      if (version !== generation.current) {
        return;
      }
      if (r.ok) {
        setReviewed(r.value);
      } else {
        if (r.code === 'FUTURE_ALLOCATION_REVIEW_REQUIRED') {
          setFieldError('futureConfirmed');
        } else if (r.code === 'PAYMENT_CONFIRMATION_REQUIRED') {
          setFieldError('unchangedAcknowledged');
        }
        setError(message(r.code));
      }
    } catch (e) {
      if (e instanceof FormInputError) {
        setFieldError(e.field);
      }
      setError(message(e instanceof Error ? e.message : 'INVALID_INPUT'));
    } finally {
      setPending(false);
    }
  }

  async function readHistory(id?: string) {
    try {
      const h = await actions.history(id ?? null);
      if (h.ok) {
        setHistory(h.value as unknown as typeof history);
        setReadFailed(false);
      } else {
        if (h.code === 'FORBIDDEN' || h.code === 'UNAUTHORIZED') {
          setAccessLost(true);
          original.current = null;
        }
        setReadFailed(true);
      }
    } catch {
      setReadFailed(true);
    }
  }

  async function applyCommittedReceipt(committed: CommitReceipt, reqId: string | null) {
    setReceipt(committed);
    setLastSavedMode(form.mode);
    const matchedStepTwo = reqId && pendingStepTwoRef.current?.requestId === reqId
      ? pendingStepTwoRef.current.snapshot
      : null;
    if (matchedStepTwo) {
      setDeferredStepTwo({ ...matchedStepTwo, confirmedUpdateId: committed.updateId });
    } else if (deferredStepTwo && deferredStepTwo.confirmedUpdateId === null) {
      setDeferredStepTwo(null);
    }
    pendingStepTwoRef.current = null;
    setUnknown(false);
    setDirty(false);
    setReviewed(null);
    setReloadAutoNotice(false);
    setStepTwoError('');
    notifyBudgetCommitted();
    await readHistory(committed.updateId);
  }

  async function confirm(retry = false) {
    const command = retry ? original.current : reviewed;
    if (!command || busy.current) {
      return;
    }
    const reqId = (command as { requestId?: string }).requestId ?? null;
    if (!retry) {
      if (reqId && deferredStepTwo && deferredStepTwo.confirmedUpdateId === null) {
        pendingStepTwoRef.current = {
          requestId: reqId,
          snapshot: { ...deferredStepTwo, confirmedUpdateId: null },
        };
      } else {
        pendingStepTwoRef.current = null;
      }
    }
    busy.current = true;
    setPending(true);
    original.current = command;
    setError('');
    try {
      const r = await actions.confirm(command);
      if (r.ok) {
        await applyCommittedReceipt(r.value, reqId);
      } else if (r.code === 'COMMIT_OUTCOME_UNKNOWN') {
        setUnknown(true);
        setError(t('unknown'));
      } else {
        pendingStepTwoRef.current = null;
        setUnknown(false);
        setError(message(r.code));
      }
    } catch {
      setUnknown(true);
      setError(t('unknown'));
    } finally {
      busy.current = false;
      setPending(false);
    }
  }

  async function status() {
    const command = original.current as { requestId?: string } | null;
    if (!command?.requestId) {
      return;
    }
    setPending(true);
    try {
      const r = await actions.status(command.requestId);
      if (r.ok && r.value) {
        await applyCommittedReceipt(r.value, command.requestId);
      } else {
        setError(r.ok ? t('unknown') : message(r.code));
      }
    } catch {
      setError(t('unknown'));
    } finally {
      setPending(false);
    }
  }

  async function reload() {
    setPending(true);
    setError('');
    try {
      const r = await actions.load();
      if (r.ok) {
        const nextSeed = r.value as unknown as UpdateSeed;
        const reconciled = reconcileFormAfterReload(seed, nextSeed, form, locale);
        setSeed(nextSeed);
        setReviewed(null);
        setForm(reconciled.form);
        setReloadAutoNotice(reconciled.autoPausedByReload);
        generation.current += 1;
      } else {
        setError(message(r.code));
      }
    } catch {
      setError(message('STORAGE_ERROR'));
    } finally {
      setPending(false);
    }
  }

  function splitConflictingEditsToStepTwo() {
    if ((form.mode !== 'FRESH_START' && form.mode !== 'CARRY') || movingConflicts.length === 0 || unknown || busy.current) {
      return;
    }
    const mode = form.mode;
    const conflictKeys = new Set(movingConflicts.map((item) => item.key));
    const remainingEdits = form.edits.filter((item) => !conflictKeys.has(item.key));
    change({ edits: remainingEdits });
    setDeferredStepTwo((currentDeferred) => mergeDeferredStepTwo(currentDeferred, movingConflicts, mode, form.source, form.reason));
  }

  function restoreDeferredStepTwo() {
    if (!deferredStepTwo || deferredStepTwo.confirmedUpdateId !== null || unknown || busy.current) {
      return;
    }
    const restored = restoreDeferredEditsToDraft(form.edits, deferredStepTwo);
    const nextReason = !form.reason.trim() && deferredStepTwo.reason.trim() ? deferredStepTwo.reason : form.reason;
    change({ edits: restored.edits, reason: nextReason });
    setDeferredStepTwo(
      restored.unmerged.length > 0
        ? { ...deferredStepTwo, edits: restored.unmerged }
        : null,
    );
  }

  async function prepareStepTwo() {
    if (!deferredStepTwo || !receipt || deferredStepTwo.confirmedUpdateId !== receipt.updateId || dirty || busy.current || unknown) {
      return;
    }
    busy.current = true;
    setPending(true);
    setStepTwoError('');
    try {
      const r = await actions.load();
      if (!r.ok) {
        if (r.code === 'UNAUTHORIZED' || r.code === 'FORBIDDEN') {
          setAccessLost(true);
          original.current = null;
          setReviewed(null);
          return;
        }
        setStepTwoError(t('d44Step2LoadFailed'));
        return;
      }
      const nextSeed = r.value as unknown as UpdateSeed;
      const prepared = prepareStepTwoFromSeed(nextSeed, deferredStepTwo);
      if (!prepared.ok) {
        setStepTwoError(t('d44Step2Unavailable'));
        return;
      }
      generation.current += 1;
      pendingStepTwoRef.current = null;
      setSeed(nextSeed);
      setForm(prepared.form);
      setReviewed(null);
      setReceipt(null);
      setDeferredStepTwo(null);
      setLastSavedMode('');
      setDirty(true);
      setError('');
      setFieldError('');
      setReloadAutoNotice(false);
      setAllocationsExpanded(false);
    } catch {
      setStepTwoError(t('d44Step2LoadFailed'));
    } finally {
      busy.current = false;
      setPending(false);
    }
  }

  function consentCheckbox(
    name: 'unchangedAcknowledged' | 'futureConfirmed' | 'unchangedFunding',
    labelText: string,
  ) {
    return (
      <FormControlLabel
        control={(
          <Checkbox
            name={name}
            checked={Boolean(form[name])}
            disabled={disabled}
            onChange={(e) => change({ [name]: e.target.checked })}
            slotProps={{
              input: {
                'aria-invalid': fieldError === name,
                'aria-describedby': fieldError === name ? 'budget-update-error' : undefined,
              },
            }}
          />
        )}
        label={labelText}
      />
    );
  }

  function formatTransitionItems(mode: 'FRESH_START' | 'CARRY', source: string): string {
    const moving = selectMovingTransitionTargets(seed, mode, source);
    const items = [
      ...moving.obligations.map((o) => `${o.title} ${formatMoney(o.outstandingCents, locale)}`),
      ...moving.savings.map((s) => `${s.title} ${formatMoney(s.amountCents, locale)}`),
    ];
    return items.join(', ');
  }

  function previewButtonLabel(): string {
    const formattedBalance = balanceCents !== null ? formatMoney(balanceCents.toString(), locale) : null;
    const seedBalanceFormatted = seed.bank ? formatMoney(seed.bank.balanceCents, locale) : null;

    if (form.mode === 'FRESH_START') {
      const pastNonZero = seed.allocations
        .filter((a) => a.period < current && a.amountCents !== '0')
        .map((a) => formatMonth(a.period, locale));
      const pastText = pastNonZero.length > 0 ? pastNonZero.join(', ') : '—';
      const moving = selectMovingTransitionTargets(seed, 'FRESH_START', '');
      const movingCount = moving.obligations.length + moving.savings.length;
      if (paid) {
        return t('previewFreshStartWithPayment', { month: currentMonthLabel, past: pastText, count: movingCount });
      }
      return t('previewFreshStart', { month: currentMonthLabel, past: pastText, count: movingCount });
    }

    if (form.mode === 'CARRY') {
      const sourceMonth = parsePeriod(form.source).ok ? formatMonth(form.source, locale) : '—';
      if (form.reuse) {
        return t('previewCarryReuse', { source: sourceMonth, amount: seedBalanceFormatted ?? '—' });
      }
      if (formattedBalance && paid) {
        return t('previewCarryActualWithPayment', { source: sourceMonth, amount: formattedBalance });
      }
      if (formattedBalance) {
        return t('previewCarryActual', { source: sourceMonth, amount: formattedBalance });
      }
      return t('previewCarryActualGeneric', { source: sourceMonth });
    }

    if (form.mode === 'DEFER') {
      if (formattedBalance) {
        return t('previewDefer', { amount: formattedBalance });
      }
      return t('previewDeferGeneric');
    }

    if (form.reuse) {
      return t('previewRedistribute', { amount: seedBalanceFormatted ?? '—' });
    }

    if (paid) {
      if (formattedBalance && paymentReq.canHideCheckbox) {
        return t('previewPaymentTracked', { amount: formattedBalance });
      }
      if (formattedBalance) {
        return t('previewPaymentConfirmed', { amount: formattedBalance });
      }
      return t('previewPaymentGeneric');
    }

    if (formattedBalance) {
      return t('previewRoutineWithBalance', { amount: formattedBalance });
    }
    return t('previewRoutineGeneric');
  }

  function confirmButtonLabel(reviewedBalanceCents: string): string {
    const reviewedAmount = formatMoney(reviewedBalanceCents, locale);
    if (form.mode === 'FRESH_START') {
      return t('confirmFreshStart', { month: currentMonthLabel, amount: reviewedAmount });
    }
    if (form.mode === 'CARRY') {
      const sourceMonth = parsePeriod(form.source).ok ? formatMonth(form.source, locale) : '—';
      if (form.reuse) {
        return t('confirmCarryReuse', { source: sourceMonth, amount: reviewedAmount });
      }
      return t('confirmCarryActual', { source: sourceMonth, amount: reviewedAmount });
    }
    if (form.mode === 'DEFER') {
      return t('confirmDefer', { amount: reviewedAmount });
    }
    if (form.reuse) {
      return t('confirmRedistribute', { amount: reviewedAmount });
    }
    if (paid) {
      return t('confirmPayment', { amount: reviewedAmount });
    }
    return t('confirmRoutine', { amount: reviewedAmount });
  }

  if (accessLost) {
    return <Alert severity="error">{t('errors.access')}</Alert>;
  }

  const pastToZeroSummary = seed.allocations
    .filter((a) => a.period < current && a.amountCents !== '0')
    .map((a) => `${formatMonth(a.period, locale)} (${formatMoney(a.amountCents, locale)} → ${formatMoney('0', locale)})`)
    .join(', ');
  const freshStartMovingSummary = formatTransitionItems('FRESH_START', '');
  const diffPeriodSet = new Set(futureDiffs.map((diff) => diff.period));
  const keptFutureSummary = seed.allocations
    .filter((a) => a.period > current && !diffPeriodSet.has(a.period))
    .map((a) => `${formatMonth(a.period, locale)}: ${formatMoney(a.amountCents, locale)}`)
    .join(', ');
  const carrySourceAllocCents = parsePeriod(form.source).ok
    ? (seed.allocations.find((a) => a.period === form.source)?.amountCents ?? '0')
    : null;
  const carryMovingSummary = parsePeriod(form.source).ok
    ? formatTransitionItems('CARRY', form.source)
    : '';
  const collapsedAllocationSummary = form.allocations
    .map((row) => {
      const periodLabel = parsePeriod(row.period).ok ? formatMonth(row.period, locale) : row.period;
      const cents = parseBalanceCentsOrNull(row.amount, locale);
      const amountLabel = cents !== null ? formatMoney(cents.toString(), locale) : row.amount;
      return `${periodLabel}: ${amountLabel}`;
    })
    .join(' · ');
  const showReasonField = form.edits.length > 0 || form.reason.trim().length > 0 || alternatives || paymentReq.hasOutsideCard;
  const br02AmountLabel = balanceCents !== null ? formatMoney(balanceCents.toString(), locale) : null;
  const br02CheckboxLabel = br02AmountLabel
    ? t('paymentUnchangedCheckbox', { amount: br02AmountLabel })
    : t('paymentUnchangedCheckboxUnknownAmount');
  const futureDiffsLabel = futureDiffs
    .map((diff) => `${formatMonth(diff.period, locale)}: ${formatMoney(diff.beforeCents, locale)} → ${formatMoney(diff.afterCents, locale)}`)
    .join('; ');

  function renderPaymentSection() {
    if (!paid) {
      return null;
    }
    if (paymentReq.canHideCheckbox && br02AmountLabel) {
      return <Alert severity="info">{t('paymentTrackedAutoNotice', { amount: br02AmountLabel })}</Alert>;
    }
    if (paymentReq.mode === 'REUSE_BLOCKED') {
      return <Alert severity="warning">{t('paymentReuseBlocked')}</Alert>;
    }
    let warningMessage = t('paymentWarning');
    if (paymentReq.mode === 'UNKNOWN_PRIOR') {
      warningMessage = t('paymentUnknownPriorWarning', { amount: br02AmountLabel ?? '—' });
    } else if (paymentReq.mode === 'OUTSIDE_CARD') {
      warningMessage = t('paymentOutsideWarning');
    }
    return (
      <>
        <Alert severity="warning">{warningMessage}</Alert>
        {consentCheckbox('unchangedAcknowledged', br02CheckboxLabel)}
      </>
    );
  }

  let statusText = '';
  if (pending) {
    statusText = t('working');
  } else if (dirty) {
    statusText = t('unsavedShort');
  }

  const hasPendingUncommittedStepTwo = deferredStepTwo !== null
    && deferredStepTwo.confirmedUpdateId === null
    && deferredStepTwo.edits.length > 0;
  const hasStepTwoOnReceipt = !dirty
    && receipt !== null
    && deferredStepTwo !== null
    && deferredStepTwo.confirmedUpdateId === receipt.updateId
    && deferredStepTwo.edits.length > 0;
  const isPlainRoutinePath = seed.bank !== null
    && !unresolved
    && form.mode === ''
    && !form.reuse
    && !alternatives
    && futureDiffs.length === 0
    && movingConflicts.length === 0
    && !hasPendingUncommittedStepTwo;
  const compactRoutineOrder = isPlainRoutinePath
    && !showAllocationInputs
    && form.edits.length === 0
    && !showReasonField;
  const deferredObligationCount = hasPendingUncommittedStepTwo && deferredStepTwo
    ? deferredStepTwo.edits.filter((e) => e.kind === 'OBLIGATION').length
    : 0;
  const deferredSavingCount = hasPendingUncommittedStepTwo && deferredStepTwo
    ? deferredStepTwo.edits.filter((e) => e.kind === 'SAVING').length
    : 0;
  let balanceHelperText: string | undefined;
  if (fieldError === 'balance') {
    balanceHelperText = error;
  } else if (!compactRoutineOrder) {
    balanceHelperText = t('moneyHint');
  }

  return (
    <Stack spacing={compactRoutineOrder ? { xs: 1.5, sm: 3 } : { xs: 2, sm: 3 }} sx={{ minWidth: 0, '& .MuiFormControlLabel-root': { minHeight: 44 }, '& .MuiCheckbox-root': { minHeight: 44, minWidth: 44 }, '& .MuiButton-root': { whiteSpace: 'normal', textAlign: 'center' } }}>
      <Stack direction="row" sx={{ flexWrap: 'wrap', alignItems: 'baseline', justifyContent: 'space-between', gap: 1 }}>
        <Typography component="h1" variant="h1">{t('title')}</Typography>
        <Button component={Link} href="/" prefetch={false} sx={{ alignSelf: 'center', px: 1 }}>{t('back')}</Button>
      </Stack>
      {!compactRoutineOrder ? (
        <Typography variant="body2" color="text.secondary">{t('description')}</Typography>
      ) : null}
      {entryError ? <Alert severity="warning">{t('errors.conflict')}</Alert> : null}
      {reloadAutoNotice ? <Alert severity="info">{t('reloadAutoPaused')}</Alert> : null}
      {error ? (
        <Alert id="budget-update-error" severity="error" ref={errorRef} tabIndex={-1} role="alert">
          <Stack spacing={1}>
            <Typography>{error}</Typography>
            <Button disabled={pending || unknown} onClick={reload} sx={{ alignSelf: 'flex-start' }}>{t('reloadBase')}</Button>
          </Stack>
        </Alert>
      ) : null}
      {receipt ? (
        <Alert severity="success" ref={resultRef} tabIndex={-1} role="status">
          <Stack spacing={1}>
            <Typography>{t('saved')}</Typography>
            {saved ? (
              <>
                <Typography sx={{ fontVariantNumeric: 'tabular-nums' }}>
                  {t('bank')}: {formatMoney(saved.review.financial.bank.balanceCents, locale)} · {formatCalendarDate(saved.review.financial.bank.observedDate, locale)}
                </Typography>
                {saved.review.financial.allocations.map((a) => (
                  <Typography key={a.period} sx={{ fontVariantNumeric: 'tabular-nums' }}>
                    {formatMonth(a.period, locale)}: {formatMoney(a.amountCents, locale)}
                  </Typography>
                ))}
              </>
            ) : null}
            {hasStepTwoOnReceipt && deferredStepTwo ? (
              <Stack spacing={1} sx={{ mt: 1 }}>
                <Typography>
                  {t('d44Step2Ready', {
                    items: deferredStepTwo.edits
                      .map((item) => item.title || t(item.kind === 'OBLIGATION' ? 'obligation' : 'saving'))
                      .join(', '),
                  })}
                </Typography>
                <Button variant="outlined" disabled={disabled} onClick={() => void prepareStepTwo()} sx={{ alignSelf: 'flex-start' }}>
                  {t('d44Step2Action', {
                    action: t(`action.${deferredStepTwo.edits[0].action}`),
                    title: deferredStepTwo.edits[0].title || t(deferredStepTwo.edits[0].kind === 'OBLIGATION' ? 'obligation' : 'saving'),
                  })}
                </Button>
                {stepTwoError ? <Alert severity="error" role="alert">{stepTwoError}</Alert> : null}
              </Stack>
            ) : null}
            {!dirty && lastSavedMode !== '' ? (
              <Button component={Link} prefetch={false} href="/obligations#monthly-offers" variant="outlined" sx={{ alignSelf: 'flex-start' }}>
                {t('offersAfterTransitionLink')}
              </Button>
            ) : null}
            <Box component="details">
              <Box component="summary">{t('technicalReference')}</Box>
              {receipt.updateId}
            </Box>
          </Stack>
        </Alert>
      ) : null}
      {readFailed ? (
        <Alert severity="warning">
          {t('savedReadFailed')}
          <Button onClick={() => readHistory(receipt?.updateId)}>{t('retryRead')}</Button>
        </Alert>
      ) : null}
      {unknown ? (
        <Alert severity="warning">
          <Typography>{t('unknown')}</Typography>
          <Button onClick={status} disabled={pending}>{t('checkResult')}</Button>
          <Button onClick={() => confirm(true)} disabled={pending}>{t('retrySame')}</Button>
        </Alert>
      ) : null}
      <Box
        component="form"
        noValidate
        ref={formRef}
        onSubmit={(e) => {
          e.preventDefault();
          preview();
        }}
        sx={{
          display: 'grid',
          gridTemplateColumns: { xs: 'minmax(0,1fr)', lg: 'minmax(0,1.2fr) minmax(0,1fr)' },
          gap: compactRoutineOrder ? { xs: 1.5, sm: 3 } : 3,
          minWidth: 0,
        }}
      >
        <Stack spacing={3} sx={{ display: { xs: 'contents', lg: 'flex' }, minWidth: 0 }}>
          <Paper variant="outlined" sx={{ ...(compactRoutineOrder ? { p: { xs: 1.5, sm: 3 }, minWidth: 0 } : box), order: { xs: 1, lg: 0 } }}>
            <Stack spacing={compactRoutineOrder ? { xs: 1.25, sm: 2 } : 2}>
              <Typography component="h2" variant="h3">{t('bank')}</Typography>
              {seed.bank ? (
                <Typography variant={compactRoutineOrder ? 'body2' : 'body1'} sx={{ fontVariantNumeric: 'tabular-nums' }}>
                  {t('previousCheck', { amount: formatMoney(seed.bank.balanceCents, locale), date: formatCalendarDate(seed.bank.observedDate, locale) })}
                </Typography>
              ) : null}
              <TextField
                name="balance"
                label={t('balance')}
                size={compactRoutineOrder ? 'small' : 'medium'}
                value={form.balance}
                disabled={disabled || form.reuse}
                error={fieldError === 'balance'}
                onChange={(e) => changeBalance(e.target.value)}
                helperText={balanceHelperText}
                slotProps={{ htmlInput: { inputMode: 'decimal', autoComplete: 'off' } }}
              />
              <TextField
                name="observedDate"
                label={t(form.reuse ? 'effectiveDate' : 'observedDate')}
                type="date"
                size={compactRoutineOrder ? 'small' : 'medium'}
                value={form.observedDate}
                disabled={disabled}
                error={fieldError === 'observedDate'}
                helperText={fieldError === 'observedDate' ? error : undefined}
                onChange={(e) => changeObservedDate(e.target.value)}
                slotProps={{ inputLabel: { shrink: true }, htmlInput: { max: seed.today } }}
              />
              {seed.placement && form.observedDate === seed.today ? (
                <Typography variant="body2" color="text.secondary">{t('sameDayHint')}</Typography>
              ) : null}
              {!showAllocationInputs ? (
                <Stack spacing={compactRoutineOrder ? 0.5 : 1} sx={{ pt: 1, borderTop: 1, borderColor: 'divider' }}>
                  <Typography variant="body2" sx={{ fontVariantNumeric: 'tabular-nums', overflowWrap: 'anywhere' }}>
                    {t('allocationsSummary', { summary: collapsedAllocationSummary })} ({t('allocationsAutoHint')})
                  </Typography>
                  <Button
                    variant="text"
                    disabled={disabled}
                    aria-expanded={false}
                    onClick={() => setAllocationsExpanded(true)}
                    sx={{ alignSelf: 'flex-start', px: 0.5 }}
                  >
                    {t('editAllocations')}
                  </Button>
                </Stack>
              ) : null}
              {!compactRoutineOrder ? (
                <Typography variant="body2" color="text.secondary">{t('memoryOnly')}</Typography>
              ) : null}
            </Stack>
          </Paper>

          {seed.bank && !isPlainRoutinePath ? (
            <Paper variant="outlined" sx={{ ...box, order: { xs: compactRoutineOrder ? 3 : 2, lg: 0 } }}>
              <Stack spacing={2}>
                {unresolved ? (
                  <>
                    <Typography component="h2" variant="h3">{t('transitionHeading', { month: currentMonthLabel })}</Typography>
                    <Typography>{t('chooseTransition')}</Typography>
                    <Button
                      variant={form.mode === 'FRESH_START' ? 'contained' : 'outlined'}
                      disabled={disabled}
                      aria-pressed={form.mode === 'FRESH_START'}
                      onClick={() => selectTransitionMode('FRESH_START')}
                    >
                      {t('startFresh')}
                    </Button>
                  </>
                ) : (
                  <Typography variant="body2" color="text.secondary">{t('sameMonthRoutine')}</Typography>
                )}

                {form.mode === 'FRESH_START' ? (
                  <Stack spacing={1} sx={{ pl: 1, borderLeft: 2, borderColor: 'primary.main' }}>
                    {pastToZeroSummary ? <Typography variant="body2">{t('summaryZeroPast', { list: pastToZeroSummary })}</Typography> : null}
                    {freshStartMovingSummary ? <Typography variant="body2">{t('summaryMovingItems', { month: currentMonthLabel, list: freshStartMovingSummary })}</Typography> : null}
                    {keptFutureSummary ? <Typography variant="body2">{t('summaryKeptFuture', { list: keptFutureSummary })}</Typography> : null}
                  </Stack>
                ) : null}

                {freshStartInsufficientAmount !== null ? (
                  <Alert severity="warning">
                    {t('freshStartInsufficientFuture', { amount: formatMoney(freshStartInsufficientAmount, locale) })}
                  </Alert>
                ) : null}

                <Button
                  disabled={disabled}
                  aria-expanded={alternatives || form.mode === 'CARRY' || form.mode === 'DEFER' || form.reuse}
                  onClick={() => setAlternatives(!alternatives)}
                  sx={{ alignSelf: 'flex-start' }}
                >
                  {t('otherActions')}
                </Button>

                {alternatives || form.mode === 'CARRY' || form.mode === 'DEFER' || form.reuse ? (
                  <Stack spacing={2}>
                    <Typography component="h3" variant="h6">{t('transition')}</Typography>
                    <FormControlLabel
                      label={t('reuse')}
                      control={(
                        <Checkbox
                          name="reuse"
                          checked={form.reuse}
                          disabled={disabled || !seed.bank || paid || form.mode === 'FRESH_START'}
                          onChange={(e) => changeReuse(e.target.checked)}
                        />
                      )}
                    />
                    <TextField
                      fullWidth
                      select
                      label={t('mode')}
                      value={form.mode}
                      disabled={disabled}
                      slotProps={{ select: { displayEmpty: true }, inputLabel: { shrink: true } }}
                      onChange={(e) => selectTransitionMode(e.target.value as UpdateForm['mode'])}
                    >
                      <MenuItem value="">{t('noTransition')}</MenuItem>
                      {(['CARRY', 'FRESH_START', 'DEFER'] as const).map((m) => (
                        <MenuItem key={m} value={m}>{t(`modeLabel.${m}`)}</MenuItem>
                      ))}
                    </TextField>

                    {form.mode === 'CARRY' ? (
                      <Stack spacing={1}>
                        <FormLabel htmlFor={sourcePeriodId} disabled={disabled} sx={{ color: 'text.primary', whiteSpace: 'normal', overflowWrap: 'anywhere' }}>
                          {t('source')}
                        </FormLabel>
                        <TextField
                          id={sourcePeriodId}
                          type="month"
                          value={form.source}
                          disabled={disabled}
                          onChange={(e) => change({ source: e.target.value })}
                        />
                        {carrySourceAllocCents !== null ? (
                          <Typography variant="body2">
                            {t('summaryCarrySource', { month: formatMonth(form.source, locale), amount: formatMoney(carrySourceAllocCents, locale) })}
                          </Typography>
                        ) : null}
                        {carryMovingSummary ? (
                          <Typography variant="body2">
                            {t('summaryMovingItems', { month: currentMonthLabel, list: carryMovingSummary })}
                          </Typography>
                        ) : null}
                        <Typography variant="body2" color="text.secondary">
                          {form.reuse
                            ? t('summaryCarryReuse', { amount: formatMoney(seed.bank.balanceCents, locale) })
                            : t('summaryCarryActual')}
                        </Typography>
                      </Stack>
                    ) : null}

                    {form.mode === 'DEFER' ? (
                      <Typography variant="body2" color="text.secondary">
                        {t('summaryDefer', { amount: balanceCents !== null ? formatMoney(balanceCents.toString(), locale) : '—' })}
                      </Typography>
                    ) : null}

                    {form.reuse && !form.mode ? (
                      <Stack spacing={1}>
                        <Typography variant="body2" color="text.secondary">
                          {t('summaryRedistribute', { amount: formatMoney(seed.bank.balanceCents, locale) })}
                        </Typography>
                        {consentCheckbox('unchangedFunding', t('unchangedFundingConsent'))}
                      </Stack>
                    ) : null}
                  </Stack>
                ) : null}

                {form.mode === 'FRESH_START' && futureDiffs.length > 0 ? (
                  consentCheckbox('futureConfirmed', t('futureConsentConfirm', { changes: futureDiffsLabel }))
                ) : null}

                {movingConflicts.length > 0 ? (
                  <Alert severity="warning">
                    <Stack spacing={1}>
                      <Typography>
                        {t('d44ProactiveWarning', {
                          items: movingConflicts
                            .map((item) => item.title || t(item.kind === 'OBLIGATION' ? 'obligation' : 'saving'))
                            .join(', '),
                        })}
                      </Typography>
                      <Button variant="outlined" disabled={disabled} onClick={splitConflictingEditsToStepTwo} sx={{ alignSelf: 'flex-start' }}>
                        {t('d44SplitAction')}
                      </Button>
                    </Stack>
                  </Alert>
                ) : null}

                {hasPendingUncommittedStepTwo && deferredStepTwo ? (
                  <Alert severity="info">
                    <Stack spacing={1}>
                      <Typography>
                        {t('d44PendingInStep2', {
                          items: deferredStepTwo.edits
                            .map((item) => item.title || t(item.kind === 'OBLIGATION' ? 'obligation' : 'saving'))
                            .join(', '),
                        })}
                      </Typography>
                      <Button variant="text" disabled={disabled} onClick={restoreDeferredStepTwo} sx={{ alignSelf: 'flex-start', px: 0.5 }}>
                        {t('d44RestoreToStep1')}
                      </Button>
                    </Stack>
                  </Alert>
                ) : null}
              </Stack>
            </Paper>
          ) : null}

          {showAllocationInputs ? (
            <Paper variant="outlined" sx={{ ...box, order: { xs: compactRoutineOrder ? 3 : 2, lg: 0 } }}>
              <Stack spacing={2}>
                <Typography component="h2" variant="h3">{t('allocations')}</Typography>
                {autoSyncPausedByInvalidBalance ? (
                  <Typography variant="body2" color="text.secondary" sx={{ overflowWrap: 'anywhere' }}>
                    {t('autoModePausedInvalid', { month: currentMonthLabel })}
                  </Typography>
                ) : null}
                {form.allocations.map((a, i) => (
                  <Stack key={a.key} spacing={1}>
                    <TextField
                      name={`period-${i}`}
                      label={t('period')}
                      type="month"
                      value={a.period}
                      disabled={disabled}
                      error={fieldError === `period-${i}`}
                      helperText={fieldError === `period-${i}` ? error : undefined}
                      onChange={(e) => updateManualAllocations(form.allocations.map((x) => (x.key === a.key ? { ...x, period: e.target.value } : x)))}
                      slotProps={{ inputLabel: { shrink: true } }}
                    />
                    <TextField
                      name={`allocation-${i}`}
                      label={t('allocated')}
                      value={a.amount}
                      disabled={disabled}
                      error={fieldError === `allocation-${i}`}
                      helperText={fieldError === `allocation-${i}` ? error : undefined}
                      onChange={(e) => updateManualAllocations(form.allocations.map((x) => (x.key === a.key ? { ...x, amount: e.target.value } : x)))}
                      slotProps={{ htmlInput: { inputMode: 'decimal', autoComplete: 'off' } }}
                    />
                    <Button disabled={disabled} onClick={() => updateManualAllocations(form.allocations.filter((x) => x.key !== a.key))}>
                      {t('remove')}
                    </Button>
                  </Stack>
                ))}
                <Stack direction="row" sx={{ flexWrap: 'wrap', gap: 1 }}>
                  <Button disabled={disabled} onClick={() => updateManualAllocations([...form.allocations, { key: crypto.randomUUID(), period: '', amount: '' }])}>
                    {t('addMonth')}
                  </Button>
                  {autoSummaryValid ? (
                    <Button variant="text" disabled={disabled} aria-expanded={true} onClick={() => setAllocationsExpanded(false)}>
                      {t('collapseAllocations')}
                    </Button>
                  ) : null}
                </Stack>
              </Stack>
            </Paper>
          ) : null}

          <Paper variant="outlined" sx={{ ...(form.edits.length === 0 && !showReasonField ? { p: { xs: 1.5, sm: 2 }, minWidth: 0 } : box), order: { xs: compactRoutineOrder ? 4 : 3, lg: 0 } }}>
            <Stack spacing={form.edits.length === 0 && !showReasonField ? 1 : 2}>
              {form.edits.length > 0 || showReasonField ? (
                <Typography component="h2" variant="h3">{t('edits')}</Typography>
              ) : null}
              <BudgetEditors seed={seed} form={form} disabled={disabled} fieldError={fieldError} error={error} edit={edit} change={change} />
              <Stack direction={{ xs: 'column', sm: 'row' }} sx={{ flexWrap: 'wrap', gap: 1 }}>
                <Button
                  disabled={disabled || form.edits.filter((e) => e.kind === 'OBLIGATION').length + deferredObligationCount >= MAX_EDITS_PER_KIND}
                  onClick={() => add('OBLIGATION')}
                >
                  {t('addObligation')}
                </Button>
                <Button
                  disabled={disabled || form.edits.filter((e) => e.kind === 'SAVING').length + deferredSavingCount >= MAX_EDITS_PER_KIND}
                  onClick={() => add('SAVING')}
                >
                  {t('addSaving')}
                </Button>
                {isPlainRoutinePath ? (
                  <Button disabled={disabled} aria-expanded={false} onClick={() => setAlternatives(true)}>
                    {t('otherActions')}
                  </Button>
                ) : null}
              </Stack>
              {showReasonField ? (
                <Stack spacing={1}>
                  <FormLabel htmlFor={reasonId} required={paymentReq.hasOutsideCard} disabled={disabled} sx={{ color: 'text.primary', whiteSpace: 'normal', overflowWrap: 'anywhere' }}>
                    {t('reason')}
                  </FormLabel>
                  <TextField
                    id={reasonId}
                    name="reason"
                    value={form.reason}
                    required={paymentReq.hasOutsideCard}
                    disabled={disabled}
                    error={fieldError === 'reason'}
                    helperText={paymentReq.hasOutsideCard ? t('outsideReasonRequired') : undefined}
                    onChange={(e) => change({ reason: e.target.value })}
                  />
                </Stack>
              ) : null}
            </Stack>
          </Paper>
        </Stack>

        <Stack spacing={3} sx={{ display: { xs: 'contents', lg: 'flex' }, minWidth: 0, alignSelf: 'start' }}>
          <Paper variant="outlined" sx={{ ...(compactRoutineOrder ? { p: { xs: 1.5, sm: 3 }, minWidth: 0 } : box), order: { xs: compactRoutineOrder ? 2 : 4, lg: 0 } }}>
            <Stack spacing={compactRoutineOrder ? { xs: 1.5, sm: 2 } : 2}>
              <Typography component="h2" variant="h3">{t('review')}</Typography>
              {renderPaymentSection()}
              <Button type="submit" variant={review ? 'outlined' : 'contained'} disabled={pending || unknown}>
                {pending ? t('working') : previewButtonLabel()}
              </Button>
              {review ? (
                <>
                  <Alert severity="info">{t('notSaved')}</Alert>
                  <Review review={review} />
                  <Button variant="contained" disabled={disabled} onClick={() => confirm()}>
                    {confirmButtonLabel(review.financial.bank.balanceCents)}
                  </Button>
                </>
              ) : null}
            </Stack>
          </Paper>
          <Stack spacing={compactRoutineOrder ? 1.5 : 3} sx={{ minWidth: 0, order: { xs: 5, lg: 0 } }}>
            {compactRoutineOrder ? (
              <Typography variant="body2" color="text.secondary">{t('memoryOnly')}</Typography>
            ) : null}
            {!error ? <Button disabled={pending || unknown} onClick={reload}>{t('reloadBase')}</Button> : null}
            <Button disabled={pending} onClick={() => readHistory()}>{t('history')}</Button>
            {history
              .filter((h) => h.receipt.updateId !== receipt?.updateId)
              .map((h) => (
                <Paper key={h.receipt.updateId} variant="outlined" sx={box}>
                  <Box component="details">
                    <Box component="summary">{t('technicalReference')}</Box>
                    {h.receipt.updateId}
                  </Box>
                  <Typography>
                    {t('recordedAt')}: {new Intl.DateTimeFormat(locale, { dateStyle: 'long', timeStyle: 'short', timeZone: 'Europe/Berlin' }).format(new Date(h.recordedAt))}
                  </Typography>
                  <Review review={h.review} />
                </Paper>
              ))}
          </Stack>
        </Stack>
      </Box>
      <Typography role="status" aria-live="polite">{statusText}</Typography>
    </Stack>
  );
}
