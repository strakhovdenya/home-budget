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
  fundingConfirmed:boolean;nonCarryConfirmed:boolean;unchangedFunding:boolean;futureConfirmed:boolean;orderAcknowledged:boolean;reason:string;
  manualVectorEdited:boolean;autoBlockedByReload:boolean};
export type BudgetActions={load:()=>Promise<BudgetResult<CanonicalValue>>;preview:(input:unknown)=>Promise<BudgetResult<CanonicalValue>>;
  confirm:(input:unknown)=>Promise<BudgetResult<CommitReceipt>>;status:(id:unknown)=>Promise<BudgetResult<CommitReceipt|null>>;
  history:(id?:unknown)=>Promise<BudgetResult<CanonicalValue>>};
export type FreshStartSuggestion =
  | Readonly<{ kind: 'UNAVAILABLE_BALANCE' }>
  | Readonly<{ kind: 'INSUFFICIENT_FOR_FUTURE'; futureSumCents: string }>
  | Readonly<{ kind: 'READY'; allocations: UpdateForm['allocations'] }>;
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
    orderAcknowledged: false,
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
    orderAcknowledged: false,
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
  if(form.observedDate===seed.today&&seed.placement&&!form.orderAcknowledged)throw new FormInputError('orderAcknowledged','ORDER_ACKNOWLEDGEMENT_REQUIRED');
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
      if(paid&&e.source==='OUTSIDE_TRACKED_CARD'&&!form.reason.trim())throw Error('PAYMENT_CONFIRMATION_REQUIRED');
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
    const relevant=(p:string)=>mode==='CARRY'?sources.includes(p):mode==='FRESH_START'?p<target:mode==='REDISTRIBUTE'?p<target&&changed(p):false;
    const fundingRefs=[...seed.obligations.filter(e=>e.status==='UNPAID'&&relevant(e.fundingPeriod)).map(e=>({kind:'OBLIGATION',identityId:e.obligationId,revisionId:e.id})),
      ...seed.savings.filter(e=>e.status==='ACTIVE'&&relevant(e.fundingPeriod)).map(e=>({kind:'SAVING',identityId:e.savingsId,revisionId:e.id}))];
    const future=[...new Set([...seed.allocations.map(a=>a.period),...allocations.map(a=>a.period)])].filter(p=>p>target&&changed(p));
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
