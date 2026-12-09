import { Alert } from '@mui/material';
import { getTranslations } from 'next-intl/server';
import { ObligationsWorkspace } from '@/features/obligations/obligations-workspace';
import { parseObligationsQuery } from '@/features/obligations/presentation';
import { berlinDateFromEpochMilliseconds } from '@/shared/pure/berlin-date';
import { resolveDashboardAccount } from '../dashboard-account-boundary';
import { management } from '../management-boundary';
import { ManagementPage } from '../management-page';
import { requirePageOwner } from '../require-page-owner';
import {
  loadManagement,
  loadManagementHistory,
  proposeRelease,
} from './actions';
import {
  confirmTemplateCommand,
  loadTemplates,
  templateCommandStatus,
} from './template-actions';

export default async function ObligationsPage({
  searchParams,
}: {
  searchParams?: Promise<Record<string, unknown>>;
} = {}) {
  const owner = await requirePageOwner();
  const today = berlinDateFromEpochMilliseconds(Date.now());
  const resolvedAccount = await resolveDashboardAccount();
  if (!today.ok || resolvedAccount.kind !== 'ACCOUNT') {
    return (
      <ManagementPage kind="OBLIGATION" resolvedAccount={resolvedAccount} />
    );
  }

  const query = parseObligationsQuery((await searchParams) ?? {});
  if (!query.ok) {
    const t = await getTranslations('recurring');
    return (
      <>
        <ManagementPage kind="OBLIGATION" resolvedAccount={resolvedAccount} />
        <Alert severity="error">{t('invalidPeriod')}</Alert>
      </>
    );
  }

  const requestedPeriod = query.value.period ?? today.value.slice(0, 7);
  const preloadedList = await management.list(resolvedAccount.accountId);
  const initial = await loadTemplates(requestedPeriod);
  const scopeKey = `${owner.id}:${resolvedAccount.accountId}`;

  const activeObligations = preloadedList.ok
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

  const managementFallback = preloadedList.ok ? undefined : (
    <ManagementPage
      kind="OBLIGATION"
      resolvedAccount={resolvedAccount}
      preloadedList={preloadedList}
      embedded
    />
  );

  return (
    <ObligationsWorkspace
      key={scopeKey}
      initialTab={query.value.tab}
      initialPeriod={query.value.period}
      requestedPeriod={requestedPeriod}
      today={today.value}
      scopeKey={scopeKey}
      managementInitial={preloadedList.ok ? preloadedList.value : null}
      managementActions={{
        load: loadManagement,
        history: loadManagementHistory,
        propose: proposeRelease,
      }}
      managementFallback={managementFallback}
      templateInitial={initial}
      templateActions={{
        load: loadTemplates,
        commit: confirmTemplateCommand,
        status: templateCommandStatus,
      }}
      activeObligations={activeObligations}
    />
  );
}
