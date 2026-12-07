import { parseEuroDecimal, formatEuroDecimal, parseCentsString } from '@/domain/money/money-codec';
import { parsePeriod } from '@/domain/periods/period';
import type { CanonicalValue, CommitReceipt } from '@/domain/updates/contracts';
import type { BudgetResult } from '@/domain/budget-update/ports';
import { parseBerlinDate } from '@/shared/pure/calendar';

export class FormInputError extends Error {constructor(readonly field:string,code='INVALID_INPUT'){super(code);}}

export type SeedObligation={id:string;obligationId:string;title:string;dueDate:string|null;originalCents:string;outstandingCents:string;
  status:'UNPAID'|'PAID'|'CANCELLED';isPossible:boolean;reserveFull:boolean;fundingPeriod:string};
export type SeedSaving={id:string;savingsId:string;title:string;amountCents:string;status:'ACTIVE'|'RELEASED';fundingPeriod:string};
export type UpdateSeed={revision:string;knowledgeCut:string;today:string;baseCheckpointId:string|null;baseVectorId:string|null;
  bank:{balanceCents:string;observedDate:string}|null;allocations:{period:string;amountCents:string}[];
  obligations:SeedObligation[];savings:SeedSaving[];placement:{id:string;afterPositionId:string|null}|null};
export type DraftEdit={key:string;kind:'OBLIGATION'|'SAVING';identityId:string;action:string;title:string;amount:string;period:string;dueDate:string;bankDate:string;
  isPossible:boolean;reserveFull:boolean;source:'TRACKED_CARD'|'OUTSIDE_TRACKED_CARD'};
export type UpdateForm={balance:string;observedDate:string;reuse:boolean;mode:''|'CARRY'|'FRESH_START'|'DEFER';source:string;
  allocations:{key:string;period:string;amount:string}[];edits:DraftEdit[];vectorConfirmed:boolean;bankAffirmed:boolean;unchangedAcknowledged:boolean;
  fundingConfirmed:boolean;nonCarryConfirmed:boolean;unchangedFunding:boolean;futureConfirmed:boolean;reason:string;
  manualVectorEdited:boolean;autoBlockedByReload:boolean};
export type BudgetActions={load:()=>Promise<BudgetResult<CanonicalValue>>;preview:(input:unknown)=>Promise<BudgetResult<CanonicalValue>>;
  confirm:(input:unknown)=>Promise<BudgetResult<CommitReceipt>>;status:(id:unknown)=>Promise<BudgetResult<CommitReceipt|null>>;
  history:(id?:unknown)=>Promise<BudgetResult<CanonicalValue>>};
export type FreshStartSuggestion =
  | Readonly<{ kind: 'UNAVAILABLE_BALANCE' }>
  | Readonly<{ kind: 'INSUFFICIENT_FOR_FUTURE'; futureSumCents: string }>
  | Readonly<{ kind: 'READY'; allocations: UpdateForm['allocations'] }>;
export type PaymentConfirmationRequirement = Readonly<{
  paidEdits: readonly DraftEdit[];
  priorKnown: boolean;
  hasOutsideCard: boolean;
  canHideCheckbox: boolean;
  mode:
    | 'NONE'
    | 'TRACKED_CHANGED_BALANCE'
    | 'REUSE_BLOCKED'
    | 'UNKNOWN_PRIOR'
    | 'OUTSIDE_CARD'
    | 'UNCHANGED_OR_INVALID_BALANCE';
}>;
export type FutureAllocationDiff = Readonly<{
  period: string;
  beforeCents: string;
  afterCents: string;
}>;
export type DeferredStepTwo = Readonly<{
  edits: readonly DraftEdit[];
  reason: string;
  mode: 'FRESH_START' | 'CARRY';
  source: string;
  confirmedUpdateId: string | null;
}>;
export function euro(cents:string){const p=parseCentsString(cents);if(!p.ok)throw Error('INVALID_INPUT');const f=formatEuroDecimal(p.value);if(!f.ok)throw Error('INVALID_INPUT');return f.value;}
export function inputCents(text:string,locale:string,field='balance'){const normalized=['ru','de','en'].includes(locale)?text.replace(',','.'):text;const p=parseEuroDecimal(normalized);
  if(!p.ok||p.value<0n)throw new FormInputError(field);return p.value.toString();}

export function hasUnresolvedPast(seed: UpdateSeed): boolean {
  const target = seed.today.slice(0, 7);
  return seed.allocations.some((a) => a.period < target && a.amountCents !== '0')
    || seed.obligations.some((o) => o.status === 'UNPAID' && o.fundingPeriod < target)
    || seed.savings.some((s) => s.status === 'ACTIVE' && s.fundingPeriod < target);
}

export function isValidCurrentMonthObservedDate(observedDate: string, today: string): boolean {
  const parsed = parseBerlinDate(observedDate);
  if (!parsed.ok) {
    return false;
  }
  return parsed.value <= today && parsed.value.slice(0, 7) === today.slice(0, 7);
}

export function isAutoEligibleSeed(seed: UpdateSeed): boolean {
  if (hasUnresolvedPast(seed)) {
    return false;
  }
  const target = seed.today.slice(0, 7);
  if (seed.allocations.length === 0) {
    return true;
  }
  let hasCurrent = false;
  const seen = new Set<string>();
  for (const allocation of seed.allocations) {
    if (seen.has(allocation.period)) {
      return false;
    }
    seen.add(allocation.period);
    if (allocation.period > target) {
      return false;
    }
    if (allocation.period < target && allocation.amountCents !== '0') {
      return false;
    }
    if (allocation.period === target) {
      hasCurrent = true;
    }
  }
  return hasCurrent;
}

export function parseBalanceEuroOrNull(balance: string, locale: string): string | null {
  try {
    return euro(inputCents(balance, locale));
  } catch {
    return null;
  }
}

export function parseBalanceCentsOrNull(balance: string, locale: string): bigint | null {
  try {
    return BigInt(inputCents(balance, locale));
  } catch {
    return null;
  }
}

export function paidPaymentEdits(edits: readonly DraftEdit[]): readonly DraftEdit[] {
  return edits.filter((edit) => {
    return edit.kind === 'OBLIGATION' && (edit.action === 'PAID' || edit.action === 'PARTIAL_SETTLEMENT');
  });
}

export function isPriorBankKnown(seed: UpdateSeed, observedDate: string): boolean {
  if (!seed.bank) {
    return false;
  }
  const parsed = parseBerlinDate(observedDate);
  if (!parsed.ok || parsed.value > seed.today) {
    return false;
  }
  return parsed.value === seed.today || parsed.value > seed.bank.observedDate;
}

export function evaluatePaymentConfirmationRequirement(
  seed: UpdateSeed,
  form: UpdateForm,
  locale: string,
): PaymentConfirmationRequirement {
  const paidEdits = paidPaymentEdits(form.edits);
  const priorKnown = isPriorBankKnown(seed, form.observedDate);
  const hasOutsideCard = paidEdits.some((edit) => edit.source === 'OUTSIDE_TRACKED_CARD');

  const makeResult = (
    mode: PaymentConfirmationRequirement['mode'],
    canHideCheckbox = false,
  ): PaymentConfirmationRequirement => ({
    paidEdits,
    priorKnown,
    hasOutsideCard,
    canHideCheckbox,
    mode,
  });

  if (paidEdits.length === 0) {
    return makeResult('NONE');
  }

  if (form.reuse) {
    return makeResult('REUSE_BLOCKED');
  }

  const actualCents = parseBalanceCentsOrNull(form.balance, locale);
  const changedFromPrior = priorKnown
    && seed.bank !== null
    && actualCents !== null
    && actualCents !== BigInt(seed.bank.balanceCents);
  if (priorKnown && !hasOutsideCard && changedFromPrior) {
    return makeResult('TRACKED_CHANGED_BALANCE', true);
  }

  if (!priorKnown) {
    return makeResult('UNKNOWN_PRIOR');
  }

  if (hasOutsideCard) {
    return makeResult('OUTSIDE_CARD');
  }

  return makeResult('UNCHANGED_OR_INVALID_BALANCE');
}

export function computeFutureAllocationDiffs(
  seed: UpdateSeed,
  allocations: UpdateForm['allocations'],
  locale: string,
): readonly FutureAllocationDiff[] {
  const target = seed.today.slice(0, 7);
  const seedFuture = new Map<string, bigint>();
  for (const row of seed.allocations) {
    if (row.period > target) {
      seedFuture.set(row.period, BigInt(row.amountCents));
    }
  }

  const formFuture = new Map<string, bigint>();
  const invalidPeriods = new Set<string>();
  for (const row of allocations) {
    const parsedPeriod = parsePeriod(row.period);
    if (!parsedPeriod.ok || parsedPeriod.value <= target) {
      continue;
    }
    if (formFuture.has(parsedPeriod.value)) {
      invalidPeriods.add(parsedPeriod.value);
      continue;
    }
    const cents = parseBalanceCentsOrNull(row.amount, locale);
    if (cents === null) {
      invalidPeriods.add(parsedPeriod.value);
      continue;
    }
    formFuture.set(parsedPeriod.value, cents);
  }

  const futurePeriods = [...new Set([...seedFuture.keys(), ...formFuture.keys()])].sort();
  const diffs: FutureAllocationDiff[] = [];
  for (const period of futurePeriods) {
    if (invalidPeriods.has(period)) {
      continue;
    }
    const beforeCents = seedFuture.get(period) ?? 0n;
    const afterCents = formFuture.get(period) ?? 0n;
    if (beforeCents !== afterCents) {
      diffs.push({
        period,
        beforeCents: beforeCents.toString(),
        afterCents: afterCents.toString(),
      });
    }
  }
  return diffs;
}

export const MAX_EDITS_PER_KIND = 7;

export function selectMovingTransitionTargets(
  seed: UpdateSeed,
  mode: '' | 'CARRY' | 'FRESH_START' | 'DEFER' | 'REDISTRIBUTE',
  source: string,
  periodChanged?: (period: string) => boolean,
): Readonly<{
  obligations: UpdateSeed['obligations'];
  savings: UpdateSeed['savings'];
}> {
  const target = seed.today.slice(0, 7);
  const matchesPeriod = (period: string): boolean => {
    if (mode === 'CARRY') {
      return Boolean(source) && period === source;
    }
    if (mode === 'FRESH_START') {
      return period < target;
    }
    if (mode === 'REDISTRIBUTE') {
      return period < target && (periodChanged ? periodChanged(period) : false);
    }
    return false;
  };
  return {
    obligations: seed.obligations.filter((o) => o.status === 'UNPAID' && matchesPeriod(o.fundingPeriod)),
    savings: seed.savings.filter((s) => s.status === 'ACTIVE' && matchesPeriod(s.fundingPeriod)),
  };
}

export function findMovingConflictingEdits(
  seed: UpdateSeed,
  form: UpdateForm,
): readonly DraftEdit[] {
  if (form.mode !== 'FRESH_START' && form.mode !== 'CARRY') {
    return [];
  }
  const moving = selectMovingTransitionTargets(seed, form.mode, form.source);
  const movingObligations = new Set(moving.obligations.map((o) => o.obligationId));
  const movingSavings = new Set(moving.savings.map((s) => s.savingsId));
  return form.edits.filter((edit) => {
    if (!edit.identityId) {
      return false;
    }
    if (edit.kind === 'OBLIGATION') {
      return movingObligations.has(edit.identityId);
    }
    return movingSavings.has(edit.identityId);
  });
}

export function restoreDeferredEditsToDraft(
  currentEdits: readonly DraftEdit[],
  deferred: DeferredStepTwo,
): Readonly<{ edits: DraftEdit[]; unmerged: DraftEdit[] }> {
  let obligationCount = currentEdits.filter((e) => e.kind === 'OBLIGATION').length;
  let savingCount = currentEdits.filter((e) => e.kind === 'SAVING').length;
  const restored: DraftEdit[] = [];
  const unmerged: DraftEdit[] = [];

  for (const item of deferred.edits) {
    if (item.kind === 'OBLIGATION') {
      if (obligationCount >= MAX_EDITS_PER_KIND) {
        unmerged.push(item);
        continue;
      }
      obligationCount += 1;
    } else {
      if (savingCount >= MAX_EDITS_PER_KIND) {
        unmerged.push(item);
        continue;
      }
      savingCount += 1;
    }
    restored.push({ ...item, key: crypto.randomUUID() });
  }

  return { edits: [...currentEdits, ...restored], unmerged };
}

export function mergeDeferredStepTwo(
  current: DeferredStepTwo | null,
  moving: readonly DraftEdit[],
  mode: 'FRESH_START' | 'CARRY',
  source: string,
  reason: string,
): DeferredStepTwo {
  const sameScope = current !== null
    && current.confirmedUpdateId === null
    && current.mode === mode
    && (mode === 'FRESH_START' || current.source === source);

  if (!sameScope || current === null) {
    return {
      edits: [...moving],
      reason,
      mode,
      source,
      confirmedUpdateId: null,
    };
  }

  const incomingById = new Map<string, DraftEdit>();
  for (const item of moving) {
    incomingById.set(`${item.kind}:${item.identityId}`, item);
  }
  const merged = current.edits.map((existing) => {
    const replacement = incomingById.get(`${existing.kind}:${existing.identityId}`);
    if (replacement) {
      incomingById.delete(`${existing.kind}:${existing.identityId}`);
      return replacement;
    }
    return existing;
  });
  for (const remainder of incomingById.values()) {
    merged.push(remainder);
  }

  return {
    edits: merged,
    reason: reason.trim() ? reason : current.reason,
    mode,
    source,
    confirmedUpdateId: null,
  };
}

export function prepareStepTwoFromSeed(
  nextSeed: UpdateSeed,
  deferred: DeferredStepTwo,
): { ok: true; form: UpdateForm } | { ok: false; code: 'ITEM_UNAVAILABLE' } {
  const preparedEdits: DraftEdit[] = [];
  for (const edit of deferred.edits) {
    if (edit.kind === 'OBLIGATION') {
      const obligation = nextSeed.obligations.find(
        (item) => item.obligationId === edit.identityId && item.status === 'UNPAID',
      );
      if (!obligation) {
        return { ok: false, code: 'ITEM_UNAVAILABLE' };
      }
      let nextAmount = edit.amount;
      if (edit.action === 'PAID') {
        nextAmount = euro(obligation.outstandingCents);
      } else if (edit.action === 'AMEND' && !edit.amount.trim()) {
        nextAmount = euro(obligation.originalCents);
      }
      preparedEdits.push({
        ...edit,
        key: crypto.randomUUID(),
        title: edit.action === 'AMEND' && edit.title.trim() ? edit.title : obligation.title,
        amount: nextAmount,
        period: obligation.fundingPeriod,
      });
      continue;
    }

    const saving = nextSeed.savings.find(
      (item) => item.savingsId === edit.identityId && item.status === 'ACTIVE',
    );
    if (!saving) {
      return { ok: false, code: 'ITEM_UNAVAILABLE' };
    }
    const nextAmount = edit.action === 'FULL_RELEASE'
      ? euro(saving.amountCents)
      : edit.amount;
    preparedEdits.push({
      ...edit,
      key: crypto.randomUUID(),
      title: edit.action === 'AMEND' && edit.title.trim() ? edit.title : saving.title,
      amount: nextAmount,
      period: saving.fundingPeriod,
    });
  }

  return {
    ok: true,
    form: {
      ...initialForm(nextSeed),
      edits: preparedEdits,
      reason: deferred.reason,
    },
  };
}

export function withExplicitPreviewConsents(
  seed: UpdateSeed,
  form: UpdateForm,
  locale: string,
): UpdateForm {
  const paymentRequirement = evaluatePaymentConfirmationRequirement(seed, form, locale);
  const futureDiffs = form.mode === 'FRESH_START'
    ? computeFutureAllocationDiffs(seed, form.allocations, locale)
    : [];

  let bankAffirmed = false;
  let unchangedAcknowledged = false;
  if (paymentRequirement.paidEdits.length > 0) {
    if (paymentRequirement.canHideCheckbox) {
      bankAffirmed = true;
      unchangedAcknowledged = false;
    } else if (form.unchangedAcknowledged) {
      bankAffirmed = true;
      unchangedAcknowledged = true;
    }
  }

  return {
    ...form,
    vectorConfirmed: true,
    fundingConfirmed: form.mode === 'CARRY' || form.mode === 'FRESH_START',
    nonCarryConfirmed: form.mode === 'FRESH_START',
    futureConfirmed: form.mode === 'FRESH_START' && futureDiffs.length > 0 && form.futureConfirmed,
    unchangedFunding: form.reuse && !form.mode ? form.unchangedFunding : false,
    bankAffirmed,
    unchangedAcknowledged,
  };
}

export function syncAllocationsWithBalance(
  allocations: UpdateForm['allocations'],
  targetPeriod: string,
  balance: string,
  locale: string,
): UpdateForm['allocations'] {
  const nextAmount = parseBalanceEuroOrNull(balance, locale) ?? '';
  let found = false;
  const updated = allocations.map((row) => {
    if (row.period !== targetPeriod) {
      return row;
    }
    found = true;
    return { ...row, amount: nextAmount };
  });
  if (!found) {
    return [...updated, { key: 'a-current', period: targetPeriod, amount: nextAmount }];
  }
  return updated;
}

function clearCurrentAllocation(
  allocations: UpdateForm['allocations'],
  targetPeriod: string,
): UpdateForm['allocations'] {
  return allocations.map((row) => (
    row.period === targetPeriod ? { ...row, amount: '' } : row
  ));
}

export function canAutoSyncForm(seed: UpdateSeed, form: UpdateForm): boolean {
  if (form.manualVectorEdited || form.autoBlockedByReload || form.reuse) {
    return false;
  }
  if (!isValidCurrentMonthObservedDate(form.observedDate, seed.today)) {
    return false;
  }
  if (form.mode === '') {
    return isAutoEligibleSeed(seed);
  }
  return form.mode === 'FRESH_START';
}

export function computeFreshStartSuggestion(
  seed: UpdateSeed,
  form: UpdateForm,
  locale: string,
): FreshStartSuggestion {
  const target = seed.today.slice(0, 7);
  let balanceCents: bigint;
  try {
    balanceCents = BigInt(inputCents(form.balance, locale));
  } catch {
    return { kind: 'UNAVAILABLE_BALANCE' };
  }

  const futureSeedRows = seed.allocations
    .filter((a) => a.period > target)
    .sort((a, b) => a.period.localeCompare(b.period));
  const futureSum = futureSeedRows.reduce((sum, row) => sum + BigInt(row.amountCents), 0n);
  if (balanceCents < futureSum) {
    return { kind: 'INSUFFICIENT_FOR_FUTURE', futureSumCents: futureSum.toString() };
  }

  const pastPeriods = [
    ...new Set(
      [...seed.allocations, ...form.allocations]
        .map((a) => a.period)
        .filter((period) => Boolean(period) && period < target),
    ),
  ].sort();

  const currentCents = (balanceCents - futureSum).toString();
  const entries = [
    ...pastPeriods.map((period) => ({ period, amount: '0.00' })),
    { period: target, amount: euro(currentCents) },
    ...futureSeedRows.map((row) => ({ period: row.period, amount: euro(row.amountCents) })),
  ];
  const allocations = entries.map((entry, index) => ({
    key: 'fs-' + index,
    period: entry.period,
    amount: entry.amount,
  }));

  return { kind: 'READY', allocations };
}

export function syncAllocationsForDraft(
  seed: UpdateSeed,
  form: UpdateForm,
  locale: string,
): UpdateForm['allocations'] {
  const targetPeriod = seed.today.slice(0, 7);
  if (form.mode === 'FRESH_START') {
    const suggestion = computeFreshStartSuggestion(seed, form, locale);
    if (suggestion.kind === 'READY') {
      return suggestion.allocations;
    }
    return clearCurrentAllocation(form.allocations, targetPeriod);
  }
  return syncAllocationsWithBalance(form.allocations, targetPeriod, form.balance, locale);
}

function matchesAutoStructure(
  seed: UpdateSeed,
  allocations: UpdateForm['allocations'],
  locale: string,
): boolean {
  const target = seed.today.slice(0, 7);
  const expectedPast = seed.allocations
    .filter((a) => a.period < target && a.amountCents === '0')
    .map((a) => a.period)
    .sort();
  const actualPast: string[] = [];
  let currentCount = 0;

  for (const row of allocations) {
    if (row.period === target) {
      currentCount += 1;
      continue;
    }
    if (row.period < target && parseBalanceEuroOrNull(row.amount, locale) === '0.00') {
      actualPast.push(row.period);
      continue;
    }
    return false;
  }

  actualPast.sort();
  return currentCount === 1
    && actualPast.length === expectedPast.length
    && actualPast.every((period, index) => period === expectedPast[index]);
}

function samePeriodAmounts(
  left: readonly { period: string; amountCents: string }[],
  right: readonly { period: string; amountCents: string }[],
): boolean {
  const sortRows = (rows: readonly { period: string; amountCents: string }[]) => (
    [...rows].sort((a, b) => a.period.localeCompare(b.period))
  );
  const a = sortRows(left);
  const b = sortRows(right);
  return a.length === b.length
    && a.every((row, index) => (
      row.period === b[index].period
      && row.amountCents === b[index].amountCents
    ));
}

export function reconcileFormAfterReload(
  oldSeed: UpdateSeed,
  newSeed: UpdateSeed,
  form: UpdateForm,
  locale: string,
): { form: UpdateForm; autoPausedByReload: boolean } {
  const sameMonth = newSeed.today.slice(0, 7) === oldSeed.today.slice(0, 7);
  const sameUnresolved = hasUnresolvedPast(oldSeed) === hasUnresolvedPast(newSeed);
  let compatibleForAuto = false;

  if (!form.manualVectorEdited && !form.autoBlockedByReload && sameMonth && sameUnresolved) {
    if (form.mode === '' && isAutoEligibleSeed(oldSeed) && isAutoEligibleSeed(newSeed)) {
      compatibleForAuto = matchesAutoStructure(newSeed, form.allocations, locale);
    } else {
      compatibleForAuto = samePeriodAmounts(oldSeed.allocations, newSeed.allocations);
    }
  }

  const autoPausedByReload = !form.manualVectorEdited && !form.autoBlockedByReload && !compatibleForAuto;

  const nextForm: UpdateForm = {
    ...form,
    autoBlockedByReload: form.autoBlockedByReload || autoPausedByReload,
    vectorConfirmed: false,
    bankAffirmed: false,
    unchangedAcknowledged: false,
    fundingConfirmed: false,
    nonCarryConfirmed: false,
    futureConfirmed: false,
    unchangedFunding: false,
  };

  return {
    form: nextForm,
    autoPausedByReload,
  };
}

export function initialForm(seed: UpdateSeed): UpdateForm {
  return {
    balance: seed.bank ? euro(seed.bank.balanceCents) : '',
    observedDate: seed.today,
    reuse: false,
    mode: '',
    source: '',
    allocations: seed.allocations.length
      ? seed.allocations.map((a, i) => ({ key: 'a' + i, period: a.period, amount: euro(a.amountCents) }))
      : [{ key: 'a0', period: seed.today.slice(0, 7), amount: '' }],
    edits: [],
    vectorConfirmed: false,
    bankAffirmed: false,
    unchangedAcknowledged: false,
    fundingConfirmed: false,
    nonCarryConfirmed: false,
    unchangedFunding: false,
    futureConfirmed: false,
    reason: '',
    manualVectorEdited: false,
    autoBlockedByReload: false,
  };
}
export function makeBudgetCommand(seed:UpdateSeed,form:UpdateForm,locale:string,requestId:string){
  if (!parseBerlinDate(form.observedDate).ok || form.observedDate > seed.today) {
    throw new FormInputError('observedDate');
  }
  const balanceCents = form.reuse
    ? seed.bank?.balanceCents
    : inputCents(form.balance, locale, 'balance');
  if (!balanceCents) {
    throw new FormInputError('balance');
  }
  const allocations=form.allocations.map((a,i)=>{if(!parsePeriod(a.period).ok)throw new FormInputError('period-'+i);return {period:a.period,amountCents:inputCents(a.amount,locale,'allocation-'+i)};});
  const target = seed.today.slice(0, 7);
  const hasPast = hasUnresolvedPast(seed);
  if(hasPast&&form.observedDate.slice(0,7)===target&&!form.mode&&!form.reuse)throw Error('TRANSITION_CONFIRMATION_REQUIRED');
  const dayPlacement=form.observedDate===seed.today&&seed.placement?{expectedOrderingRevisionId:seed.placement.id,afterPositionId:seed.placement.afterPositionId,beforePositionId:null}:null;
  const cp={observedDate:form.observedDate,observedAt:null,balanceCents,allocations,correction:null,placement:dayPlacement};
  const os=[],ss=[];
  for(const e of form.edits){
    const amount=()=>inputCents(e.amount,locale,'edit-'+e.key+'-amount');
    if(e.kind==='OBLIGATION'){
      const old=seed.obligations.find(o=>o.obligationId===e.identityId),create=e.action==='CREATE',paid=['PAID','PARTIAL_SETTLEMENT'].includes(e.action);
      const data=e.action==='CANCELLED'?{}:paid?{amountCents:amount()}:{title:e.title,dueDate:e.dueDate||null,originalCents:amount(),isPossible:e.isPossible,reserveFull:e.reserveFull,
        ...(create?{originatingPeriod:e.period,fundingPeriod:e.period}:{})};
      if(!create&&!old)throw Error('STALE_OBLIGATION');
      if (paid && e.source === 'OUTSIDE_TRACKED_CARD' && !form.reason.trim()) {
        throw new FormInputError('reason', 'PAYMENT_CONFIRMATION_REQUIRED');
      }
      os.push({action:e.action,identityId:create?null:e.identityId,expectedRevisionId:create?null:old!.id,data,bankDate:paid?e.bankDate||null:null,
        payment:paid?{source:e.source,bankStateAffirmed:form.bankAffirmed,unchangedBalanceAcknowledged:form.unchangedAcknowledged}:null});
    }else{
      const old=seed.savings.find(s=>s.savingsId===e.identityId),create=e.action==='CREATE';if(!create&&!old)throw Error('STALE_SAVING');
      ss.push({action:e.action,identityId:create?null:e.identityId,expectedRevisionId:create?null:old!.id,data:e.action==='AMEND'?{title:e.title}:{amountCents:amount(),...(create?{title:e.title,originatingPeriod:e.period,fundingPeriod:e.period}:{})}});
    }
  }
  let allocationChange:unknown=null;
  if(form.mode||form.reuse){
    const mode=form.mode||'REDISTRIBUTE',sources=mode==='CARRY'?[form.source]:[];
    const changed=(p:string)=>(seed.allocations.find(a=>a.period===p)?.amountCents??'0')!==(allocations.find(a=>a.period===p)?.amountCents??'0');
    const movingTargets = selectMovingTransitionTargets(seed, mode, form.source, changed);
    const fundingRefs = [
      ...movingTargets.obligations.map((e) => ({ kind: 'OBLIGATION', identityId: e.obligationId, revisionId: e.id })),
      ...movingTargets.savings.map((e) => ({ kind: 'SAVING', identityId: e.savingsId, revisionId: e.id })),
    ];
    const future=[...new Set([...seed.allocations.map(a=>a.period),...allocations.map(a=>a.period)])].filter(p=>p>target&&changed(p));
    if (mode === 'FRESH_START' && future.length > 0 && !form.futureConfirmed) {
      throw new FormInputError('futureConfirmed', 'FUTURE_ALLOCATION_REVIEW_REQUIRED');
    }
    allocationChange={schemaVersion:1,intent:mode==='REDISTRIBUTE'?'ALLOCATION_ONLY':'TRANSITION',mode,observationMode:form.reuse?'REUSE_CONFIRMED':'ACTUAL_CHECK',target,sources,
      balanceCents,allocations,futureEdits:mode==='FRESH_START'&&form.futureConfirmed?future.map(p=>({period:p,beforeAmountCents:seed.allocations.find(a=>a.period===p)?.amountCents??'0',afterAmountCents:allocations.find(a=>a.period===p)?.amountCents??'0',explicitConsent:true})):[],fundingRefs,
      expectedCheckpointRevisionId:seed.baseCheckpointId,expectedAllocationRevisionId:seed.baseVectorId,effectiveDate:form.observedDate,
      checkpoint:form.reuse?null:cp,placement:form.reuse?dayPlacement:null,
      consent:{completeVectorConfirmed:form.vectorConfirmed,fundingUnchangedAcknowledged:form.unchangedFunding,transitionConfirmed:!!form.mode,fundingConfirmed:form.fundingConfirmed,nonCarryConfirmed:form.nonCarryConfirmed}};
  }
  return {requestId,expectedRevision:seed.revision,effectiveDate:form.observedDate,reason:form.reason.trim()||'Confirmed actual budget update',payload:{schemaVersion:1,knowledgeCut:seed.knowledgeCut,
    baseCheckpointId:seed.baseCheckpointId,baseVectorId:seed.baseVectorId,effectiveDate:form.observedDate,checkpoint:allocationChange?null:cp,
    allocationChange,completeVectorConfirmed:form.vectorConfirmed,obligations:os,savings:ss}};
}
