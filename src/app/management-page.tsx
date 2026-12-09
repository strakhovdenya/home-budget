import { Alert, Typography } from '@mui/material';
import { getTranslations } from 'next-intl/server';
import { requirePageOwner } from './require-page-owner';
import { resolveDashboardAccount, type DashboardAccount } from './dashboard-account-boundary';
import { management } from './management-boundary';
import { ManagementScreen } from '@/features/management/management-screen';
import { RetryManagementLoad } from '@/features/management/retry-load';
import type { ManagementKind, ManagementList } from '@/domain/management/contracts';
import type { ProjectionResult } from '@/domain/forecast/contracts';
import { loadManagement, loadManagementHistory, proposeRelease } from './obligations/actions';
export async function ManagementPage({
  kind,
  resolvedAccount,
  preloadedList,
  embedded = false,
}: {
  kind: ManagementKind;
  resolvedAccount?: DashboardAccount;
  preloadedList?: ProjectionResult<ManagementList>;
  embedded?: boolean;
}) {
  await requirePageOwner();
  const a = resolvedAccount ?? (await resolveDashboardAccount());
  const t = await getTranslations('dashboard');
  const m = await getTranslations('management');
  const heading = embedded ? null : (
    <Typography component="h1" variant="h1">
      {m(kind === 'OBLIGATION' ? 'obligations' : 'savings')}
    </Typography>
  );
  if (a.kind !== 'ACCOUNT') {
    return <>{heading}<Alert severity="info">{t(`state.${a.kind}`)}</Alert></>;
  }
  const result = preloadedList ?? (await management.list(a.accountId));
  if (!result.ok) {
    return <>{heading}<Alert severity="error">{m('error')}<RetryManagementLoad /></Alert></>;
  }
  return <ManagementScreen key={result.value.scopeKey} initial={result.value} kind={kind} actions={{ load: loadManagement, history: loadManagementHistory, propose: proposeRelease }} />;
}
