'use client';

import { Fragment, useEffect, useId, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import {
  Alert,
  Box,
  Button,
  ButtonBase,
  Collapse,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  IconButton,
  InputAdornment,
  MenuItem,
  Paper,
  Stack,
  SvgIcon,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TextField,
  Typography,
  useMediaQuery,
  useTheme,
} from '@mui/material';
import type {
  HistoryQuery,
  ManagementHistory,
  ManagementKind,
  ManagementList,
  ReleaseProposal,
} from '@/domain/management/contracts';
import type { ProjectionResult } from '@/domain/forecast/contracts';
import type { CanonicalValue } from '@/domain/updates/contracts';
import {
  requestEntry,
  useBudgetWorkspace,
  type EntryIntent,
} from '@/features/budget-updates/budget-draft-provider';
import { onBudgetCommitted } from '@/features/budget-updates/refresh';
import { formatMoney } from '@/features/dashboard/format-money';
import { formatCalendarDate, formatMonth } from '@/features/dashboard/presentation';
import {
  compareLegacyManagementItems,
  defaultStatusForKind,
  filterManagementItems,
  isObligation,
  itemReservedCents,
  prepareManagementItems,
  summarizeManagementItems,
  type ManagementItem,
  type ManagementObligation,
  type ManagementSort,
  type TotalCents,
} from './presentation';

export type ManagementActions = {
  load: () => Promise<ProjectionResult<ManagementList>>;
  history: (q: HistoryQuery) => Promise<ProjectionResult<ManagementHistory>>;
  propose: (id: string) => Promise<ProjectionResult<ReleaseProposal>>;
};

type HistoryRecordState = Readonly<{
  identityId: string;
  revisionId: string;
  value: ManagementHistory;
}>;

const visuallyHiddenSx = {
  position: 'absolute',
  left: 0,
  top: 0,
  width: '1px',
  height: '1px',
  p: 0,
  m: 0,
  overflow: 'hidden',
  clip: 'rect(0, 0, 0, 0)',
  whiteSpace: 'nowrap',
  border: 0,
} as const;

const numericSx = {
  fontVariantNumeric: 'tabular-nums',
} as const;

const compactCellSx = {
  py: 0.25,
  px: 0.75,
  verticalAlign: 'middle',
} as const;

const compactHeadCellSx = {
  py: 0.5,
  px: 0.75,
  fontWeight: 650,
  whiteSpace: 'nowrap',
} as const;

const DEFAULT_SORT: ManagementSort = 'name_asc';
const PAGE_SIZE = 50;

export function orderedItems(items: readonly ManagementItem[], status: string, period: string) {
  return filterManagementItems(
    items,
    { status, originPeriod: '', fundingPeriod: period, search: '' },
    'en',
  ).sort(compareLegacyManagementItems);
}

function ChevronIcon({ expanded }: { expanded: boolean }) {
  return (
    <SvgIcon
      aria-hidden="true"
      fontSize="small"
      sx={{
        flexShrink: 0,
        transition: 'transform 150ms ease',
        transform: expanded ? 'rotate(180deg)' : 'rotate(0deg)',
      }}
    >
      <path d="M7.41 8.59 12 13.17l4.59-4.58L18 10l-6 6-6-6z" />
    </SvgIcon>
  );
}

function sortModesForKind(kind: ManagementKind): readonly ManagementSort[] {
  if (kind === 'OBLIGATION') {
    return [
      'name_asc',
      'origin_asc',
      'origin_desc',
      'funding_asc',
      'funding_desc',
      'amount_desc',
      'due_asc',
    ];
  }
  return [
    'name_asc',
    'origin_asc',
    'origin_desc',
    'funding_asc',
    'funding_desc',
    'amount_desc',
  ];
}

function isPositiveCents(total: TotalCents): boolean {
  return !total.ok || (total.cents !== '0' && !total.cents.startsWith('-'));
}

export function ManagementScreen({
  initial,
  kind,
  actions,
  showHeading = true,
  isActive = true,
}: {
  initial: ManagementList;
  kind: ManagementKind;
  actions: ManagementActions;
  showHeading?: boolean;
  isActive?: boolean;
}) {
  const t = useTranslations('management');
  const u = useTranslations('budgetUpdate');
  const d = useTranslations('dashboard');
  const locale = useLocale();
  const router = useRouter();
  const theme = useTheme();
  const isDesktop = useMediaQuery(theme.breakpoints.up('lg'));
  const filtersPanelId = useId();
  const baseRowId = useId();

  const defaultStatus = defaultStatusForKind(kind);

  const [loaded, setData] = useState(initial);
  const [status, setStatus] = useState(defaultStatus);
  const [originPeriod, setOriginPeriod] = useState('');
  const [fundingPeriod, setFundingPeriod] = useState('');
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState<ManagementSort>(DEFAULT_SORT);
  const [visible, setVisible] = useState(PAGE_SIZE);
  const [filtersOpen, setFiltersOpen] = useState(false);

  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [revisionsOpen, setRevisionsOpen] = useState(false);
  const [historyState, setHistoryState] = useState<HistoryRecordState | null>(null);
  const [listPending, setListPending] = useState(false);
  const [detailPending, setDetailPending] = useState(false);
  const [error, setError] = useState(false);
  const [detailError, setDetailError] = useState(false);
  const [entry, setEntry] = useState<EntryIntent | null>(null);
  const [blocked, setBlocked] = useState(false);
  const [accessLost, setAccessLost] = useState(false);

  const data =
    initial.scopeKey === loaded.scopeKey && BigInt(initial.knowledgeCut) > BigInt(loaded.knowledgeCut)
      ? initial
      : loaded;

  const pending = listPending || detailPending;
  const version = useRef(0);
  const latestLoadedRef = useRef(data);
  if (
    data.scopeKey === latestLoadedRef.current.scopeKey &&
    BigInt(data.knowledgeCut) > BigInt(latestLoadedRef.current.knowledgeCut)
  ) {
    latestLoadedRef.current = data;
  }
  const store = useBudgetWorkspace(data.scopeKey);

  useEffect(() => {
    if (!isActive) {
      setEntry(null);
    }
  }, [isActive]);

  function closeExpanded() {
    version.current++;
    setExpandedId(null);
    setRevisionsOpen(false);
    setHistoryState(null);
    setDetailError(false);
    setDetailPending(false);
  }

  function applyLoadedList(next: ManagementList): boolean {
    const previous = latestLoadedRef.current;
    if (BigInt(next.knowledgeCut) < BigInt(previous.knowledgeCut)) {
      return false;
    }
    latestLoadedRef.current = next;
    setData(next);
    if (kind === 'OBLIGATION' && typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent('home-budget:management-revision', {
          detail: { scopeKey: next.scopeKey, revision: next.revision },
        }),
      );
    }
    return next.knowledgeCut !== previous.knowledgeCut || next.revision !== previous.revision;
  }

  useEffect(() => {
    let disposed = false;
    let request = 0;
    const unsubscribe = onBudgetCommitted(() => {
      const current = ++request;
      void actions
        .load()
        .then(result => {
          if (disposed || request !== current) {
            return;
          }
          if (result.ok && result.value.scopeKey === initial.scopeKey) {
            if (applyLoadedList(result.value)) {
              closeExpanded();
            }
            return;
          }
          if (result.ok || result.code === 'FORBIDDEN' || result.code === 'UNAUTHORIZED') {
            setAccessLost(true);
          }
          setError(true);
        })
        .catch(() => {
          if (!disposed) {
            setError(true);
          }
        });
    });
    return () => {
      disposed = true;
      unsubscribe();
    };
  }, [actions.load, initial.scopeKey]);

  const items: readonly ManagementItem[] = kind === 'OBLIGATION' ? data.obligations : data.savings;
  const filtered = prepareManagementItems(items, {
    status,
    originPeriod,
    fundingPeriod,
    search,
    sort,
    locale,
  });
  const displayed = filtered.slice(0, visible);
  const summary = summarizeManagementItems(kind, filtered);

  const originPeriods = [...new Set(items.map(item => item.originPeriod))].sort();
  const fundingPeriods = [...new Set(items.map(item => item.fundingPeriod))].sort();

  const projection = data.projection;
  const ready = projection.kind === 'ACCOUNT_ESTIMATE' ? projection : null;
  const budgets = new Map(ready?.periods.map(p => [p.period, p]) ?? []);

  const expandedItem = expandedId
    ? items.find(item => item.identityId === expandedId) ?? null
    : null;
  const expandedDisplayed = expandedId !== null && displayed.some(item => item.identityId === expandedId);
  useEffect(() => {
    if (expandedId !== null && !expandedDisplayed) {
      closeExpanded();
    }
  }, [expandedId, expandedDisplayed]);
  const activeHistory =
    expandedItem &&
    historyState &&
    historyState.identityId === expandedItem.identityId &&
    historyState.revisionId === expandedItem.revisionId
      ? historyState.value
      : null;

  const isNonDefaultFilter =
    status !== defaultStatus ||
    originPeriod !== '' ||
    fundingPeriod !== '' ||
    search.trim() !== '' ||
    sort !== DEFAULT_SORT;

  function formatAmount(cents: string): string {
    return formatMoney(cents, locale);
  }

  function formatTotalAmount(total: TotalCents): string {
    if (!total.ok) {
      if (total.code === 'MONEY_RANGE') {
        return t('totalOverflow');
      }
      return t('unavailable');
    }
    return formatAmount(total.cents);
  }

  function formatMonthLabel(period: string): string {
    return formatMonth(period, locale);
  }

  function resetFilters() {
    setStatus(defaultStatus);
    setOriginPeriod('');
    setFundingPeriod('');
    setSearch('');
    setSort(DEFAULT_SORT);
    setVisible(PAGE_SIZE);
  }

  function buildFilterScopeText(): string {
    const parts: string[] = [];
    if (status) {
      parts.push(u(`status.${status}`));
    } else {
      parts.push(t('allStatuses'));
    }
    if (originPeriod) {
      parts.push(`${t('originShort')} ${formatMonthLabel(originPeriod)}`);
    }
    if (fundingPeriod) {
      parts.push(`${t('fundingShort')} ${formatMonthLabel(fundingPeriod)}`);
    }
    if (sort !== DEFAULT_SORT) {
      parts.push(t(`sortOptions.${sort}`));
    }
    return parts.join(' · ');
  }

  function launch(intentValue: EntryIntent, replace = false) {
    const result = requestEntry(store, intentValue, replace);
    if (result === 'READY') {
      setEntry(null);
      closeExpanded();
      router.push('/update-budget');
      return;
    }
    setEntry(intentValue);
    setBlocked(result === 'UNKNOWN');
  }

  function buildIntent(item: ManagementItem, action: string, amount?: string): EntryIntent {
    return {
      kind,
      identityId: item.identityId,
      revisionId: item.revisionId,
      action,
      ...(amount ? { suggestedAmount: amount } : {}),
    };
  }

  async function refresh() {
    setListPending(true);
    setError(false);
    closeExpanded();

    try {
      const result = await actions.load();
      if (result.ok) {
        if (result.value.scopeKey !== initial.scopeKey) {
          setAccessLost(true);
          return;
        }
        applyLoadedList(result.value);
      } else {
        if (result.code === 'FORBIDDEN' || result.code === 'UNAUTHORIZED') {
          setAccessLost(true);
        }
        setError(true);
      }
    } catch {
      setError(true);
    } finally {
      setListPending(false);
    }
  }

  async function loadHistory(item: ManagementItem, cursor: string | null = null) {
    const generation = ++version.current;
    setExpandedId(item.identityId);
    if (!cursor) {
      setRevisionsOpen(false);
      setHistoryState(null);
    }
    setDetailPending(true);
    setDetailError(false);

    try {
      const result = await actions.history({
        kind,
        identityId: item.identityId,
        cursor,
      });
      if (generation !== version.current) {
        return;
      }
      if (result.ok) {
        const hasNewData = result.value.hasNewData || result.value.knowledgeCut !== data.knowledgeCut;
        setHistoryState(old => {
          const canAppend =
            cursor !== null &&
            old !== null &&
            old.identityId === item.identityId &&
            old.revisionId === item.revisionId;
          const entries = canAppend ? [...old.value.entries, ...result.value.entries] : result.value.entries;
          return {
            identityId: item.identityId,
            revisionId: item.revisionId,
            value: {
              ...result.value,
              hasNewData,
              entries,
            },
          };
        });
      } else {
        if (result.code === 'FORBIDDEN' || result.code === 'UNAUTHORIZED') {
          setAccessLost(true);
        }
        setDetailError(true);
      }
    } catch {
      if (generation === version.current) {
        setDetailError(true);
      }
    } finally {
      if (generation === version.current) {
        setDetailPending(false);
      }
    }
  }

  function toggleRow(item: ManagementItem) {
    if (expandedId === item.identityId) {
      closeExpanded();
      return;
    }
    void loadHistory(item, null);
  }

  async function suggestRelease(item: ManagementItem) {
    if (
      !activeHistory ||
      activeHistory.hasNewData ||
      activeHistory.knowledgeCut !== data.knowledgeCut
    ) {
      return;
    }
    const generation = ++version.current;
    setDetailPending(true);
    setDetailError(false);

    try {
      const proposal = await actions.propose(item.identityId);
      if (generation !== version.current) {
        return;
      }
      if (
        proposal.ok &&
        proposal.value.revisionId === item.revisionId &&
        proposal.value.knowledgeCut === data.knowledgeCut &&
        proposal.value.amount !== '0'
      ) {
        const currentAmount = 'amount' in item ? item.amount : '';
        const actionName = proposal.value.amount === currentAmount ? 'FULL_RELEASE' : 'PARTIAL_RELEASE';
        launch(buildIntent(item, actionName, proposal.value.amount));
        return;
      }
      if (!proposal.ok && (proposal.code === 'FORBIDDEN' || proposal.code === 'UNAUTHORIZED')) {
        setAccessLost(true);
      }
      setDetailError(true);
    } catch {
      if (generation === version.current) {
        setDetailError(true);
      }
    } finally {
      if (generation === version.current) {
        setDetailPending(false);
      }
    }
  }

  function mobilePeriodsSummary(item: ManagementItem): string {
    const statusLabel = u(`status.${item.status}`);
    if (item.originPeriod === item.fundingPeriod) {
      return `${statusLabel} · ${formatMonthLabel(item.fundingPeriod)}`;
    }
    return `${statusLabel} · ${t('originShort')} ${formatMonthLabel(item.originPeriod)} · ${t('fundingShort')} ${formatMonthLabel(item.fundingPeriod)}`;
  }

  function mobileObligationSummary(item: ManagementObligation): string {
    const parts: string[] = [];
    if (status !== 'UNPAID' || item.status !== 'UNPAID') {
      parts.push(u(`status.${item.status}`));
    }
    if (item.originPeriod === item.fundingPeriod) {
      parts.push(formatMonthLabel(item.fundingPeriod));
    } else {
      parts.push(
        `${t('originShort')} ${formatMonthLabel(item.originPeriod)} · ${t('fundingShort')} ${formatMonthLabel(item.fundingPeriod)}`,
      );
    }
    if (item.status === 'UNPAID' && item.isPossible) {
      parts.push(`${u('possible')} · ${t(item.reserveFull ? 'selectedReserve' : 'noReserve')}`);
    } else if (item.status === 'UNPAID' && item.reserveFull) {
      parts.push(t('fullReserveShort'));
    } else {
      parts.push(t('noReserve'));
    }
    if (item.dueDate) {
      parts.push(formatCalendarDate(item.dueDate, locale));
    }
    return parts.join(' · ');
  }

  function renderHistoryState(value: CanonicalValue) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
      return <Typography>—</Typography>;
    }
    const record = value as Record<string, CanonicalValue>;
    const amountFields: readonly [string, 'originalAmount' | 'outstandingAmount' | 'amount'][] = [
      ['originalCents', 'originalAmount'],
      ['outstandingCents', 'outstandingAmount'],
      ['amountCents', 'amount'],
    ];
    return (
      <Stack spacing={0.5}>
        {typeof record.title === 'string' ? (
          <Typography sx={{ overflowWrap: 'anywhere' }}>
            {u('name')}: {record.title}
          </Typography>
        ) : null}
        {amountFields.map(([fieldKey, labelKey]) => {
          const raw = record[fieldKey];
          if (typeof raw !== 'string') {
            return null;
          }
          return (
            <Typography key={fieldKey} sx={numericSx}>
              {u(labelKey)}: {formatAmount(raw)}
            </Typography>
          );
        })}
        {typeof record.status === 'string' ? (
          <Typography>
            {t('status')}: {u(`status.${record.status}`)}
          </Typography>
        ) : null}
        {typeof record.reserveFull === 'boolean' ? (
          <Typography>
            {u('reserveFull')}: {u(record.reserveFull ? 'yes' : 'no')}
          </Typography>
        ) : null}
        {typeof record.isPossible === 'boolean' ? (
          <Typography>
            {u('possible')}: {u(record.isPossible ? 'yes' : 'no')}
          </Typography>
        ) : null}
        {'dueDate' in record ? (
          <Typography>
            {u('dueDate')}:{' '}
            {typeof record.dueDate === 'string'
              ? formatCalendarDate(record.dueDate, locale)
              : t('noDue')}
          </Typography>
        ) : null}
      </Stack>
    );
  }

  function renderExpandedPanel(item: ManagementItem) {
    const budget = budgets.get(item.fundingPeriod);
    const isItemActive = item.status === 'UNPAID' || item.status === 'ACTIVE';
    const actionsDisabled =
      pending ||
      detailError ||
      !activeHistory ||
      activeHistory.hasNewData ||
      activeHistory.knowledgeCut !== data.knowledgeCut;
    const actionNames =
      kind === 'OBLIGATION'
        ? ['PAID', 'PARTIAL_SETTLEMENT', 'AMEND', 'CANCELLED']
        : ['AMEND', 'INCREASE', 'PARTIAL_RELEASE', 'FULL_RELEASE'];
    const canProposeRelease = kind === 'SAVING' && Boolean(budget?.free.startsWith('-'));
    const revisionsId = `${baseRowId}-revisions-${item.identityId}`;

    return (
      <Stack spacing={2} sx={{ pt: 1.5 }}>
        {isItemActive ? (
          <Stack direction="row" sx={{ flexWrap: 'wrap', gap: 1 }}>
            {actionNames.map((actionName) => {
              let buttonVariant: 'contained' | 'outlined' | 'text' = 'outlined';
              let buttonColor: 'primary' | 'error' = 'primary';
              if (actionName === 'PAID' || actionName === 'FULL_RELEASE') {
                buttonVariant = 'contained';
              } else if (kind === 'OBLIGATION' && actionName === 'CANCELLED') {
                buttonVariant = 'text';
                buttonColor = 'error';
              }
              return (
                <Button
                  key={actionName}
                  variant={buttonVariant}
                  color={buttonColor}
                  size="small"
                  disabled={actionsDisabled}
                  onClick={() => launch(buildIntent(item, actionName))}
                >
                  {u(`action.${actionName}`)}
                </Button>
              );
            })}
            {canProposeRelease ? (
              <Button
                variant="outlined"
                size="small"
                disabled={actionsDisabled}
                onClick={() => void suggestRelease(item)}
              >
                {t('considerRelease')}
              </Button>
            ) : null}
          </Stack>
        ) : (
          <Alert severity="info">{t('terminal')}</Alert>
        )}

        {detailPending ? (
          <Typography role="status" variant="body2" color="text.secondary">
            {t('loading')}
          </Typography>
        ) : null}

        <Stack spacing={0.75}>
          <Typography variant="body2">
            {t('origin')}: {formatMonthLabel(item.originPeriod)} · {u('fundingPeriod')}:{' '}
            {formatMonthLabel(item.fundingPeriod)}
          </Typography>
          {isObligation(item) ? (
            <>
              <Typography variant="body2" sx={numericSx}>
                {u('originalAmount')}: {formatAmount(item.original)} · {u('outstandingAmount')}:{' '}
                {formatAmount(item.outstanding)} · {t('reserved')}:{' '}
                {formatAmount(itemReservedCents(item))}
              </Typography>
              <Typography variant="body2">
                {u('dueDate')}: {item.dueDate ? formatCalendarDate(item.dueDate, locale) : t('noDue')}
              </Typography>
              {item.isPossible ? (
                <Alert severity="info">
                  {u('possible')} · {t(item.reserveFull ? 'selectedReserve' : 'noReserve')}
                </Alert>
              ) : null}
            </>
          ) : (
            <Typography variant="body2" sx={numericSx}>
              {t('retained')}: {formatAmount(item.amount)}
            </Typography>
          )}
          <Typography variant="body2" sx={numericSx}>
            {t('monthFree')}: {budget ? formatAmount(budget.free) : t('unavailable')}
          </Typography>
          {budget?.free.startsWith('-') ? (
            <Alert severity="warning">
              {t('deficit')}: {formatAmount(budget.deficit)}
            </Alert>
          ) : null}
        </Stack>

        <Stack spacing={1}>
          <Typography component="h3" variant="h3">
            {u('history')}
          </Typography>
          <Typography variant="body2" color="text.secondary">
            {t('historyExplanation')}
          </Typography>
          {detailError ? (
            <Alert severity="error" role="alert">
              {t('error')}{' '}
              <Button size="small" onClick={() => void loadHistory(item)} disabled={pending}>
                {t('retry')}
              </Button>
            </Alert>
          ) : null}
          {activeHistory ? (
            <>
              <Typography variant="body2">
                {t('historyCut', {
                  date: formatCalendarDate(activeHistory.through, locale),
                  cut: activeHistory.knowledgeCut,
                })}
              </Typography>
              {activeHistory.hasNewData || activeHistory.knowledgeCut !== data.knowledgeCut ? (
                <Alert severity="info">
                  {t('newData')}{' '}
                  <Button size="small" onClick={() => void refresh()}>
                    {t('refresh')}
                  </Button>
                </Alert>
              ) : null}
              <Button
                variant="text"
                size="small"
                aria-expanded={revisionsOpen}
                aria-controls={revisionsId}
                endIcon={<ChevronIcon expanded={revisionsOpen} />}
                onClick={() => {
                  setRevisionsOpen((open) => !open);
                }}
                sx={{ alignSelf: 'flex-start' }}
              >
                {t('historyToggle')}
              </Button>
              <Collapse in={revisionsOpen} unmountOnExit>
                <Stack id={revisionsId} spacing={1}>
                  {activeHistory.entries.map(entryItem => {
                    const paymentRecord =
                      entryItem.payment && typeof entryItem.payment === 'object' && !Array.isArray(entryItem.payment)
                        ? (entryItem.payment as Record<string, CanonicalValue>)
                        : null;
                    return (
                      <Paper variant="outlined" key={entryItem.id} sx={{ p: 1.5 }}>
                        <Stack spacing={0.75}>
                          <Typography component="h4" variant="subtitle2" sx={{ fontWeight: 650 }}>
                            {u(`action.${entryItem.action}`)}
                          </Typography>
                          <Typography variant="body2">
                            {t('effective')}: {formatCalendarDate(entryItem.effectiveDate, locale)}
                          </Typography>
                          <Typography variant="body2">
                            {u('recordedAt')}:{' '}
                            {new Intl.DateTimeFormat(locale, {
                              dateStyle: 'long',
                              timeStyle: 'short',
                              timeZone: 'Europe/Berlin',
                            }).format(new Date(entryItem.recordedAt))}
                          </Typography>
                          <Typography variant="body2">
                            {t('origin')}: {formatMonthLabel(entryItem.originPeriod)} · {u('fundingPeriod')}:{' '}
                            {formatMonthLabel(entryItem.fundingPeriod)}
                          </Typography>
                          {entryItem.supersededBy ? <Alert severity="info">{t('superseded')}</Alert> : null}
                          {entryItem.supersedesId ? <Typography variant="body2">{t('correction')}</Typography> : null}
                          <Typography variant="body2" sx={{ fontWeight: 700 }}>
                            {u('before')}
                          </Typography>
                          {entryItem.beforeFundingPeriod ? (
                            <Typography variant="body2">
                              {u('fundingPeriod')}: {formatMonthLabel(entryItem.beforeFundingPeriod)}
                            </Typography>
                          ) : null}
                          {renderHistoryState(entryItem.before)}
                          <Typography variant="body2" sx={{ fontWeight: 700 }}>
                            {u('after')}
                          </Typography>
                          {renderHistoryState(entryItem.after)}
                          {paymentRecord ? (
                            <>
                              <Typography variant="body2" sx={numericSx}>
                                {u('paymentAmount')}: {formatAmount(String(paymentRecord.amountCents))}
                              </Typography>
                              <Typography variant="body2">
                                {u('paymentSource')}:{' '}
                                {u(paymentRecord.source === 'TRACKED_CARD' ? 'trackedCard' : 'outsideCard')}
                              </Typography>
                              <Typography variant="body2">
                                {u('bankConsent')}: {u(paymentRecord.bankStateAffirmed ? 'yes' : 'no')}
                              </Typography>
                              <Typography variant="body2">
                                {u('unchangedConsent')}:{' '}
                                {u(paymentRecord.unchangedBalanceAcknowledged ? 'yes' : 'no')}
                              </Typography>
                            </>
                          ) : null}
                          {entryItem.increase ? (
                            <Typography variant="body2" sx={numericSx}>
                              {u('increasedAmount')}: {formatAmount(entryItem.increase)}
                            </Typography>
                          ) : null}
                          {entryItem.released ? (
                            <Typography variant="body2" sx={numericSx}>
                              {u('releasedAmount')}: {formatAmount(entryItem.released)}
                            </Typography>
                          ) : null}
                          {entryItem.bankDate ? (
                            <Typography variant="body2">
                              {u('bankDate')}: {formatCalendarDate(entryItem.bankDate, locale)}
                            </Typography>
                          ) : null}
                          <details>
                            <summary>{t('evidence')}</summary>
                            <pre
                              style={{
                                whiteSpace: 'pre-wrap',
                                overflowWrap: 'anywhere',
                                fontSize: '0.75rem',
                                margin: 0,
                                marginTop: '0.5rem',
                              }}
                            >
                              {JSON.stringify(
                                {
                                  revision: entryItem.id,
                                  previous: entryItem.previousRevisionId,
                                  supersedes: entryItem.supersedesId,
                                  position: entryItem.positionId,
                                  recordedSeq: entryItem.recordedSeq,
                                  confirmedAt: entryItem.confirmedAt,
                                  actor: entryItem.actorId,
                                  reason: entryItem.reason,
                                  before: entryItem.before,
                                  after: entryItem.after,
                                  payment: entryItem.payment,
                                  funding: entryItem.fundingProof,
                                },
                                null,
                                2,
                              )}
                            </pre>
                          </details>
                        </Stack>
                      </Paper>
                    );
                  })}
                  {activeHistory.cursor ? (
                    <Button
                      disabled={pending}
                      onClick={() => void loadHistory(item, activeHistory.cursor)}
                    >
                      {t('more')}
                    </Button>
                  ) : null}
                </Stack>
              </Collapse>
            </>
          ) : null}
        </Stack>
      </Stack>
    );
  }

  function renderSearchField(fullWidth: boolean) {
    return (
      <TextField
        size="small"
        label={t('search')}
        placeholder={t('searchPlaceholder')}
        value={search}
        onChange={event => {
          setSearch(event.target.value);
          setVisible(PAGE_SIZE);
        }}
        slotProps={
          search.length > 0
            ? {
                input: {
                  endAdornment: (
                    <InputAdornment position="end">
                      <IconButton
                        size="small"
                        edge="end"
                        aria-label={t('clearSearch')}
                        onClick={() => {
                          setSearch('');
                          setVisible(PAGE_SIZE);
                        }}
                        sx={{ minWidth: 44, minHeight: 44 }}
                      >
                        <SvgIcon aria-hidden="true" fontSize="small">
                          <path d="M18.3 5.71 12 12l6.3 6.29-1.41 1.42L10.59 13.4 4.29 19.71 2.88 18.29 9.17 12 2.88 5.71 4.29 4.29 10.59 10.6l6.3-6.31z" />
                        </SvgIcon>
                      </IconButton>
                    </InputAdornment>
                  ),
                },
              }
            : undefined
        }
        sx={{ minWidth: 0 }}
        fullWidth={fullWidth}
      />
    );
  }

  function renderFilterSelects() {
    const statusChoices =
      kind === 'OBLIGATION' ? ['UNPAID', 'PAID', 'CANCELLED'] : ['ACTIVE', 'RELEASED'];
    return (
      <>
        <TextField
          select
          size="small"
          label={t('status')}
          value={status}
          onChange={event => {
            setStatus(event.target.value);
            setVisible(PAGE_SIZE);
          }}
          sx={{ minWidth: 0 }}
          fullWidth={!isDesktop}
        >
          <MenuItem value="">{t('allStatuses')}</MenuItem>
          {statusChoices.map(choice => (
            <MenuItem key={choice} value={choice}>
              {u(`status.${choice}`)}
            </MenuItem>
          ))}
        </TextField>

        <TextField
          select
          size="small"
          label={t('origin')}
          value={originPeriod}
          slotProps={{ inputLabel: { shrink: true }, select: { displayEmpty: true } }}
          onChange={event => {
            setOriginPeriod(event.target.value);
            setVisible(PAGE_SIZE);
          }}
          sx={{ minWidth: 0 }}
          fullWidth={!isDesktop}
        >
          <MenuItem value="">{t('allMonths')}</MenuItem>
          {originPeriods.map(period => (
            <MenuItem key={period} value={period}>
              {formatMonthLabel(period)}
            </MenuItem>
          ))}
        </TextField>

        <TextField
          select
          size="small"
          label={u('fundingPeriod')}
          value={fundingPeriod}
          slotProps={{ inputLabel: { shrink: true }, select: { displayEmpty: true } }}
          onChange={event => {
            setFundingPeriod(event.target.value);
            setVisible(PAGE_SIZE);
          }}
          sx={{ minWidth: 0 }}
          fullWidth={!isDesktop}
        >
          <MenuItem value="">{t('allMonths')}</MenuItem>
          {fundingPeriods.map(period => (
            <MenuItem key={period} value={period}>
              {formatMonthLabel(period)}
            </MenuItem>
          ))}
        </TextField>

        <TextField
          select
          size="small"
          label={t('sortLabel')}
          value={sort}
          onChange={event => {
            setSort(event.target.value as ManagementSort);
            setVisible(PAGE_SIZE);
          }}
          sx={{ minWidth: 0 }}
          fullWidth={!isDesktop}
        >
          {sortModesForKind(kind).map(mode => (
            <MenuItem key={mode} value={mode}>
              {t(`sortOptions.${mode}`)}
            </MenuItem>
          ))}
        </TextField>
      </>
    );
  }

  function renderTotalsBar() {
    const shownLabel =
      filtered.length > visible
        ? t('shownOfTotal', { shown: displayed.length, total: summary.filteredCount })
        : t('shownCount', { count: summary.filteredCount });

    if (summary.kind === 'OBLIGATION') {
      const showPossibleUnreserved = isPositiveCents(summary.possibleUnreserved);
      const showCancelledHistorical = isPositiveCents(summary.cancelledUnpaid);

      return (
        <Stack
          direction="row"
          sx={{
            flexWrap: 'wrap',
            columnGap: { xs: 1.5, sm: 2 },
            rowGap: { xs: 0.25, sm: 0.5 },
            alignItems: 'baseline',
            '& .MuiTypography-root': { fontSize: { xs: '0.8125rem', sm: '0.875rem' } },
          }}
        >
          <Typography variant="body2" sx={{ fontWeight: 600, ...numericSx }}>
            {shownLabel}
          </Typography>
          <Typography variant="body2" sx={numericSx}>
            {t('totalOutstanding', { amount: formatTotalAmount(summary.outstanding) })}
          </Typography>
          <Typography variant="body2" sx={numericSx}>
            {t('totalReserved', { amount: formatTotalAmount(summary.reserved) })}
          </Typography>
          {showPossibleUnreserved ? (
            <Typography variant="body2" color="text.secondary" sx={numericSx}>
              {t('totalPossibleUnreserved', { amount: formatTotalAmount(summary.possibleUnreserved) })}
            </Typography>
          ) : null}
          {showCancelledHistorical ? (
            <Typography variant="body2" color="text.secondary" sx={numericSx}>
              {t('totalCancelledHistorical', { amount: formatTotalAmount(summary.cancelledUnpaid) })}
            </Typography>
          ) : null}
        </Stack>
      );
    }

    return (
      <Stack direction="row" sx={{ flexWrap: 'wrap', columnGap: 2, rowGap: 0.5, alignItems: 'baseline' }}>
        <Typography variant="body2" sx={{ fontWeight: 600, ...numericSx }}>
          {shownLabel}
        </Typography>
        <Typography variant="body2" sx={numericSx}>
          {t('totalRetained', { amount: formatTotalAmount(summary.retained) })}
        </Typography>
        {summary.releasedCount > 0 ? (
          <Typography variant="body2" color="text.secondary" sx={numericSx}>
            {t('totalReleasedCount', { count: summary.releasedCount })}
          </Typography>
        ) : null}
      </Stack>
    );
  }

  const compactObligations = kind === 'OBLIGATION';
  const compactAlertSx = compactObligations
    ? {
        py: 0.25,
        px: 1,
        fontSize: '0.8125rem',
        lineHeight: 1.3,
        '& .MuiAlert-icon': { py: 0.25, mr: 0.75, fontSize: 18 },
        '& .MuiAlert-message': { py: 0.25 },
      }
    : undefined;

  if (accessLost) {
    return <Alert severity="error">{u('errors.access')}</Alert>;
  }

  const actionButtons = (
    <Stack
      direction="row"
      sx={{
        flexWrap: 'wrap',
        flexShrink: 0,
        gap: { xs: 0.75, sm: 1 },
        '& .MuiButton-root': {
          minWidth: 0,
          px: { xs: 1, sm: 2 },
          fontSize: { xs: '0.8125rem', sm: '0.875rem' },
        },
      }}
    >
      <Button
        variant="contained"
        onClick={() => launch({ kind, identityId: null, revisionId: null, action: 'CREATE' })}
      >
        {t('create')}
      </Button>
      <Button variant="outlined" disabled={pending} onClick={() => void refresh()}>
        {t('refresh')}
      </Button>
    </Stack>
  );

  const bankSummary = ready ? (
    <Paper
      variant="outlined"
      sx={{
        flex: 1,
        minWidth: 0,
        p: compactObligations ? { xs: 0.75, sm: 1 } : { xs: 1, sm: 1.5 },
      }}
    >
      <Stack spacing={compactObligations ? 0.25 : 0.5}>
        <Stack
          direction={{ xs: compactObligations ? 'row' : 'column', md: 'row' }}
          sx={{
            flexWrap: 'wrap',
            columnGap: { xs: compactObligations ? 1.5 : 3, md: 2.5 },
            rowGap: 0.25,
            alignItems: { md: 'baseline' },
            ...(compactObligations ? { '& .MuiTypography-root': { fontSize: { xs: '0.8125rem', sm: '0.875rem' } } } : {}),
          }}
        >
          <Typography variant="body2" sx={numericSx}>
            {d('bank')}: {formatAmount(ready.bank.balance)}
          </Typography>
          <Typography variant="body2">
            {t('checked')}: {formatCalendarDate(ready.bank.observedDate, locale)}
          </Typography>
          <Typography variant="body2" sx={{ fontWeight: 700, ...numericSx }}>
            {t('safeDaily')}: {formatAmount(ready.currentLiquidity.safeDailyLimit)}
          </Typography>
        </Stack>
        {ready.freshness.ageDays > 0 ? (
          <Typography variant="body2" sx={compactObligations ? { fontSize: '0.8125rem' } : undefined}>
            {t('oldData')}
          </Typography>
        ) : null}
        {ready.freshness.showReminder ? <Alert severity="info" sx={compactAlertSx}>{t('reminder')}</Alert> : null}
        {ready.currentLiquidity.coverageGroups.map((group, index) => (
          <Alert severity="warning" key={index} sx={compactAlertSx}>
            {t('shortage')}: {formatAmount(group.amount)} ·{' '}
            {group.meanings.map(key => d(`meaning.${key}`)).join(' · ')}
          </Alert>
        ))}
      </Stack>
    </Paper>
  ) : (
    <Alert severity="info" sx={{ flex: 1, minWidth: 0 }}>
      {t('noObservation')}
    </Alert>
  );

  return (
    <Stack
      spacing={compactObligations ? { xs: 0.5, sm: 0.75 } : 1}
      sx={{
        minWidth: 0,
        '& .MuiButton-root': { minHeight: 44, whiteSpace: 'normal' },
        '& .MuiTypography-root': { overflowWrap: 'anywhere' },
      }}
    >
      {showHeading ? (
        <>
          <Stack
            direction={{ xs: 'column', sm: 'row' }}
            spacing={1}
            sx={{ alignItems: { sm: 'center' }, justifyContent: 'space-between' }}
          >
            <Typography component="h1" variant="h1">
              {t(kind === 'OBLIGATION' ? 'obligations' : 'savings')}
            </Typography>
            {actionButtons}
          </Stack>
          {bankSummary}
        </>
      ) : (
        <Stack
          direction={{ xs: 'column', md: 'row-reverse' }}
          spacing={{ xs: 0.5, md: 1 }}
          sx={{ alignItems: { md: 'center' }, minWidth: 0 }}
        >
          {actionButtons}
          {bankSummary}
        </Stack>
      )}

      {error ? (
        <Alert severity="error" role="alert">
          {t('error')}{' '}
          <Button size="small" onClick={() => void refresh()} disabled={pending}>
            {t('retry')}
          </Button>
        </Alert>
      ) : null}

      {isDesktop ? (
        <Stack spacing={1} sx={{ minWidth: 0 }}>
          <Box
            sx={{
              display: 'grid',
              gridTemplateColumns: 'minmax(160px, 1.4fr) minmax(105px, 0.9fr) minmax(130px, 1fr) minmax(145px, 1.15fr) minmax(145px, 1.15fr)',
              gap: 1,
              alignItems: 'center',
              minWidth: 0,
            }}
          >
            {renderSearchField(false)}
            {renderFilterSelects()}
          </Box>
          {isNonDefaultFilter ? (
            <Box>
              <Button size="small" onClick={resetFilters}>
                {t('clearFilters')}
              </Button>
            </Box>
          ) : null}
        </Stack>
      ) : (
        <Stack spacing={compactObligations ? 0.5 : 1}>
          {renderSearchField(true)}
          <Button
            variant="outlined"
            fullWidth
            aria-expanded={filtersOpen}
            aria-controls={filtersPanelId}
            onClick={() => setFiltersOpen(open => !open)}
            sx={{
              justifyContent: 'space-between',
              textAlign: 'left',
              px: compactObligations ? 1 : 1.5,
              py: compactObligations ? 0.5 : undefined,
              fontSize: compactObligations ? '0.8125rem' : undefined,
            }}
          >
            <Box component="span" sx={{ minWidth: 0, overflowWrap: 'anywhere' }}>
              {t('filtersAndSort')}: {buildFilterScopeText()}
            </Box>
            <ChevronIcon expanded={filtersOpen} />
          </Button>
          <Collapse in={filtersOpen} unmountOnExit>
            <Paper id={filtersPanelId} variant="outlined" sx={{ p: 1.5 }}>
              <Stack spacing={1.5}>
                {renderFilterSelects()}
                {isNonDefaultFilter ? (
                  <Button size="small" onClick={resetFilters}>
                    {t('clearFilters')}
                  </Button>
                ) : null}
              </Stack>
            </Paper>
          </Collapse>
        </Stack>
      )}

      <Stack
        direction="row"
        sx={{
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 1,
        }}
      >
        {renderTotalsBar()}
        {!isDesktop && isNonDefaultFilter && !filtersOpen ? (
          <Button size="small" onClick={resetFilters}>
            {t('clearFilters')}
          </Button>
        ) : null}
      </Stack>

      {!filtered.length ? (
        <Alert severity="info">
          {t(items.length ? 'emptyFilter' : 'empty')}{' '}
          {items.length && isNonDefaultFilter ? (
            <Button size="small" onClick={resetFilters}>
              {t('clearFilters')}
            </Button>
          ) : null}
        </Alert>
      ) : isDesktop ? (
        <TableContainer component={Paper} variant="outlined" sx={{ minWidth: 0 }}>
          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell sx={compactHeadCellSx}>{t('colTitle')}</TableCell>
                <TableCell sx={compactHeadCellSx}>{t('status')}</TableCell>
                <TableCell sx={compactHeadCellSx}>{t('originShort')}</TableCell>
                <TableCell sx={compactHeadCellSx}>{t('fundingShort')}</TableCell>
                {kind === 'OBLIGATION' ? (
                  <>
                    <TableCell sx={compactHeadCellSx}>{t('colDue')}</TableCell>
                    <TableCell align="right" sx={compactHeadCellSx}>
                      {t('colOutstanding')}
                    </TableCell>
                    <TableCell align="right" sx={compactHeadCellSx}>
                      {t('reserved')}
                    </TableCell>
                  </>
                ) : (
                  <TableCell align="right" sx={compactHeadCellSx}>
                    {t('colAmount')}
                  </TableCell>
                )}
                <TableCell align="right" aria-label={t('detailsHistory')} sx={{ ...compactHeadCellSx, width: 48 }} />
              </TableRow>
            </TableHead>
            <TableBody>
              {displayed.map((item, index) => {
                const isExpanded = expandedItem?.identityId === item.identityId;
                const panelId = `${baseRowId}-panel-${index}`;
                const colSpan = kind === 'OBLIGATION' ? 8 : 6;
                return (
                  <Fragment key={item.identityId}>
                    <TableRow hover selected={isExpanded}>
                      <TableCell
                        sx={{
                          ...compactCellSx,
                          py: compactObligations ? 0 : 0.25,
                          maxWidth: compactObligations ? 240 : 280,
                        }}
                      >
                        <ButtonBase
                          onClick={() => toggleRow(item)}
                          sx={{
                            display: 'flex',
                            flexDirection: 'column',
                            alignItems: 'flex-start',
                            justifyContent: 'center',
                            width: '100%',
                            minHeight: compactObligations ? 44 : undefined,
                            textAlign: 'left',
                            py: compactObligations ? 0.25 : 0.5,
                            borderRadius: 0.5,
                          }}
                        >
                          <Typography variant="body2" sx={{ fontWeight: 550 }}>
                            {item.title}
                          </Typography>
                          {isObligation(item) && item.isPossible ? (
                            <Typography variant="caption" color="text.secondary" sx={{ display: 'block', lineHeight: 1.2 }}>
                              {u('possible')} · {t(item.reserveFull ? 'selectedReserve' : 'noReserve')}
                            </Typography>
                          ) : null}
                        </ButtonBase>
                      </TableCell>
                      <TableCell sx={{ ...compactCellSx, whiteSpace: 'nowrap' }}>
                        <Typography variant="body2">{u(`status.${item.status}`)}</Typography>
                      </TableCell>
                      <TableCell sx={{ ...compactCellSx, whiteSpace: 'nowrap' }}>
                        <Typography variant="body2">{formatMonthLabel(item.originPeriod)}</Typography>
                      </TableCell>
                      <TableCell sx={{ ...compactCellSx, whiteSpace: 'nowrap' }}>
                        <Typography variant="body2">{formatMonthLabel(item.fundingPeriod)}</Typography>
                      </TableCell>
                      {isObligation(item) ? (
                        <>
                          <TableCell sx={{ ...compactCellSx, whiteSpace: 'nowrap' }}>
                            <Typography variant="body2">
                              {item.dueDate ? formatCalendarDate(item.dueDate, locale) : '—'}
                            </Typography>
                          </TableCell>
                          <TableCell align="right" sx={{ ...compactCellSx, whiteSpace: 'nowrap' }}>
                            <Typography variant="body2" sx={{ fontWeight: 600, ...numericSx }}>
                              {formatAmount(item.outstanding)}
                            </Typography>
                          </TableCell>
                          <TableCell align="right" sx={{ ...compactCellSx, whiteSpace: 'nowrap' }}>
                            <Typography variant="body2" sx={numericSx}>
                              {formatAmount(itemReservedCents(item))}
                            </Typography>
                          </TableCell>
                        </>
                      ) : (
                        <TableCell align="right" sx={{ ...compactCellSx, whiteSpace: 'nowrap' }}>
                          <Typography variant="body2" sx={{ fontWeight: 600, ...numericSx }}>
                            {formatAmount('amount' in item ? item.amount : '0')}
                          </Typography>
                        </TableCell>
                      )}
                      <TableCell
                        align="right"
                        sx={{
                          ...compactCellSx,
                          py: compactObligations ? 0 : 0.25,
                          px: compactObligations ? 0.5 : 1,
                          width: 48,
                        }}
                      >
                        <IconButton
                          size="small"
                          aria-expanded={isExpanded}
                          aria-controls={panelId}
                          aria-label={`${item.title} — ${t('detailsHistory')}`}
                          onClick={() => toggleRow(item)}
                          sx={{ position: 'relative', minWidth: 44, minHeight: 44 }}
                        >
                          <ChevronIcon expanded={isExpanded} />
                          <Box component="span" sx={visuallyHiddenSx}>
                            {t('detailsHistory')}
                          </Box>
                        </IconButton>
                      </TableCell>
                    </TableRow>
                    {isExpanded ? (
                      <TableRow>
                        <TableCell id={panelId} colSpan={colSpan} sx={{ p: 2, bgcolor: 'background.default' }}>
                          {renderExpandedPanel(item)}
                        </TableCell>
                      </TableRow>
                    ) : null}
                  </Fragment>
                );
              })}
            </TableBody>
          </Table>
        </TableContainer>
      ) : (
        <Stack component="ul" spacing={compactObligations ? 0.5 : 1} sx={{ listStyle: 'none', m: 0, p: 0 }}>
          {displayed.map((item, index) => {
            const isExpanded = expandedItem?.identityId === item.identityId;
            const panelId = `${baseRowId}-panel-${index}`;
            const primaryAmount = isObligation(item) ? item.outstanding : item.amount;

            return (
              <Paper component="li" key={item.identityId} variant="outlined" sx={{ minWidth: 0 }}>
                <ButtonBase
                  aria-expanded={isExpanded}
                  aria-controls={panelId}
                  aria-label={`${item.title} — ${t('detailsHistory')}`}
                  onClick={() => toggleRow(item)}
                  sx={{
                    position: 'relative',
                    width: '100%',
                    textAlign: 'left',
                    p: compactObligations ? { xs: 0.75, sm: 1.25 } : 1.25,
                    minHeight: 44,
                    display: 'flex',
                    alignItems: 'flex-start',
                    justifyContent: 'space-between',
                    gap: 1,
                    borderRadius: 'inherit',
                  }}
                >
                  <Box sx={{ minWidth: 0, flex: 1 }}>
                    <Typography
                      component="span"
                      variant="body1"
                      sx={{ display: 'block', fontWeight: 600, overflowWrap: 'anywhere' }}
                    >
                      {item.title}
                    </Typography>
                    <Typography
                      component="span"
                      variant="body2"
                      color="text.secondary"
                      sx={{ display: 'block', overflowWrap: 'anywhere' }}
                    >
                      {isObligation(item) ? mobileObligationSummary(item) : mobilePeriodsSummary(item)}
                    </Typography>
                  </Box>
                  <Stack direction="row" spacing={0.5} sx={{ alignItems: 'center', flexShrink: 0 }}>
                    <Typography
                      component="span"
                      variant="body2"
                      sx={{ fontWeight: 700, whiteSpace: 'nowrap', ...numericSx }}
                    >
                      {formatAmount(primaryAmount)}
                    </Typography>
                    <ChevronIcon expanded={isExpanded} />
                    <Box component="span" sx={visuallyHiddenSx}>
                      {t('detailsHistory')}
                    </Box>
                  </Stack>
                </ButtonBase>
                {isExpanded ? (
                  <Box id={panelId} sx={{ px: 1.5, pb: 1.5, borderTop: 1, borderColor: 'divider' }}>
                    {renderExpandedPanel(item)}
                  </Box>
                ) : null}
              </Paper>
            );
          })}
        </Stack>
      )}

      {filtered.length > visible ? (
        <Button onClick={() => setVisible(count => count + PAGE_SIZE)}>{t('more')}</Button>
      ) : null}

      <Typography variant="body2" color="text.secondary" sx={{ lineHeight: 1.35 }}>
        {t(kind === 'OBLIGATION' ? 'reserveExplanation' : 'savingExplanation')}
      </Typography>

      <Dialog
        open={Boolean(entry) && isActive}
        onClose={() => setEntry(null)}
        aria-labelledby="management-draft-title"
      >
        <DialogTitle id="management-draft-title">
          {t(blocked ? 'unknownTitle' : 'draftTitle')}
        </DialogTitle>
        <DialogContent>{t(blocked ? 'unknownDraft' : 'existingDraft')}</DialogContent>
        <DialogActions sx={{ flexWrap: 'wrap' }}>
          <Button onClick={() => setEntry(null)}>{t('close')}</Button>
          <Button
            onClick={() => {
              setEntry(null);
              router.push('/update-budget');
            }}
          >
            {t('returnDraft')}
          </Button>
          {!blocked && entry ? (
            <Button onClick={() => launch(entry, true)}>{t('replaceDraft')}</Button>
          ) : null}
        </DialogActions>
      </Dialog>

      <Typography role="status" aria-live="polite">
        {pending ? t('loading') : ''}
      </Typography>
    </Stack>
  );
}
