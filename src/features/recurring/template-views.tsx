'use client';

import type { RefObject } from 'react';
import Link from 'next/link';
import { useLocale, useTranslations } from 'next-intl';
import {
  Alert,
  Box,
  Button,
  Checkbox,
  Collapse,
  Divider,
  FormControlLabel,
  IconButton,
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
import type { TemplateSeed } from '@/domain/recurring/ports';
import type { Template } from '@/domain/recurring/templates';
import { euro, inputCents } from '@/features/budget-updates/presentation';
import { formatMoney } from '@/features/dashboard/format-money';
import { formatMonth } from '@/features/dashboard/presentation';

export type ActiveObligationHint = Readonly<{
  obligationId: string;
  title: string;
  originPeriod: string;
  fundingPeriod: string;
  outstanding: string;
}>;

export type ActiveObligationsContext = Readonly<{
  scopeKey: string;
  revision: string;
  items: readonly ActiveObligationHint[];
}>;

const numericSx = {
  fontVariantNumeric: 'tabular-nums',
} as const;

function PencilIcon() {
  return (
    <SvgIcon aria-hidden="true" fontSize="small">
      <path d="M3 17.25V21h3.75L17.81 9.94l-3.75-3.75L3 17.25zm17.71-10.21a.996.996 0 0 0 0-1.41l-2.34-2.34a.996.996 0 0 0-1.41 0l-1.83 1.83 3.75 3.75 1.83-1.83z" />
    </SvgIcon>
  );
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

function resolveOfferAmountDisplay(
  defaultAmountCents: string,
  draftValue: string | undefined,
  locale: string,
): { text: string; valid: boolean } {
  if (draftValue === undefined) {
    return { text: formatMoney(defaultAmountCents, locale), valid: true };
  }
  try {
    const parsedCents = inputCents(draftValue, locale);
    if (BigInt(parsedCents) > 0n) {
      return { text: formatMoney(parsedCents, locale), valid: true };
    }
  } catch {
    // Keep invalid input visible instead of silently substituting the template default.
  }
  const trimmed = draftValue.trim();
  return { text: trimmed.length > 0 ? trimmed : '—', valid: false };
}

export function sortTemplatesForDisplay(
  configs: readonly Template[],
  locale: string,
): Template[] {
  return [...configs].sort((left, right) => {
    if (left.enabled !== right.enabled) {
      return left.enabled ? -1 : 1;
    }
    const baseDiff = left.title.localeCompare(right.title, locale, {
      sensitivity: 'base',
    });
    if (baseDiff !== 0) {
      return baseDiff;
    }
    const exactDiff = left.title.localeCompare(right.title, locale);
    if (exactDiff !== 0) {
      return exactDiff;
    }
    return left.id.localeCompare(right.id);
  });
}

export function PendingObligationsPanel({
  seed,
  origin,
  disabled,
  actionDisabled,
  isNavigating,
  amounts,
  editingAmountIds,
  hidden,
  decisionsOpen,
  canShowActiveDebtHints,
  activeObligations,
  panelRef,
  onToggleEditAmount,
  onAmountChange,
  onDecide,
  onHideOffer,
  onShowHidden,
  onToggleDecisions,
  onOpenTemplates,
}: {
  seed: TemplateSeed | null;
  origin: string;
  disabled: boolean;
  actionDisabled: boolean;
  isNavigating: boolean;
  amounts: Readonly<Record<string, string>>;
  editingAmountIds: readonly string[];
  hidden: readonly string[];
  decisionsOpen: boolean;
  canShowActiveDebtHints: boolean;
  activeObligations?: ActiveObligationsContext;
  panelRef: RefObject<HTMLDivElement | null>;
  onToggleEditAmount: (templateId: string) => void;
  onAmountChange: (templateId: string, value: string) => void;
  onDecide: (template: Template, action: 'ACCEPT' | 'DECLINE') => void;
  onHideOffer: (templateId: string) => void;
  onShowHidden: () => void;
  onToggleDecisions: () => void;
  onOpenTemplates?: () => void;
}) {
  const t = useTranslations('recurring');
  const locale = useLocale();
  const formatMonthLabel = (period: string) => formatMonth(period, locale);

  const visibleOffers = seed
    ? seed.offers.filter((offer) => !hidden.includes(offer.id))
    : [];
  const hiddenCount = seed ? seed.offers.length - visibleOffers.length : 0;
  const hasActiveTemplates = seed
    ? seed.configs.some((config) => config.enabled)
    : false;

  let emptyOffersNode: React.ReactNode = null;
  if (seed && seed.offers.length === 0) {
    if (hasActiveTemplates) {
      emptyOffersNode = (
        <Typography color="text.secondary">
          {t('noOffers', { month: formatMonthLabel(origin) })}
        </Typography>
      );
    } else {
      emptyOffersNode = (
        <Paper variant="outlined" sx={{ p: 2, minWidth: 0 }}>
          <Stack spacing={1} sx={{ alignItems: 'flex-start' }}>
            <Typography>{t('noTemplates')}</Typography>
            {onOpenTemplates ? (
              <Button
                variant="outlined"
                disabled={disabled || isNavigating}
                onClick={onOpenTemplates}
                sx={{ minHeight: 44, whiteSpace: 'normal' }}
              >
                {t('openTemplates')}
              </Button>
            ) : null}
          </Stack>
        </Paper>
      );
    }
  }

  return (
    <Stack
      ref={panelRef}
      tabIndex={-1}
      spacing={1.5}
      sx={{ minWidth: 0, outline: 'none' }}
    >
      {seed ? (
        <>
          {visibleOffers.map((offer) => {
            const isEditingAmount = editingAmountIds.includes(offer.id);
            const displayedAmount = resolveOfferAmountDisplay(
              offer.amountCents,
              amounts[offer.id],
              locale,
            );
            const matchingDebts =
              canShowActiveDebtHints && activeObligations
                ? activeObligations.items.filter((item) => {
                    return (
                      item.title.trim().toLocaleLowerCase() ===
                      offer.title.trim().toLocaleLowerCase()
                    );
                  })
                : [];

            return (
              <Paper
                key={offer.id}
                variant="outlined"
                sx={{ p: { xs: 1.25, sm: 1.5 }, minWidth: 0 }}
              >
                <Box
                  sx={{
                    display: 'grid',
                    gridTemplateColumns: {
                      xs: 'minmax(0, 1fr) auto',
                      md: 'minmax(0, 1fr) auto auto',
                    },
                    gap: 1,
                    alignItems: 'center',
                    minWidth: 0,
                  }}
                >
                  <Typography
                    component="h3"
                    variant="subtitle1"
                    sx={{
                      fontWeight: 600,
                      overflowWrap: 'anywhere',
                      minWidth: 0,
                    }}
                  >
                    {offer.title}
                  </Typography>

                  <Stack
                    direction="row"
                    spacing={0.5}
                    sx={{
                      alignItems: 'center',
                      justifySelf: 'end',
                      flexShrink: 0,
                      minWidth: 0,
                      maxWidth: '100%',
                    }}
                  >
                    <Typography
                      variant="body1"
                      color={displayedAmount.valid ? 'text.primary' : 'error.main'}
                      sx={{
                        fontWeight: 700,
                        whiteSpace: 'nowrap',
                        ...numericSx,
                        ...(!displayedAmount.valid
                          ? {
                              maxWidth: { xs: '10ch', sm: '16ch' },
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                            }
                          : {}),
                      }}
                    >
                      {displayedAmount.text}
                    </Typography>
                    <IconButton
                      size="small"
                      aria-label={t('editAmount')}
                      aria-pressed={isEditingAmount}
                      disabled={actionDisabled}
                      onClick={() => {
                        onToggleEditAmount(offer.id);
                      }}
                      sx={{ minWidth: 44, minHeight: 44 }}
                    >
                      <PencilIcon />
                    </IconButton>
                  </Stack>

                  {isEditingAmount ? (
                    <Box sx={{ gridColumn: '1 / -1', minWidth: 0 }}>
                      <TextField
                        size="small"
                        autoFocus
                        label={t('amount')}
                        value={amounts[offer.id] ?? euro(offer.amountCents)}
                        disabled={actionDisabled}
                        onChange={(event) => {
                          onAmountChange(offer.id, event.target.value);
                        }}
                        slotProps={{
                          htmlInput: {
                            inputMode: 'decimal',
                            autoComplete: 'off',
                          },
                        }}
                        sx={{ width: { xs: '100%', sm: 220 } }}
                      />
                    </Box>
                  ) : null}

                  <Stack
                    direction="row"
                    sx={{
                      flexWrap: 'wrap',
                      gap: 1,
                      gridColumn: { xs: '1 / -1', md: 'auto' },
                      minWidth: 0,
                    }}
                  >
                    <Button
                      variant="contained"
                      size="small"
                      disabled={actionDisabled}
                      onClick={() => {
                        onDecide(offer, 'ACCEPT');
                      }}
                      sx={{ minHeight: 44, whiteSpace: 'normal' }}
                    >
                      {t('accept')}
                    </Button>
                    <Button
                      variant="outlined"
                      size="small"
                      disabled={actionDisabled}
                      onClick={() => {
                        onDecide(offer, 'DECLINE');
                      }}
                      sx={{ minHeight: 44, whiteSpace: 'normal' }}
                    >
                      {t('decline')}
                    </Button>
                    <Button
                      variant="text"
                      color="inherit"
                      size="small"
                      disabled={actionDisabled}
                      onClick={() => {
                        onHideOffer(offer.id);
                      }}
                      sx={{ minHeight: 44, whiteSpace: 'normal' }}
                    >
                      {t('later')}
                    </Button>
                  </Stack>

                  {matchingDebts.length > 0 ? (
                    <Stack spacing={0.75} sx={{ gridColumn: '1 / -1', minWidth: 0 }}>
                      {matchingDebts.map((debt) => (
                        <Alert
                          key={debt.obligationId}
                          severity="info"
                          sx={{
                            py: 0.5,
                            px: 1.25,
                            '& .MuiAlert-message': { py: 0.25 },
                          }}
                        >
                          {t('activeDebtNotice', {
                            title: debt.title,
                            origin: formatMonthLabel(debt.originPeriod),
                            funding: formatMonthLabel(debt.fundingPeriod),
                            amount: formatMoney(debt.outstanding, locale),
                            month: formatMonthLabel(origin),
                          })}
                        </Alert>
                      ))}
                    </Stack>
                  ) : null}
                </Box>
              </Paper>
            );
          })}

          {hiddenCount > 0 ? (
            <Paper variant="outlined" sx={{ px: 1.5, py: 0.75, minWidth: 0 }}>
              <Stack
                direction="row"
                sx={{
                  flexWrap: 'wrap',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 1,
                }}
              >
                <Typography variant="body2" color="text.secondary">
                  {t('hiddenCount', { count: hiddenCount })}
                </Typography>
                <Button
                  size="small"
                  variant="outlined"
                  disabled={disabled || isNavigating}
                  onClick={onShowHidden}
                  sx={{ minHeight: 44, whiteSpace: 'normal' }}
                >
                  {t('showHidden')}
                </Button>
              </Stack>
            </Paper>
          ) : null}

          {emptyOffersNode}

          {seed.decisions.length > 0 ? (
            <Box sx={{ minWidth: 0 }}>
              <Button
                variant="text"
                size="small"
                aria-expanded={decisionsOpen}
                endIcon={<ChevronIcon expanded={decisionsOpen} />}
                onClick={onToggleDecisions}
                sx={{ minHeight: 44, whiteSpace: 'normal' }}
              >
                {t('decisionsTitle', {
                  month: formatMonthLabel(origin),
                  count: seed.decisions.length,
                })}
              </Button>
              <Collapse in={decisionsOpen} unmountOnExit>
                <Stack spacing={0.5} sx={{ pt: 0.5, pl: 0.5 }}>
                  {seed.decisions.map((decision) => (
                    <Typography
                      key={decision.input.templateId}
                      variant="body2"
                      sx={{ overflowWrap: 'anywhere' }}
                    >
                      {t(
                        decision.input.action === 'ACCEPT'
                          ? 'decisionAccept'
                          : 'decisionDecline',
                        {
                          name: decision.title ?? t('unnamedPayment'),
                          month: formatMonthLabel(decision.input.originPeriod),
                        },
                      )}
                    </Typography>
                  ))}
                </Stack>
              </Collapse>
            </Box>
          ) : null}

          <Typography variant="body2" color="text.secondary">
            {t('declineHint')}
          </Typography>
        </>
      ) : null}
    </Stack>
  );
}

export function TemplatesCatalogPanel({
  seed,
  disabled,
  actionDisabled,
  isFormOpen,
  editing,
  title,
  amount,
  enabled,
  titleInputRef,
  panelRef,
  onTitleChange,
  onAmountChange,
  onEnabledChange,
  onStartCreate,
  onStartEdit,
  onCancelForm,
  onSubmitForm,
  onToggleEnabled,
}: {
  seed: TemplateSeed | null;
  disabled: boolean;
  actionDisabled: boolean;
  isFormOpen: boolean;
  editing: Template | null;
  title: string;
  amount: string;
  enabled: boolean;
  titleInputRef: RefObject<HTMLInputElement | null>;
  panelRef: RefObject<HTMLDivElement | null>;
  onTitleChange: (value: string) => void;
  onAmountChange: (value: string) => void;
  onEnabledChange: (value: boolean) => void;
  onStartCreate: () => void;
  onStartEdit: (template: Template) => void;
  onCancelForm: () => void;
  onSubmitForm: (event: React.FormEvent<HTMLFormElement>) => void;
  onToggleEnabled: (template: Template) => void;
}) {
  const t = useTranslations('recurring');
  const m = useTranslations('management');
  const locale = useLocale();
  const theme = useTheme();
  const isDesktop = useMediaQuery(theme.breakpoints.up('md'));

  const sortedConfigs = seed ? sortTemplatesForDisplay(seed.configs, locale) : [];

  let templatesListNode: React.ReactNode = null;
  if (seed) {
    if (sortedConfigs.length === 0) {
      templatesListNode = <Typography color="text.secondary">{t('noTemplates')}</Typography>;
    } else if (isDesktop) {
      templatesListNode = (
        <TableContainer component={Paper} variant="outlined" sx={{ minWidth: 0 }}>
          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell sx={{ fontWeight: 650 }}>{m('colTitle')}</TableCell>
                <TableCell align="right" sx={{ fontWeight: 650 }}>
                  {t('amount')}
                </TableCell>
                <TableCell sx={{ fontWeight: 650 }}>{m('status')}</TableCell>
                <TableCell align="right" sx={{ fontWeight: 650 }} />
              </TableRow>
            </TableHead>
            <TableBody>
              {sortedConfigs.map((template) => (
                <TableRow key={template.id}>
                  <TableCell sx={{ maxWidth: 320 }}>
                    <Typography
                      variant="body2"
                      color={template.enabled ? 'text.primary' : 'text.secondary'}
                      sx={{ fontWeight: 550, overflowWrap: 'anywhere' }}
                    >
                      {template.title}
                    </Typography>
                  </TableCell>
                  <TableCell align="right" sx={{ whiteSpace: 'nowrap' }}>
                    <Typography
                      variant="body2"
                      color={template.enabled ? 'text.primary' : 'text.secondary'}
                      sx={{ fontWeight: 600, ...numericSx }}
                    >
                      {formatMoney(template.amountCents, locale)}
                    </Typography>
                  </TableCell>
                  <TableCell sx={{ whiteSpace: 'nowrap' }}>
                    <Typography
                      variant="body2"
                      color={template.enabled ? 'text.primary' : 'text.secondary'}
                    >
                      {t(template.enabled ? 'enabled' : 'disabled')}
                    </Typography>
                  </TableCell>
                  <TableCell align="right" sx={{ whiteSpace: 'nowrap' }}>
                    <Stack
                      direction="row"
                      spacing={1}
                      sx={{ justifyContent: 'flex-end', flexWrap: 'wrap' }}
                    >
                      <Button
                        variant="outlined"
                        size="small"
                        disabled={actionDisabled}
                        onClick={() => {
                          onStartEdit(template);
                        }}
                        sx={{ minHeight: 44 }}
                      >
                        {t('edit')}
                      </Button>
                      <Button
                        variant="text"
                        size="small"
                        disabled={actionDisabled}
                        onClick={() => {
                          onToggleEnabled(template);
                        }}
                        sx={{ minHeight: 44 }}
                      >
                        {t(template.enabled ? 'disable' : 'enable')}
                      </Button>
                    </Stack>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TableContainer>
      );
    } else {
      templatesListNode = (
        <Paper variant="outlined" sx={{ minWidth: 0 }}>
          <Stack divider={<Divider flexItem />}>
            {sortedConfigs.map((template) => (
              <Stack key={template.id} spacing={0.75} sx={{ p: 1.25, minWidth: 0 }}>
                <Stack
                  direction="row"
                  spacing={1}
                  sx={{
                    alignItems: 'baseline',
                    justifyContent: 'space-between',
                    minWidth: 0,
                  }}
                >
                  <Typography
                    variant="body1"
                    color={template.enabled ? 'text.primary' : 'text.secondary'}
                    sx={{ fontWeight: 600, overflowWrap: 'anywhere', minWidth: 0 }}
                  >
                    {template.title}
                  </Typography>
                  <Typography
                    variant="body2"
                    color={template.enabled ? 'text.primary' : 'text.secondary'}
                    sx={{ fontWeight: 700, whiteSpace: 'nowrap', ...numericSx }}
                  >
                    {formatMoney(template.amountCents, locale)}
                  </Typography>
                </Stack>

                <Stack
                  direction="row"
                  sx={{
                    flexWrap: 'wrap',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 1,
                  }}
                >
                  <Typography variant="body2" color="text.secondary">
                    {t(template.enabled ? 'enabled' : 'disabled')}
                  </Typography>
                  <Stack direction="row" sx={{ flexWrap: 'wrap', gap: 1 }}>
                    <Button
                      variant="outlined"
                      size="small"
                      disabled={actionDisabled}
                      onClick={() => {
                        onStartEdit(template);
                      }}
                      sx={{ minHeight: 44, whiteSpace: 'normal' }}
                    >
                      {t('edit')}
                    </Button>
                    <Button
                      variant="text"
                      size="small"
                      disabled={actionDisabled}
                      onClick={() => {
                        onToggleEnabled(template);
                      }}
                      sx={{ minHeight: 44, whiteSpace: 'normal' }}
                    >
                      {t(template.enabled ? 'disable' : 'enable')}
                    </Button>
                  </Stack>
                </Stack>
              </Stack>
            ))}
          </Stack>
        </Paper>
      );
    }
  }

  return (
    <Stack
      ref={panelRef}
      tabIndex={-1}
      spacing={1.5}
      sx={{ minWidth: 0, outline: 'none' }}
    >
      <Stack
        direction="row"
        sx={{
          justifyContent: { xs: 'flex-start', sm: 'flex-end' },
          minWidth: 0,
        }}
      >
        <Button
          variant="contained"
          disabled={actionDisabled || !seed}
          onClick={onStartCreate}
          sx={{ minHeight: 44, whiteSpace: 'normal' }}
        >
          {t('addTemplate')}
        </Button>
      </Stack>

      <Collapse in={isFormOpen} unmountOnExit>
        <Paper variant="outlined" sx={{ p: 2, minWidth: 0 }}>
          <Box component="form" onSubmit={onSubmitForm}>
            <Stack spacing={1.5}>
              <Typography component="h3" variant="h6">
                {t(editing ? 'edit' : 'create')}
              </Typography>
              <TextField
                inputRef={titleInputRef}
                required
                size="small"
                label={t('name')}
                value={title}
                disabled={actionDisabled || !seed}
                onChange={(event) => {
                  onTitleChange(event.target.value);
                }}
              />
              <TextField
                required
                size="small"
                label={t('amount')}
                value={amount}
                disabled={actionDisabled || !seed}
                onChange={(event) => {
                  onAmountChange(event.target.value);
                }}
                slotProps={{
                  htmlInput: {
                    inputMode: 'decimal',
                    autoComplete: 'off',
                  },
                }}
              />
              <FormControlLabel
                control={
                  <Checkbox
                    checked={enabled}
                    disabled={actionDisabled || !seed}
                    onChange={(event) => {
                      onEnabledChange(event.target.checked);
                    }}
                  />
                }
                label={t('enabled')}
              />
              <Typography variant="body2" color="text.secondary">
                {t('configOnly')}
              </Typography>
              <Stack direction="row" sx={{ flexWrap: 'wrap', gap: 1 }}>
                <Button
                  type="submit"
                  variant="contained"
                  disableFocusRipple
                  disabled={actionDisabled || !seed}
                  sx={{ minHeight: 44, whiteSpace: 'normal' }}
                >
                  {t('reviewConfig')}
                </Button>
                <Button
                  type="button"
                  variant="text"
                  disabled={disabled}
                  onClick={onCancelForm}
                  sx={{ minHeight: 44, whiteSpace: 'normal' }}
                >
                  {t('cancelEdit')}
                </Button>
              </Stack>
            </Stack>
          </Box>
        </Paper>
      </Collapse>

      {templatesListNode}

      <Divider />
      <Button
        component={Link}
        href="/history"
        prefetch={false}
        disableFocusRipple
        sx={{ minHeight: 44, alignSelf: 'flex-start', whiteSpace: 'normal' }}
      >
        {t('history')}
      </Button>
    </Stack>
  );
}
