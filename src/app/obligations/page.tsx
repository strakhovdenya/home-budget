import { ManagementPage } from '../management-page';
import { requirePageOwner } from '../require-page-owner';
import { resolveDashboardAccount } from '../dashboard-account-boundary';
import { management } from '../management-boundary';
import { TemplateScreen } from '@/features/recurring/template-screen';
import { berlinDateFromEpochMilliseconds } from '@/shared/pure/berlin-date';
import { parseDashboardQuery } from '@/features/dashboard/presentation';
import { Alert } from '@mui/material';
import { getTranslations } from 'next-intl/server';
import { loadTemplates, confirmTemplateCommand, templateCommandStatus } from './template-actions';

export default async function ObligationsPage({ searchParams }: { searchParams?: Promise<Record<string, unknown>> } = {}) {
  const owner = await requirePageOwner();
  const today = berlinDateFromEpochMilliseconds(Date.now());
  const resolvedAccount = await resolveDashboardAccount();
  if (!today.ok) {
    return <ManagementPage kind="OBLIGATION" resolvedAccount={resolvedAccount} />;
  }
  const query = parseDashboardQuery((await searchParams) ?? {});
  if (!query.ok) {
    const t = await getTranslations('recurring');
    return (
      <>
        <ManagementPage kind="OBLIGATION" resolvedAccount={resolvedAccount} />
        <Alert severity="error">{t('invalidPeriod')}</Alert>
      </>
    );
  }
  const preloadedList = resolvedAccount.kind === 'ACCOUNT'
    ? await management.list(resolvedAccount.accountId)
    : undefined;
  const initial = await loadTemplates(query.value ?? today.value.slice(0, 7));
  const activeObligations = preloadedList?.ok
    ? {
        scopeKey: preloadedList.value.scopeKey,
        revision: preloadedList.value.revision,
        items: preloadedList.value.obligations
          .filter((obligation) => obligation.status === 'UNPAID')
          .map((obligation) => ({
            obligationId: obligation.identityId,
            title: obligation.title,
            originPeriod: obligation.originPeriod,
            fundingPeriod: obligation.fundingPeriod,
            outstanding: obligation.outstanding,
          })),
      }
    : undefined;
  const scopeKey = resolvedAccount.kind === 'ACCOUNT'
    ? `${owner.id}:${resolvedAccount.accountId}`
    : undefined;
  return (
    <>
      <ManagementPage
        kind="OBLIGATION"
        resolvedAccount={resolvedAccount}
        preloadedList={preloadedList}
      />
      <TemplateScreen
        key={owner.id}
        today={today.value}
        initial={initial}
        activeObligations={activeObligations}
        scopeKey={scopeKey}
        actions={{ load: loadTemplates, commit: confirmTemplateCommand, status: templateCommandStatus }}
      />
    </>
  );
}
