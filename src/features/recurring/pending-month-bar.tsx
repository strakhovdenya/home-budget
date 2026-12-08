'use client';

import { useId, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import {
  Box,
  Button,
  Collapse,
  FormControl,
  IconButton,
  InputLabel,
  Paper,
  Select,
  Stack,
  SvgIcon,
  TextField,
  Typography,
} from '@mui/material';
import { adjacentPeriod, formatMonth } from '@/features/dashboard/presentation';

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

export function PendingMonthBar({
  period,
  today,
  disabled,
  isNavigating,
  onNavigatePeriod,
  onReload,
}: {
  period: string;
  today: string;
  disabled: boolean;
  isNavigating: boolean;
  onNavigatePeriod: (nextPeriod: string | null) => void;
  onReload: () => void;
}) {
  const t = useTranslations('recurring');
  const nav = useTranslations('periodNavigation');
  const locale = useLocale();
  const id = useId();
  const pickerId = `${id}-picker`;

  const [pickerOpen, setPickerOpen] = useState(false);
  const [month, setMonth] = useState(period.slice(5));
  const [year, setYear] = useState(period.slice(0, 4));

  const currentPeriod = today.slice(0, 7);
  const previousPeriod = adjacentPeriod(period, -1);
  const nextPeriod = adjacentPeriod(period, 1);
  const controlsDisabled = disabled || isNavigating;
  const formattedPeriod = formatMonth(period, locale);

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (controlsDisabled) {
      return;
    }
    if (!/^[0-9]{1,4}$/.test(year)) {
      return;
    }
    const numericYear = Number(year);
    if (numericYear < 1 || numericYear > 9999) {
      return;
    }
    const targetPeriod = `${year.padStart(4, '0')}-${month}`;
    onNavigatePeriod(targetPeriod);
  }

  return (
    <Paper
      component="nav"
      aria-label={nav('label')}
      aria-busy={isNavigating}
      variant="outlined"
      sx={{ p: { xs: 1, sm: 1.5 }, minWidth: 0 }}
    >
      <Stack spacing={1} sx={{ minWidth: 0 }}>
        <Stack
          direction={{ xs: 'column', sm: 'row' }}
          spacing={1}
          sx={{
            alignItems: { xs: 'stretch', sm: 'center' },
            justifyContent: 'space-between',
            minWidth: 0,
          }}
        >
          <Stack
            direction="row"
            spacing={0.5}
            sx={{
              alignItems: 'center',
              justifyContent: { xs: 'space-between', sm: 'flex-start' },
              minWidth: 0,
            }}
          >
            <IconButton
              disabled={controlsDisabled || !previousPeriod}
              aria-label={
                previousPeriod
                  ? nav('previous', { month: formatMonth(previousPeriod, locale) })
                  : nav('lowerBoundary')
              }
              onClick={() => {
                if (previousPeriod) {
                  onNavigatePeriod(previousPeriod);
                }
              }}
              sx={{ minWidth: 44, minHeight: 44, flexShrink: 0 }}
            >
              <Box component="span" aria-hidden="true">
                ←
              </Box>
            </IconButton>

            <Typography
              variant="subtitle1"
              sx={{
                fontWeight: 600,
                textAlign: 'center',
                overflowWrap: 'anywhere',
                minWidth: 0,
                px: 0.5,
              }}
            >
              {t('periodContext', { month: formattedPeriod })}
            </Typography>

            <IconButton
              disabled={controlsDisabled || !nextPeriod}
              aria-label={
                nextPeriod
                  ? nav('next', { month: formatMonth(nextPeriod, locale) })
                  : nav('upperBoundary')
              }
              onClick={() => {
                if (nextPeriod) {
                  onNavigatePeriod(nextPeriod);
                }
              }}
              sx={{ minWidth: 44, minHeight: 44, flexShrink: 0 }}
            >
              <Box component="span" aria-hidden="true">
                →
              </Box>
            </IconButton>
          </Stack>

          <Stack
            direction="row"
            sx={{
              flexWrap: 'wrap',
              gap: 1,
              alignItems: 'center',
              minWidth: 0,
            }}
          >
            <Button
              variant="outlined"
              size="small"
              disabled={controlsDisabled}
              aria-expanded={pickerOpen}
              aria-controls={pickerId}
              endIcon={<ChevronIcon expanded={pickerOpen} />}
              onClick={() => {
                setPickerOpen((open) => !open);
              }}
              sx={{ minHeight: 44, whiteSpace: 'normal' }}
            >
              {nav('pickMonth')}
            </Button>

            <Button
              variant="outlined"
              size="small"
              disabled={controlsDisabled}
              onClick={onReload}
              sx={{ minHeight: 44, whiteSpace: 'normal' }}
            >
              {t('load')}
            </Button>

            {period !== currentPeriod ? (
              <Button
                variant="text"
                size="small"
                disabled={controlsDisabled}
                onClick={() => {
                  onNavigatePeriod(null);
                }}
                sx={{ minHeight: 44, whiteSpace: 'normal' }}
              >
                {nav('current')}
              </Button>
            ) : null}
          </Stack>
        </Stack>

        <Collapse in={pickerOpen} unmountOnExit>
          <Stack
            id={pickerId}
            component="form"
            direction={{ xs: 'column', sm: 'row' }}
            spacing={1.5}
            onSubmit={handleSubmit}
            sx={{ pt: 0.5, alignItems: { sm: 'center' } }}
          >
            <FormControl size="small" sx={{ minWidth: { sm: 180 } }} disabled={controlsDisabled}>
              <InputLabel htmlFor={`${id}-month`}>{nav('month')}</InputLabel>
              <Select
                native
                id={`${id}-month`}
                label={nav('month')}
                value={month}
                onChange={(event) => {
                  setMonth(event.target.value);
                }}
              >
                {Array.from({ length: 12 }, (_, index) => String(index + 1).padStart(2, '0')).map(
                  (monthOption) => (
                    <option key={monthOption} value={monthOption}>
                      {new Intl.DateTimeFormat(locale, {
                        month: 'long',
                        timeZone: 'Europe/Berlin',
                      }).format(new Date(`2000-${monthOption}-01T12:00:00Z`))}
                    </option>
                  ),
                )}
              </Select>
            </FormControl>

            <TextField
              id={`${id}-year`}
              label={nav('year')}
              size="small"
              type="number"
              value={year}
              onChange={(event) => {
                setYear(event.target.value);
              }}
              required
              disabled={controlsDisabled}
              slotProps={{
                htmlInput: {
                  min: 1,
                  max: 9999,
                  step: 1,
                  inputMode: 'numeric',
                  style: { minHeight: 44, boxSizing: 'border-box' },
                },
              }}
              sx={{ width: { sm: 120 } }}
            />

            <Button
              type="submit"
              variant="outlined"
              disabled={controlsDisabled}
              sx={{ minHeight: 44, whiteSpace: 'normal' }}
            >
              {nav('show')}
            </Button>
          </Stack>
        </Collapse>

        {isNavigating ? (
          <Typography role="status" variant="body2" color="text.secondary">
            {nav('loading')}
          </Typography>
        ) : null}
      </Stack>
    </Paper>
  );
}
