'use client';

import { useEffect, useRef, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { Alert, Button, Paper, Stack, Typography } from '@mui/material';
import type { BudgetResult } from '@/domain/budget-update/ports';
import type { CanonicalValue, CommitReceipt } from '@/domain/updates/contracts';
import type { TemplateActions, TemplateSeed } from '@/domain/recurring/ports';
import {
  parseTemplateInput,
  type Template,
  type TemplateInput,
} from '@/domain/recurring/templates';
import { euro, inputCents } from '@/features/budget-updates/presentation';
import {
  notifyBudgetCommitted,
  onBudgetCommitted,
} from '@/features/budget-updates/refresh';
import { formatMoney } from '@/features/dashboard/format-money';
import { formatMonth, periodHref } from '@/features/dashboard/presentation';
import type { ObligationsTab } from '@/features/obligations/presentation';
import { PendingMonthBar } from './pending-month-bar';
import {
  PendingObligationsPanel,
  TemplatesCatalogPanel,
  type ActiveObligationHint,
  type ActiveObligationsContext,
} from './template-views';

export type { ActiveObligationHint, ActiveObligationsContext };

export type TemplatePanelMode = 'all' | 'to-add' | 'templates' | 'hidden';

type Command = {
  requestId: string;
  expectedRevision: string;
  effectiveDate: string;
  reason: string;
  payload: TemplateInput;
};

type FocusRestoreTarget = 'none' | 'to-add' | 'templates-form' | 'templates-panel';

const DIGITS_ONLY = /^\d+$/;

function parseRevisionBigInt(value: string): bigint | null {
  if (!DIGITS_ONLY.test(value)) {
    return null;
  }
  return BigInt(value);
}

export function isAcceptableSnapshot(
  next: TemplateSeed,
  expectedPeriod: string,
  confirmedRevisionFloor: bigint | null,
): boolean {
  if (next.originPeriod !== expectedPeriod) {
    return false;
  }
  const revision = parseRevisionBigInt(next.revision);
  if (revision === null) {
    return false;
  }
  if (confirmedRevisionFloor !== null && revision < confirmedRevisionFloor) {
    return false;
  }
  return true;
}

function initialErrorKey(code: string): 'authError' | 'scopeError' | 'storageError' {
  if (code === 'UNAUTHORIZED') {
    return 'authError';
  }
  if (code === 'FORBIDDEN' || code === 'ACCOUNT_SELECTION_REQUIRED') {
    return 'scopeError';
  }
  return 'storageError';
}

function failureMessageKey(
  code: string,
):
  | 'authError'
  | 'scopeError'
  | 'storageError'
  | 'acceptedConflict'
  | 'declinedConflict'
  | 'stale'
  | 'error' {
  if (code === 'UNAUTHORIZED') {
    return 'authError';
  }
  if (code === 'FORBIDDEN' || code === 'ACCOUNT_SELECTION_REQUIRED') {
    return 'scopeError';
  }
  if (code === 'STORAGE_ERROR') {
    return 'storageError';
  }
  if (code === 'TEMPLATE_ALREADY_ACCEPTED') {
    return 'acceptedConflict';
  }
  if (code === 'TEMPLATE_ALREADY_DECLINED') {
    return 'declinedConflict';
  }
  if (
    code === 'STALE_REVISION' ||
    code === 'STALE_TEMPLATE' ||
    code === 'ORDERING_CONFLICT'
  ) {
    return 'stale';
  }
  return 'error';
}

export function TemplateScreen({
  initial,
  today,
  actions,
  activeObligations,
  scopeKey,
  activePanel = 'all',
  targetPeriod,
  isPeriodNavigating = false,
  onNavigatePeriod,
  onSelectTab,
  onLockChange,
  toAddPanelId,
  toAddTabId,
  templatesPanelId,
  templatesTabId,
}: {
  initial: BudgetResult<CanonicalValue>;
  today: string;
  actions: TemplateActions;
  activeObligations?: ActiveObligationsContext;
  scopeKey?: string;
  activePanel?: TemplatePanelMode;
  targetPeriod?: string;
  isPeriodNavigating?: boolean;
  onNavigatePeriod?: (nextPeriod: string | null) => void;
  onSelectTab?: (tab: ObligationsTab) => void;
  onLockChange?: (locked: boolean) => void;
  toAddPanelId?: string;
  toAddTabId?: string;
  templatesPanelId?: string;
  templatesTabId?: string;
}) {
  const t = useTranslations('recurring');
  const m = useTranslations('management');
  const locale = useLocale();
  const router = useRouter();
  const [localNavigating, startLocalTransition] = useTransition();

  const initialSeed = initial.ok ? (initial.value as unknown as TemplateSeed) : null;
  const currentTargetPeriod =
    targetPeriod ?? initialSeed?.originPeriod ?? today.slice(0, 7);

  const [seed, setSeed] = useState<TemplateSeed | null>(initialSeed);
  const [amounts, setAmounts] = useState<Record<string, string>>({});
  const [editingAmountIds, setEditingAmountIds] = useState<string[]>([]);
  const [hidden, setHidden] = useState<string[]>([]);
  const [decisionsExpandedOverride, setDecisionsExpandedOverride] = useState<boolean | null>(
    null,
  );
  const [title, setTitle] = useState('');
  const [amount, setAmount] = useState('');
  const [enabled, setEnabled] = useState(true);
  const [editing, setEditing] = useState<Template | null>(null);
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [review, setReview] = useState<Command | null>(null);
  const [error, setError] = useState(
    initial.ok ? '' : t(initialErrorKey(initial.code)),
  );
  const [loadFailed, setLoadFailed] = useState(!initial.ok);
  const [busy, setBusy] = useState(false);
  const [unknown, setUnknown] = useState(false);
  const [saved, setSaved] = useState('');
  const [confirmedRevision, setConfirmedRevision] = useState<bigint | null>(null);
  const [observedListVersion, setObservedListVersion] = useState<
    Readonly<{ scopeKey: string; revision: string }> | null
  >(null);

  const pending = useRef(false);
  const frozen = useRef<Command | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const titleInput = useRef<HTMLInputElement>(null);
  const toAddPanelRef = useRef<HTMLDivElement>(null);
  const templatesPanelRef = useRef<HTMLDivElement>(null);
  const restoreFocusTarget = useRef<FocusRestoreTarget>('none');
  const targetPeriodRef = useRef(currentTargetPeriod);
  const confirmedRevisionRef = useRef<bigint | null>(null);
  const lastInitialRef = useRef(initial);
  const latestInitialRef = useRef(initial);
  const reloadRef = useRef<() => Promise<void>>(async () => {});

  targetPeriodRef.current = currentTargetPeriod;
  latestInitialRef.current = initial;

  const isNavigating = isPeriodNavigating || localNavigating;
  const isPeriodMatchedSeed =
    seed !== null && seed.originPeriod === currentTargetPeriod;
  const hideStalePeriodOffers = loadFailed && !isPeriodMatchedSeed;
  const displayPeriod = hideStalePeriodOffers
    ? currentTargetPeriod
    : (seed?.originPeriod ?? currentTargetPeriod);
  const disabled = busy || unknown;
  const isSeedFresh =
    !loadFailed &&
    seed !== null &&
    isAcceptableSnapshot(seed, currentTargetPeriod, confirmedRevision);
  const actionDisabled = disabled || isNavigating || !isSeedFresh;
  const isTemplateLocked = busy || Boolean(review) || unknown;

  useEffect(() => {
    onLockChange?.(isTemplateLocked);
  }, [isTemplateLocked, onLockChange]);

  useEffect(() => {
    if (review) {
      heading.current?.focus();
      return;
    }
    const target = restoreFocusTarget.current;
    if (target === 'none') {
      return;
    }
    restoreFocusTarget.current = 'none';
    if (target === 'templates-form') {
      titleInput.current?.focus();
      return;
    }
    if (target === 'templates-panel') {
      templatesPanelRef.current?.focus();
      return;
    }
    toAddPanelRef.current?.focus();
  }, [review]);

  function applyAcceptableSeed(
    next: TemplateSeed,
    clearHiddenAlways: boolean,
  ) {
    const periodChanged =
      seed === null || next.originPeriod !== seed.originPeriod;
    setSeed(next);
    setLoadFailed(false);
    setError('');
    if (clearHiddenAlways || periodChanged) {
      setHidden([]);
    }
    if (periodChanged) {
      setAmounts({});
      setEditingAmountIds([]);
      setDecisionsExpandedOverride(null);
    }
  }

  useEffect(() => {
    if (initial === lastInitialRef.current || busy || unknown || review) {
      return;
    }
    lastInitialRef.current = initial;
    if (!initial.ok) {
      setError(t(initialErrorKey(initial.code)));
      setLoadFailed(true);
      return;
    }
    const next = initial.value as unknown as TemplateSeed;
    if (!isAcceptableSnapshot(next, currentTargetPeriod, confirmedRevision)) {
      return;
    }
    if (!seed || next.originPeriod !== seed.originPeriod || loadFailed) {
      applyAcceptableSeed(next, false);
      return;
    }
    const nextRev = parseRevisionBigInt(next.revision);
    const currentRev = parseRevisionBigInt(seed.revision);
    if (nextRev !== null && currentRev !== null && nextRev > currentRev) {
      applyAcceptableSeed(next, false);
    }
  }, [
    initial,
    busy,
    unknown,
    review,
    currentTargetPeriod,
    confirmedRevision,
    seed,
    loadFailed,
    t,
  ]);

  useEffect(() => {
    return onBudgetCommitted(() => {
      if (!pending.current && !unknown && !review) {
        void reloadRef.current();
      }
    });
  }, [unknown, review]);

  useEffect(() => {
    const handleListRevision = (event: Event) => {
      const detail = (
        event as CustomEvent<{ scopeKey?: unknown; revision?: unknown }>
      ).detail;
      if (
        detail &&
        typeof detail.scopeKey === 'string' &&
        typeof detail.revision === 'string'
      ) {
        setObservedListVersion({
          scopeKey: detail.scopeKey,
          revision: detail.revision,
        });
      }
    };
    window.addEventListener('home-budget:management-revision', handleListRevision);
    return () => {
      window.removeEventListener(
        'home-budget:management-revision',
        handleListRevision,
      );
    };
  }, []);

  const month = (period: string) => formatMonth(period, locale);

  function failure(code: string) {
    setError(t(failureMessageKey(code)));
  }

  function recordConfirmedRevision(receipt: CommitReceipt): bigint | null {
    const parsed = parseRevisionBigInt(receipt.aggregateRevision);
    if (parsed === null) {
      return confirmedRevisionRef.current;
    }
    let nextFloor = parsed;
    if (
      confirmedRevisionRef.current !== null &&
      confirmedRevisionRef.current > parsed
    ) {
      nextFloor = confirmedRevisionRef.current;
    }
    confirmedRevisionRef.current = nextFloor;
    setConfirmedRevision(nextFloor);
    return nextFloor;
  }

  function formatSavedMessage(input: TemplateInput, config: Template | undefined): string {
    if (input.action === 'ACCEPT') {
      return t('savedAccept', {
        name: config?.title ?? '',
        month: month(input.originPeriod),
      });
    }
    if (input.action === 'DECLINE') {
      return t('savedDecline', {
        name: config?.title ?? '',
        month: month(input.originPeriod),
      });
    }
    if (input.expectedVersion === null) {
      return t('savedCreate', { name: input.title });
    }
    if (config?.enabled === true && !input.enabled) {
      return t('savedDisable', { name: input.title });
    }
    if (config?.enabled === false && input.enabled) {
      return t('savedEnable', { name: input.title });
    }
    return t('savedConfig', { name: input.title });
  }

  async function reload() {
    if (pending.current || unknown || isNavigating) {
      return;
    }
    const requested = targetPeriodRef.current;
    const initialAtStart = latestInitialRef.current;
    pending.current = true;
    setBusy(true);
    setError('');
    try {
      const response = await actions.load(requested);
      if (targetPeriodRef.current !== requested) {
        return;
      }
      if (response.ok) {
        const next = response.value as unknown as TemplateSeed;
        if (!isAcceptableSnapshot(next, requested, confirmedRevisionRef.current)) {
          failure('STALE_TEMPLATE');
          return;
        }
        if (
          latestInitialRef.current === initialAtStart ||
          !latestInitialRef.current.ok
        ) {
          lastInitialRef.current = latestInitialRef.current;
        }
        applyAcceptableSeed(next, true);
      } else {
        failure(response.code);
      }
    } catch {
      if (targetPeriodRef.current === requested) {
        setError(t('storageError'));
      }
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  reloadRef.current = reload;

  function navigatePeriod(nextPeriod: string | null) {
    if (disabled || Boolean(review) || isNavigating) {
      return;
    }
    if (onNavigatePeriod) {
      onNavigatePeriod(nextPeriod);
      return;
    }
    startLocalTransition(() => {
      router.push(periodHref('/obligations', nextPeriod));
    });
  }

  function prepare(payload: TemplateInput) {
    if (!seed || actionDisabled) {
      return;
    }
    try {
      parseTemplateInput(payload);
      const command: Command = {
        requestId: crypto.randomUUID(),
        expectedRevision: seed.revision,
        effectiveDate: seed.today,
        reason: t('reason'),
        payload,
      };
      frozen.current = command;
      setReview(command);
      setSaved('');
      setError('');
    } catch {
      setError(t('error'));
    }
  }

  function decide(source: Template, action: 'ACCEPT' | 'DECLINE') {
    if (!seed || actionDisabled) {
      return;
    }
    const common = {
      schemaVersion: 1 as const,
      templateId: source.id,
      templateVersion: source.version,
      originPeriod: seed.originPeriod,
    };
    try {
      if (action === 'ACCEPT') {
        prepare({
          ...common,
          action,
          fundingPeriod: seed.originPeriod,
          amountCents: inputCents(
            amounts[source.id] ?? euro(source.amountCents),
            locale,
          ),
          placement: seed.placement,
        });
      } else {
        prepare({ ...common, action });
      }
    } catch {
      setError(t('error'));
    }
  }

  async function committed(receipt: CommitReceipt) {
    const input = frozen.current?.payload;
    const config = input
      ? seed?.configs.find((item) => item.id === input.templateId)
      : undefined;

    recordConfirmedRevision(receipt);
    if (input) {
      setSaved(formatSavedMessage(input, config));
      restoreFocusTarget.current =
        input.action === 'CONFIG' ? 'templates-panel' : 'to-add';
    }
    setUnknown(false);
    setReview(null);
    frozen.current = null;
    setEditing(null);
    setTitle('');
    setAmount('');
    setEnabled(true);
    setIsFormOpen(false);
    setAmounts({});
    setEditingAmountIds([]);

    notifyBudgetCommitted();
    router.refresh();

    const liveTarget = targetPeriodRef.current;
    const initialAtStart = latestInitialRef.current;
    try {
      const response = await actions.load(liveTarget);
      if (targetPeriodRef.current !== liveTarget) {
        return;
      }
      if (response.ok) {
        const nextSeed = response.value as unknown as TemplateSeed;
        if (
          isAcceptableSnapshot(nextSeed, liveTarget, confirmedRevisionRef.current)
        ) {
          if (
            latestInitialRef.current === initialAtStart ||
            !latestInitialRef.current.ok
          ) {
            lastInitialRef.current = latestInitialRef.current;
          }
          applyAcceptableSeed(nextSeed, false);
        } else {
          failure('STALE_TEMPLATE');
        }
      } else {
        failure(response.code);
      }
    } catch {
      if (targetPeriodRef.current === liveTarget) {
        setError(t('storageError'));
      }
    }
  }

  async function confirm() {
    if (!frozen.current || pending.current) {
      return;
    }
    pending.current = true;
    setBusy(true);
    setError('');
    try {
      const response = await actions.commit(frozen.current);
      if (response.ok) {
        await committed(response.value);
      } else if (response.code === 'COMMIT_OUTCOME_UNKNOWN') {
        setUnknown(true);
      } else {
        failure(response.code);
      }
    } catch {
      setUnknown(true);
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  async function status() {
    if (!frozen.current || pending.current) {
      return;
    }
    pending.current = true;
    setBusy(true);
    try {
      const response = await actions.status(frozen.current.requestId);
      if (response.ok && response.value) {
        await committed(response.value);
      } else if (!response.ok) {
        failure(response.code);
      }
    } catch {
      setError(t('storageError'));
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  function handleCancelReview() {
    if (review?.payload.action === 'CONFIG') {
      restoreFocusTarget.current = isFormOpen ? 'templates-form' : 'templates-panel';
    } else {
      restoreFocusTarget.current = 'to-add';
    }
    setReview(null);
    frozen.current = null;
    setError('');
  }

  function handleToggleEditAmount(templateId: string) {
    setEditingAmountIds((current) => {
      if (current.includes(templateId)) {
        return current.filter((item) => item !== templateId);
      }
      return [...current, templateId];
    });
  }

  function handleAmountChange(templateId: string, value: string) {
    setAmounts((current) => ({ ...current, [templateId]: value }));
  }

  function handleHideOffer(templateId: string) {
    setHidden((current) => {
      if (current.includes(templateId)) {
        return current;
      }
      return [...current, templateId];
    });
  }

  function handleStartCreate() {
    setEditing(null);
    setTitle('');
    setAmount('');
    setEnabled(true);
    setIsFormOpen(true);
    setError('');
  }

  function handleStartEdit(template: Template) {
    setEditing(template);
    setTitle(template.title);
    setAmount(euro(template.amountCents));
    setEnabled(template.enabled);
    setIsFormOpen(true);
    setError('');
  }

  function handleCancelForm() {
    setEditing(null);
    setTitle('');
    setAmount('');
    setEnabled(true);
    setIsFormOpen(false);
    if (isSeedFresh) {
      setError('');
    }
  }

  function handleSubmitForm(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!seed || actionDisabled) {
      return;
    }
    try {
      prepare({
        schemaVersion: 1,
        action: 'CONFIG',
        templateId: editing?.id ?? crypto.randomUUID(),
        expectedVersion: editing?.version ?? null,
        title: title.trim(),
        amountCents: inputCents(amount, locale),
        enabled,
      });
    } catch {
      setError(t('error'));
    }
  }

  function handleToggleEnabled(template: Template) {
    prepare({
      schemaVersion: 1,
      action: 'CONFIG',
      templateId: template.id,
      expectedVersion: template.version,
      title: template.title,
      amountCents: template.amountCents,
      enabled: !template.enabled,
    });
  }

  const payload = review?.payload;
  const source = payload
    ? seed?.configs.find((item) => item.id === payload.templateId)
    : null;

  const hasTrustedScope = Boolean(
    scopeKey &&
      activeObligations?.scopeKey &&
      activeObligations.scopeKey === scopeKey,
  );
  const isFreshRelativeToList =
    !observedListVersion ||
    (scopeKey !== undefined &&
      observedListVersion.scopeKey === scopeKey &&
      observedListVersion.revision === activeObligations?.revision);
  const canShowActiveDebtHints = Boolean(
    isSeedFresh &&
      hasTrustedScope &&
      activeObligations &&
      seed &&
      activeObligations.revision === seed.revision &&
      isFreshRelativeToList,
  );

  const pendingSeed = hideStalePeriodOffers ? null : seed;
  const visibleOffersCount = pendingSeed
    ? pendingSeed.offers.filter((offer) => !hidden.includes(offer.id)).length
    : 0;
  const decisionsOpen = decisionsExpandedOverride ?? visibleOffersCount === 0;
  const showRecoveryRetry = Boolean(error && !unknown && !review && !isSeedFresh);

  const isWorkspaceMode = activePanel !== 'all';
  const showToAdd = activePanel === 'all' || activePanel === 'to-add';
  const showTemplates = activePanel === 'all' || activePanel === 'templates';

  let panelId: string | undefined;
  let labelledBy: string | undefined;
  if (isWorkspaceMode) {
    if (activePanel === 'templates') {
      panelId = templatesPanelId;
      labelledBy = templatesTabId;
    } else if (activePanel === 'to-add') {
      panelId = toAddPanelId;
      labelledBy = toAddTabId;
    }
  } else {
    panelId = 'monthly-offers';
  }

  return (
    <Stack
      component="section"
      id={panelId}
      role={isWorkspaceMode ? 'tabpanel' : undefined}
      aria-labelledby={labelledBy}
      hidden={activePanel === 'hidden'}
      spacing={2}
      sx={{ minWidth: 0 }}
    >
      {!isWorkspaceMode ? (
        <>
          <Typography component="h2" variant="h2">
            {t('title')}
          </Typography>
          <Typography>{t('intro')}</Typography>
        </>
      ) : null}

      {error ? (
        <Stack spacing={1} sx={{ alignItems: 'flex-start' }}>
          <Alert severity="error" role="alert" sx={{ width: '100%' }}>
            {error}
          </Alert>
          {showRecoveryRetry ? (
            <Button
              variant="outlined"
              disabled={disabled || isNavigating}
              onClick={() => {
                void reload();
              }}
              sx={{ minHeight: 44, whiteSpace: 'normal' }}
            >
              {m('retry')}
            </Button>
          ) : null}
        </Stack>
      ) : null}
      {saved ? (
        <Alert severity="success" role="status">
          {saved}
        </Alert>
      ) : null}
      {busy ? <Typography role="status">{t('pending')}</Typography> : null}
      {unknown ? (
        <Alert severity="warning" role="status">
          {t('unknown')}
          <Stack direction="row" spacing={1} sx={{ flexWrap: 'wrap', mt: 1 }}>
            <Button disabled={busy} onClick={status} sx={{ minHeight: 44 }}>
              {t('status')}
            </Button>
            <Button disabled={busy} onClick={confirm} sx={{ minHeight: 44 }}>
              {t('retry')}
            </Button>
          </Stack>
        </Alert>
      ) : null}

      {showToAdd ? (
        <PendingMonthBar
          key={displayPeriod}
          period={displayPeriod}
          today={today}
          disabled={disabled || Boolean(review)}
          isNavigating={isNavigating}
          onNavigatePeriod={navigatePeriod}
          onReload={() => {
            void reload();
          }}
        />
      ) : null}

      {review ? (
        <Paper variant="outlined" sx={{ p: 2, minWidth: 0 }}>
          <Stack spacing={1.5}>
            <Typography
              component="h3"
              variant="h5"
              tabIndex={-1}
              ref={heading}
              sx={{ outline: 'none' }}
            >
              {t('review')}
            </Typography>
            <Typography sx={{ fontWeight: 600, overflowWrap: 'anywhere' }}>
              {payload?.action === 'CONFIG' ? payload.title : source?.title}
            </Typography>
            {payload?.action === 'DECLINE' ? (
              <Typography>
                {t('declineReview', { month: month(payload.originPeriod) })}
              </Typography>
            ) : null}
            {payload && payload.action !== 'DECLINE' ? (
              <Typography sx={{ fontVariantNumeric: 'tabular-nums' }}>
                {t('amount')}: {formatMoney(payload.amountCents, locale)}
              </Typography>
            ) : null}
            {payload?.action === 'ACCEPT' ? (
              <>
                <Typography>
                  {t('periodContext', { month: month(payload.originPeriod) })}
                </Typography>
                <Typography variant="body2" color="text.secondary">
                  {t('acceptReview')}
                </Typography>
              </>
            ) : null}
            {payload?.action === 'CONFIG' ? (
              <Typography variant="body2" color="text.secondary">
                {t(payload.enabled ? 'enabled' : 'disabled')} — {t('configOnly')}
              </Typography>
            ) : null}
            <Stack direction="row" sx={{ flexWrap: 'wrap', gap: 1 }}>
              <Button
                variant="contained"
                disabled={disabled}
                onClick={confirm}
                sx={{ minHeight: 44, whiteSpace: 'normal' }}
              >
                {t('confirm')}
              </Button>
              <Button
                variant="text"
                disabled={disabled}
                onClick={handleCancelReview}
                sx={{ minHeight: 44, whiteSpace: 'normal' }}
              >
                {t('cancel')}
              </Button>
            </Stack>
          </Stack>
        </Paper>
      ) : (
        <>
          {showToAdd ? (
            <PendingObligationsPanel
              seed={pendingSeed}
              origin={displayPeriod}
              disabled={disabled}
              actionDisabled={actionDisabled}
              isNavigating={isNavigating}
              amounts={amounts}
              editingAmountIds={editingAmountIds}
              hidden={hidden}
              decisionsOpen={decisionsOpen}
              canShowActiveDebtHints={canShowActiveDebtHints}
              activeObligations={activeObligations}
              panelRef={toAddPanelRef}
              onToggleEditAmount={handleToggleEditAmount}
              onAmountChange={handleAmountChange}
              onDecide={decide}
              onHideOffer={handleHideOffer}
              onShowHidden={() => {
                setHidden([]);
              }}
              onToggleDecisions={() => {
                setDecisionsExpandedOverride(!decisionsOpen);
              }}
              onOpenTemplates={
                onSelectTab
                  ? () => {
                      onSelectTab('templates');
                    }
                  : undefined
              }
            />
          ) : null}

          {showTemplates ? (
            <TemplatesCatalogPanel
              seed={seed}
              disabled={disabled}
              actionDisabled={actionDisabled}
              isFormOpen={isFormOpen}
              editing={editing}
              title={title}
              amount={amount}
              enabled={enabled}
              titleInputRef={titleInput}
              panelRef={templatesPanelRef}
              onTitleChange={setTitle}
              onAmountChange={setAmount}
              onEnabledChange={setEnabled}
              onStartCreate={handleStartCreate}
              onStartEdit={handleStartEdit}
              onCancelForm={handleCancelForm}
              onSubmitForm={handleSubmitForm}
              onToggleEnabled={handleToggleEnabled}
            />
          ) : null}
        </>
      )}
    </Stack>
  );
}
