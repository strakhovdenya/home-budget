// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { NextIntlClientProvider } from 'next-intl';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Page } from '@/domain/analytics/contracts';
import type { StatementDocument } from '@/domain/statements/contracts';
import { AnalyticsScreen } from '@/features/analytics/analytics-screen';
import type { StatementsTabActions } from '@/features/statements/statements-tab';
import ruMessages from '@/shared/i18n/messages/ru.json';
import deMessages from '@/shared/i18n/messages/de.json';
import enMessages from '@/shared/i18n/messages/en.json';

afterEach(cleanup);

function makeAnalyticsPage(): Page {
  const basis = {
    schemaVersion: 1 as const,
    accountId: '11111111-1111-4111-8111-111111111111',
    indexAnchor: '22222222-2222-4222-8222-222222222222',
    indexCut: '5',
    stateAnchor: '33333333-3333-4333-8333-333333333333',
    stateCut: '5',
    dayH: '2026-12-20',
    today: '2026-12-20',
    capturedAt: '2026-12-20T12:00:00.000000Z',
    report: null,
  };
  const check = {
    id: '44444444-4444-4444-8444-444444444444',
    logicalFactId: '55555555-5555-4555-8555-555555555555',
    positionId: '66666666-6666-4666-8666-666666666666',
    observedDate: '2026-12-18',
    observedAt: null,
    balance: '100000',
  };
  return {
    schemaVersion: 1,
    view: 'CHECKPOINTS',
    basis,
    completeness: 'COMPLETE',
    lastCheck: check,
    endBalance: null,
    query: {
      schemaVersion: 1,
      view: 'CHECKPOINTS',
      basis,
      filters: {
        from: '2026-10-01',
        to: '2026-12-20',
        origin: null,
        funding: null,
      },
      cursor: null,
      compare: null,
    },
    next: null,
    count: 1,
    checks: [check],
    comparison: null,
  };
}

function makeDoc(overrides: Partial<StatementDocument> = {}): StatementDocument {
  return {
    id: '33333333-3333-4333-8333-333333333333',
    statementPeriod: '2026-10',
    status: 'ACTIVE',
    originalFilename: 'bank-statement-october-2026.pdf',
    mimeType: 'application/pdf',
    byteSize: 2048,
    sha256Hex: 'a'.repeat(64),
    createdAt: '2026-12-20T10:00:00.000Z',
    uploadedAt: '2026-12-20T10:00:01.000Z',
    ...overrides,
  };
}

function renderWithLocale(
  locale: 'ru' | 'de' | 'en',
  ui: React.ReactElement,
) {
  const messages =
    locale === 'ru' ? ruMessages : locale === 'de' ? deMessages : enMessages;
  return render(
    <NextIntlClientProvider locale={locale} messages={messages}>
      {ui}
    </NextIntlClientProvider>,
  );
}

describe('HB-025 P3 Statements Tab UI & Analytics Isolation (S12, S13, S17, S18)', () => {
  it('S12 & S17: lazily loads statements on first open, preserves financial state on return with 0 extra financial requests', async () => {
    const user = userEvent.setup();
    const open = vi.fn().mockResolvedValue({ ok: true, value: makeAnalyticsPage() });
    const read = vi.fn().mockResolvedValue({ ok: true, value: makeAnalyticsPage() });
    const choices = vi.fn().mockResolvedValue({ ok: true, value: { items: [], nextBeforeSeq: null } });

    const doc = makeDoc();
    const list = vi.fn().mockResolvedValue({
      ok: true,
      value: { items: [doc], nextCursor: null },
    });
    const remove = vi.fn().mockResolvedValue({
      ok: true,
      value: { documentId: doc.id, deletedAt: '2026-12-20T12:00:00.000Z', blobDeleted: true },
    });

    renderWithLocale(
      'ru',
      <AnalyticsScreen
        actions={{ open, read, choices }}
        statementsActions={{ list, remove }}
      />,
    );

    await waitFor(() => expect(open).toHaveBeenCalledTimes(1));

    // Before clicking Statements tab, list must NOT be called (lazy loading)
    expect(list).toHaveBeenCalledTimes(0);

    // Change a filter date on Balances tab to verify state preservation across tab switch
    const fromInput = await screen.findByLabelText('С');
    await user.clear(fromInput);
    await user.type(fromInput, '2026-09-01');
    expect((fromInput as HTMLInputElement).value).toBe('2026-09-01');

    // Switch to Statements tab
    const statementsTab = screen.getByRole('tab', { name: 'Выписки' });
    await user.click(statementsTab);

    await waitFor(() => expect(list).toHaveBeenCalledTimes(1));
    expect(await screen.findByText('bank-statement-october-2026.pdf')).toBeTruthy();

    // Verify Open link targets new tab safely and Download link uses attachment disposition
    const openLink = screen.getByRole('link', { name: 'Открыть' });
    expect(openLink.getAttribute('href')).toBe(`/api/statements/${doc.id}/file?disposition=inline`);
    expect(openLink.getAttribute('target')).toBe('_blank');
    expect(openLink.getAttribute('rel')).toBe('noopener noreferrer');

    const downloadLink = screen.getByRole('link', { name: 'Скачать' });
    expect(downloadLink.getAttribute('href')).toBe(`/api/statements/${doc.id}/file?disposition=attachment`);

    // Return to Balances tab -> 0 extra open/read calls and filter value still preserved!
    const balancesTab = screen.getByRole('tab', { name: 'Остатки' });
    await user.click(balancesTab);

    expect(open).toHaveBeenCalledTimes(1);
    expect(read).toHaveBeenCalledTimes(0);
    const fromInputAfter = screen.getByLabelText('С');
    expect((fromInputAfter as HTMLInputElement).value).toBe('2026-09-01');
  });

  it('S18: Statements tab stays enabled and usable when financial openAnalytics fails', async () => {
    const user = userEvent.setup();
    const open = vi.fn().mockResolvedValue({ ok: false, code: 'STORAGE_ERROR' });
    const read = vi.fn();
    const choices = vi.fn();

    const doc = makeDoc();
    const list = vi.fn().mockResolvedValue({
      ok: true,
      value: { items: [doc], nextCursor: null },
    });
    const remove = vi.fn().mockResolvedValue({
      ok: true,
      value: { documentId: doc.id, deletedAt: '2026-12-20T12:00:00.000Z', blobDeleted: true },
    });

    renderWithLocale(
      'en',
      <AnalyticsScreen
        actions={{ open, read, choices }}
        statementsActions={{ list, remove }}
      />,
    );

    // Financial error alert is shown
    expect(await screen.findByRole('button', { name: 'Retry read' })).toBeTruthy();

    // Statements tab is NOT disabled despite financial error
    const statementsTab = screen.getByRole('tab', { name: 'Statements' });
    expect((statementsTab as HTMLButtonElement).disabled).toBe(false);

    await user.click(statementsTab);
    expect(await screen.findByText('bank-statement-october-2026.pdf')).toBeTruthy();

    // Delete flow with confirmation dialog works independently of financial error
    await user.click(screen.getByRole('button', { name: 'Delete' }));
    expect(await screen.findByText('Delete statement from archive?')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Delete file' }));

    await waitFor(() => expect(remove).toHaveBeenCalledTimes(1));
    await waitFor(() =>
      expect(screen.queryByRole('dialog')).toBeNull(),
    );
    await waitFor(() =>
      expect(screen.queryByText('bank-statement-october-2026.pdf')).toBeNull(),
    );

    // Return to Balances tab: financial error & retry button remain intact
    await user.click(screen.getByRole('tab', { name: 'Balances' }));
    expect(screen.getByRole('button', { name: 'Retry read' })).toBeTruthy();
  });

  it('S13: renders German localization, upload duplicate handling, and retry flow', async () => {
    const user = userEvent.setup();
    const open = vi.fn().mockResolvedValue({ ok: true, value: makeAnalyticsPage() });
    const read = vi.fn();
    const choices = vi.fn();
    const list = vi.fn().mockResolvedValue({
      ok: true,
      value: { items: [], nextCursor: null },
    });
    const upload: NonNullable<StatementsTabActions['upload']> = vi
      .fn()
      .mockResolvedValueOnce({
        ok: false,
        code: 'DUPLICATE_STATEMENT',
        existingStatementPeriod: '2026-10',
      })
      .mockResolvedValueOnce({
        ok: true,
        document: makeDoc(),
        created: true,
      });

    renderWithLocale(
      'de',
      <AnalyticsScreen
        actions={{ open, read, choices }}
        statementsActions={{ list, remove: vi.fn(), upload }}
      />,
    );

    await user.click(screen.getByRole('tab', { name: 'Kontoauszüge' }));
    expect(await screen.findByText('Archiv der Kontoauszüge (PDF)')).toBeTruthy();

    const fileInput = document.getElementById('statement-pdf-input') as HTMLInputElement;
    const pdfFile = new File(['%PDF-1.4\n%%EOF'], 'auszug-oktober.pdf', {
      type: 'application/pdf',
    });
    await user.upload(fileInput, pdfFile);

    await user.click(screen.getByRole('button', { name: 'Auszug hochladen' }));
    expect(await screen.findByText(/bereits im Archiv gespeichert/i)).toBeTruthy();

    // Retry button succeeds
    await user.click(screen.getByRole('button', { name: 'Wiederholen' }));
    await waitFor(() => expect(upload).toHaveBeenCalledTimes(2));
    expect(await screen.findByText('Kontoauszug im Archiv gespeichert.')).toBeTruthy();
  });
});
