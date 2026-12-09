'use client';

import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  useTransition,
  type ReactNode,
  type SyntheticEvent,
} from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { Box, Stack, Tab, Tabs, Typography } from '@mui/material';
import type { BudgetResult } from '@/domain/budget-update/ports';
import type { ManagementList } from '@/domain/management/contracts';
import type { Period } from '@/domain/periods/period';
import type { TemplateActions } from '@/domain/recurring/ports';
import type { CanonicalValue } from '@/domain/updates/contracts';
import {
  ManagementScreen,
  type ManagementActions,
} from '@/features/management/management-screen';
import {
  TemplateScreen,
  type ActiveObligationsContext,
} from '@/features/recurring/template-screen';
import {
  obligationsHref,
  parseObligationsSearch,
  type ObligationsTab,
} from './presentation';

export function ObligationsWorkspace({
  initialTab,
  initialPeriod,
  requestedPeriod,
  today,
  scopeKey,
  managementInitial,
  managementActions,
  managementFallback,
  templateInitial,
  templateActions,
  activeObligations,
}: {
  initialTab: ObligationsTab;
  initialPeriod: Period | null;
  requestedPeriod: string;
  today: string;
  scopeKey: string;
  managementInitial: ManagementList | null;
  managementActions: ManagementActions;
  managementFallback?: ReactNode;
  templateInitial: BudgetResult<CanonicalValue>;
  templateActions: TemplateActions;
  activeObligations?: ActiveObligationsContext;
}) {
  const m = useTranslations('management');
  const tabsText = useTranslations('obligationsTabs');
  const router = useRouter();
  const baseId = useId();

  const [activeTab, setActiveTab] = useState<ObligationsTab>(initialTab);
  const [templateLocked, setTemplateLocked] = useState(false);
  const [lockedTab, setLockedTab] = useState<ObligationsTab>(initialTab);
  const [isPeriodNavigating, startPeriodTransition] = useTransition();

  const isLocked = templateLocked || isPeriodNavigating;
  const displayedTab: ObligationsTab = isLocked ? lockedTab : activeTab;

  const activeTabRef = useRef<ObligationsTab>(activeTab);
  activeTabRef.current = activeTab;

  const prevLockedRef = useRef(false);

  useEffect(() => {
    if (typeof window !== 'undefined' && window.location.pathname === '/obligations') {
      const params = new URLSearchParams(window.location.search);
      if (params.has('tab')) {
        const parsed = parseObligationsSearch(window.location.search);
        if (parsed.ok) {
          setActiveTab(parsed.value.tab);
          return;
        }
      }
    }
    setActiveTab(initialTab);
  }, [initialTab, initialPeriod]);

  const initialMountRef = useRef({ initialTab, initialPeriod });

  useEffect(() => {
    if (typeof window === 'undefined') {
      return;
    }
    const { initialTab: mountTab, initialPeriod: mountPeriod } =
      initialMountRef.current;
    const params = new URLSearchParams(window.location.search);
    if (
      mountTab === 'obligations' &&
      !params.has('tab') &&
      window.location.hash === '#monthly-offers'
    ) {
      setActiveTab('to-add');
      window.history.replaceState(
        null,
        '',
        obligationsHref('to-add', mountPeriod),
      );
    }
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') {
      return;
    }
    const handlePopState = () => {
      const parsed = parseObligationsSearch(window.location.search);
      if (parsed.ok) {
        setActiveTab(parsed.value.tab);
      }
    };
    window.addEventListener('popstate', handlePopState);
    return () => {
      window.removeEventListener('popstate', handlePopState);
    };
  }, []);

  useEffect(() => {
    const wasLocked = prevLockedRef.current;
    prevLockedRef.current = isLocked;
    if (wasLocked && !isLocked && typeof window !== 'undefined') {
      const parsed = parseObligationsSearch(window.location.search);
      if (parsed.ok) {
        setActiveTab(parsed.value.tab);
      }
    }
  }, [isLocked]);

  const handleTemplateLockChange = useCallback((nextLocked: boolean) => {
    setTemplateLocked((previous) => {
      if (nextLocked && !previous) {
        setLockedTab(activeTabRef.current);
      }
      return nextLocked;
    });
  }, []);

  const selectTab = useCallback(
    (nextTab: ObligationsTab) => {
      if (isLocked || nextTab === activeTabRef.current) {
        return;
      }
      setActiveTab(nextTab);
      if (typeof window !== 'undefined') {
        window.history.pushState(
          null,
          '',
          obligationsHref(nextTab, initialPeriod),
        );
      }
    },
    [initialPeriod, isLocked],
  );

  function handleTabChange(_event: SyntheticEvent, nextTab: ObligationsTab) {
    selectTab(nextTab);
  }

  const handleNavigatePeriod = useCallback(
    (nextPeriod: string | null) => {
      if (isLocked) {
        return;
      }
      setLockedTab('to-add');
      startPeriodTransition(() => {
        router.push(obligationsHref('to-add', nextPeriod));
      });
    },
    [isLocked, router],
  );

  const obligationsTabId = `${baseId}-tab-obligations`;
  const obligationsPanelId = `${baseId}-panel-obligations`;
  const toAddTabId = `${baseId}-tab-to-add`;
  const toAddPanelId = `${baseId}-panel-to-add`;
  const templatesTabId = `${baseId}-tab-templates`;
  const templatesPanelId = `${baseId}-panel-templates`;

  const templatePanelMode =
    displayedTab === 'obligations' ? 'hidden' : displayedTab;

  return (
    <Stack spacing={1} sx={{ minWidth: 0 }}>
      <Typography component="h1" variant="h1">
        {m('obligations')}
      </Typography>

      <Tabs
        value={displayedTab}
        onChange={handleTabChange}
        aria-label={m('obligations')}
        variant="scrollable"
        scrollButtons={false}
        sx={{
          borderBottom: 1,
          borderColor: 'divider',
          minHeight: 44,
          '& .MuiTab-root': {
            minHeight: 44,
            minWidth: 0,
            px: { xs: 0.625, sm: 2 },
            py: 1,
            fontSize: { xs: '0.75rem', sm: '0.9375rem' },
            textTransform: 'none',
            fontWeight: 600,
          },
        }}
      >
        <Tab
          id={obligationsTabId}
          aria-controls={obligationsPanelId}
          value="obligations"
          label={tabsText('obligations')}
          disabled={isLocked && displayedTab !== 'obligations'}
        />
        <Tab
          id={toAddTabId}
          aria-controls={toAddPanelId}
          value="to-add"
          label={tabsText('toAdd')}
          disabled={isLocked && displayedTab !== 'to-add'}
        />
        <Tab
          id={templatesTabId}
          aria-controls={templatesPanelId}
          value="templates"
          label={tabsText('templates')}
          disabled={isLocked && displayedTab !== 'templates'}
        />
      </Tabs>

      <Box
        role="tabpanel"
        id={obligationsPanelId}
        aria-labelledby={obligationsTabId}
        hidden={displayedTab !== 'obligations'}
        sx={{ minWidth: 0 }}
      >
        {managementInitial ? (
          <ManagementScreen
            key={scopeKey}
            initial={managementInitial}
            kind="OBLIGATION"
            actions={managementActions}
            showHeading={false}
            isActive={displayedTab === 'obligations'}
          />
        ) : (
          managementFallback
        )}
      </Box>

      <TemplateScreen
        key={scopeKey}
        today={today}
        initial={templateInitial}
        actions={templateActions}
        activeObligations={activeObligations}
        scopeKey={scopeKey}
        activePanel={templatePanelMode}
        targetPeriod={requestedPeriod}
        isPeriodNavigating={isPeriodNavigating}
        onNavigatePeriod={handleNavigatePeriod}
        onSelectTab={selectTab}
        onLockChange={handleTemplateLockChange}
        toAddPanelId={toAddPanelId}
        toAddTabId={toAddTabId}
        templatesPanelId={templatesPanelId}
        templatesTabId={templatesTabId}
      />
    </Stack>
  );
}
