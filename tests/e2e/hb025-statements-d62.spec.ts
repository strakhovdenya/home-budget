import { test, expect, type BrowserContext, type Page } from '@playwright/test';
import { createHash } from 'node:crypto';
import { mkdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { encode } from 'next-auth/jwt';

const BASE_URL = process.env.HB25_QA_BASE_URL ?? 'http://127.0.0.1:3099';
const SCREENSHOT_DIR = process.env.HB25_QA_SCREENSHOT_DIR ?? '';
const AUTH_SECRET = process.env.AUTH_SECRET ?? '';
const OWNER_ID = process.env.HB25_QA_OWNER_ID ?? '';
const OWNER_EMAIL = process.env.ALLOWED_GOOGLE_EMAIL ?? 'owner@example.test';
const OWNER_SUBJECT = 'hb025-synthetic-owner';
const SESSION_COOKIE_NAME = 'authjs.session-token';

/**
 * Generates a structurally valid PDF 1.4 document with Catalog, Pages, Page,
 * Helvetica Font, Content Stream, exact byte-offset xref table, trailer, and %%EOF.
 * Contains strictly synthetic non-personal text only.
 */
function makeValidSyntheticPdfBuffer(label: string): Buffer {
  const safeLabel = label.replace(/[()\\]/g, '_');
  const streamText = `BT /F1 14 Tf 72 720 Td (HB-025 Synthetic Statement: ${safeLabel}) Tj ET`;
  const objects = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n',
    '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>\nendobj\n',
    `4 0 obj\n<< /Length ${Buffer.byteLength(streamText, 'ascii')} >>\nstream\n${streamText}\nendstream\nendobj\n`,
    '5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n',
  ];

  const parts: string[] = ['%PDF-1.4\n'];
  const offsets: number[] = [0];
  let byteOffset = Buffer.byteLength(parts[0], 'ascii');

  for (const obj of objects) {
    offsets.push(byteOffset);
    parts.push(obj);
    byteOffset += Buffer.byteLength(obj, 'ascii');
  }

  const xrefOffset = byteOffset;
  parts.push(`xref\n0 ${offsets.length}\n`);
  parts.push('0000000000 65535 f \n');
  for (let i = 1; i < offsets.length; i += 1) {
    parts.push(`${String(offsets[i]).padStart(10, '0')} 00000 n \n`);
  }
  parts.push(
    `trailer\n<< /Size ${offsets.length} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`,
  );

  return Buffer.from(parts.join(''), 'ascii');
}

function sha256Hex(bytes: Buffer | Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex');
}

async function setAuthAndPrefs(context: BrowserContext, locale: 'ru' | 'de' | 'en') {
  const token = await encode({
    secret: AUTH_SECRET,
    salt: SESSION_COOKIE_NAME,
    maxAge: 600,
    token: {
      sub: OWNER_ID,
      googleSubject: OWNER_SUBJECT,
      email: OWNER_EMAIL,
    },
  });

  await context.clearCookies();
  await context.addCookies([
    {
      name: SESSION_COOKIE_NAME,
      value: token,
      domain: '127.0.0.1',
      path: '/',
      httpOnly: true,
      sameSite: 'Lax',
      secure: false,
    },
    {
      name: 'home-budget-locale',
      value: locale,
      domain: '127.0.0.1',
      path: '/',
      sameSite: 'Lax',
    },
  ]);
}

async function applyTheme(page: Page, theme: 'light' | 'dark') {
  await page.addInitScript((selectedTheme) => {
    window.localStorage.setItem('home-budget-theme', selectedTheme);
  }, theme);
}

async function assertNoHorizontalOverflowOrButtonClip(page: Page) {
  const metrics = await page.evaluate(() => {
    const doc = document.documentElement;
    const overflow = doc.scrollWidth > window.innerWidth + 1;
    const panel = document.getElementById('analytics-statements-panel');
    const clippedControls: string[] = [];
    if (panel) {
      const controls = panel.querySelectorAll('button, a');
      for (const el of controls) {
        const rect = el.getBoundingClientRect();
        if (rect.width === 0 || rect.height === 0) continue;
        if (rect.right > window.innerWidth + 2 || rect.left < -2) {
          clippedControls.push((el.textContent ?? '').trim());
        }
      }
    }
    return {
      scrollWidth: doc.scrollWidth,
      innerWidth: window.innerWidth,
      overflow,
      clippedControls,
    };
  });

  expect(metrics.overflow, `Horizontal overflow: ${JSON.stringify(metrics)}`).toBe(false);
  expect(metrics.clippedControls, `Clipped controls: ${JSON.stringify(metrics)}`).toEqual([]);
}

const ARCHIVE_FIXTURES = [
  {
    period: '2026-10',
    filename: 'bank-statement-october-2026-very-long-synthetic-filename-for-wrap-check.pdf',
    label: '2026-10-october-long-name',
  },
  {
    period: '2026-11',
    filename: 'statement-nov-2026.pdf',
    label: '2026-11-november',
  },
  {
    period: '2026-09',
    filename: 'statement-sep-2026.pdf',
    label: '2026-09-september',
  },
] as const;

test.describe.serial('HB25-S13 D62 Practical Browser UI QA (3 structurally valid PDFs)', () => {
  test('Desktop 1280x900 RU light: upload 3 valid PDFs, duplicate error, actual new-tab open & browser download, headers, tab state', async ({
    browser,
  }) => {
    const context = await browser.newContext({
      viewport: { width: 1280, height: 900 },
      acceptDownloads: true,
      colorScheme: 'light',
    });
    await setAuthAndPrefs(context, 'ru');
    const page = await context.newPage();
    await applyTheme(page, 'light');

    await page.goto(`${BASE_URL}/analytics`, { waitUntil: 'networkidle' });

    const statementsTab = page.getByRole('tab', { name: 'Выписки' });
    await expect(statementsTab).toBeVisible();
    await statementsTab.click();
    await expect(page.getByText('Архив банковских выписок (PDF)')).toBeVisible();

    // Upload 3 structurally valid synthetic PDFs (including one very long filename)
    const periodInput = page.getByLabel('Месяц выписки');
    const uploadedBuffers = new Map<string, Buffer>();

    for (const fixture of ARCHIVE_FIXTURES) {
      const pdfBuffer = makeValidSyntheticPdfBuffer(fixture.label);
      uploadedBuffers.set(fixture.filename, pdfBuffer);

      await periodInput.fill(fixture.period);
      await page.locator('#statement-pdf-input').setInputFiles({
        name: fixture.filename,
        mimeType: 'application/pdf',
        buffer: pdfBuffer,
      });
      await page.getByRole('button', { name: 'Загрузить выписку' }).click();
      await expect(page.getByText('Выписка добавлена в архив.')).toBeVisible();
      await expect(page.getByText(fixture.filename)).toBeVisible();
    }

    await assertNoHorizontalOverflowOrButtonClip(page);

    if (SCREENSHOT_DIR) {
      await mkdir(SCREENSHOT_DIR, { recursive: true });
      await page.screenshot({
        path: join(SCREENSHOT_DIR, 'hb25-s13-desktop-ru-light.png'),
        fullPage: true,
      });
    }

    // Duplicate upload attempt -> localized duplicate alert
    const dupBuffer = uploadedBuffers.get(ARCHIVE_FIXTURES[0].filename)!;
    await page.locator('#statement-pdf-input').setInputFiles({
      name: 'duplicate-copy.pdf',
      mimeType: 'application/pdf',
      buffer: dupBuffer,
    });
    await page.getByRole('button', { name: 'Загрузить выписку' }).click();
    await expect(page.getByText(/Этот PDF уже сохранён в архиве/)).toBeVisible();

    // Target the first statement card (sorted by period DESC -> 2026-11 is first, or locate by long filename)
    const longCard = page
      .locator('#analytics-statements-panel .MuiCard-root')
      .filter({ hasText: ARCHIVE_FIXTURES[0].filename });
    await expect(longCard).toBeVisible();

    // 1. Actually click "Открыть" (target="_blank") and verify the new browser tab loads the PDF with security headers
    const openLink = longCard.getByRole('link', { name: 'Открыть' });
    const openHref = await openLink.getAttribute('href');
    expect(openHref).toMatch(/^\/api\/statements\/[0-9a-f-]+\/file\?disposition=inline$/);
    await expect(openLink).toHaveAttribute('target', '_blank');
    await expect(openLink).toHaveAttribute('rel', 'noopener noreferrer');

    const popupPromise = context.waitForEvent('page');
    const popupResponsePromise = context.waitForEvent('response', (res) =>
      res.url().includes('/api/statements/') && res.url().includes('disposition=inline'),
    );
    await openLink.click();
    const [popup, popupResponse] = await Promise.all([popupPromise, popupResponsePromise]);
    await popup.waitForLoadState('domcontentloaded');

    expect(popupResponse.status()).toBe(200);
    expect(popupResponse.headers()['content-type']).toBe('application/pdf');
    expect(popupResponse.headers()['x-content-type-options']).toBe('nosniff');
    expect(popupResponse.headers()['cache-control']).toBe('private, no-store');
    expect(popupResponse.headers()['x-frame-options']).toBe('DENY');
    expect(popupResponse.headers()['referrer-policy']).toBe('no-referrer');
    expect(popupResponse.headers()['content-disposition']).toMatch(/^inline; filename="/);
    // Note: Chromium's internal PDF viewer may rewrite CSP on PDF document navigations;
    // verify the raw HTTP response header from the server directly as well.
    const rawInlineHeaders = (await context.request.get(`${BASE_URL}${openHref}`)).headers();
    expect(rawInlineHeaders['content-security-policy']).toBe(
      "default-src 'none'; frame-ancestors 'none'; form-action 'none'",
    );
    expect(rawInlineHeaders['referrer-policy']).toBe('no-referrer');
    expect(rawInlineHeaders['x-frame-options']).toBe('DENY');
    expect(rawInlineHeaders['x-content-type-options']).toBe('nosniff');
    expect(rawInlineHeaders['cache-control']).toBe('private, no-store');
    expect(popup.url()).toContain(openHref!);
    await popup.close();

    // 2. Actually click "Скачать" and verify browser download event + exact SHA-256 of downloaded bytes
    const downloadLink = longCard.getByRole('link', { name: 'Скачать' });
    const downloadHref = await downloadLink.getAttribute('href');
    expect(downloadHref).toMatch(/^\/api\/statements\/[0-9a-f-]+\/file\?disposition=attachment$/);

    const downloadPromise = page.waitForEvent('download');
    await downloadLink.click();
    const download = await downloadPromise;

    expect(download.suggestedFilename()).toContain('.pdf');

    const downloadPath = await download.path();
    expect(downloadPath).toBeTruthy();
    const downloadedBytes = await readFile(downloadPath!);
    expect(sha256Hex(downloadedBytes)).toBe(sha256Hex(dupBuffer));
    expect(downloadedBytes.subarray(0, 8).toString('ascii')).toBe('%PDF-1.4');
    expect(downloadedBytes.toString('ascii')).toContain('%%EOF');

    const rawAttachmentHeaders = (await context.request.get(`${BASE_URL}${downloadHref}`)).headers();
    expect(rawAttachmentHeaders['content-disposition']).toMatch(/^attachment; filename="/);
    expect(rawAttachmentHeaders['content-type']).toBe('application/pdf');
    expect(rawAttachmentHeaders['x-content-type-options']).toBe('nosniff');
    expect(rawAttachmentHeaders['cache-control']).toBe('private, no-store');
    expect(rawAttachmentHeaders['x-frame-options']).toBe('DENY');
    expect(rawAttachmentHeaders['referrer-policy']).toBe('no-referrer');

    // Switch back to Balances tab cleanly
    await page.getByRole('tab', { name: 'Остатки' }).click();
    await expect(page.getByRole('tab', { name: 'Остатки' })).toHaveAttribute('aria-selected', 'true');

    await context.close();
  });

  test('Populated 3-PDF archive matrix: Desktop 1280x900 & Mobile 320x640, RU/DE/EN, light/dark, delete confirmation', async ({
    browser,
  }) => {
    const matrix: {
      readonly viewport: { readonly width: number; readonly height: number };
      readonly isMobile: boolean;
      readonly locale: 'ru' | 'de' | 'en';
      readonly theme: 'light' | 'dark';
      readonly tabName: string;
      readonly heading: string;
      readonly shot: string;
    }[] = [
      {
        viewport: { width: 1280, height: 900 },
        isMobile: false,
        locale: 'en',
        theme: 'dark',
        tabName: 'Statements',
        heading: 'Bank Statement Archive (PDF)',
        shot: 'hb25-s13-desktop-en-dark.png',
      },
      {
        viewport: { width: 1280, height: 900 },
        isMobile: false,
        locale: 'de',
        theme: 'light',
        tabName: 'Kontoauszüge',
        heading: 'Archiv der Kontoauszüge (PDF)',
        shot: 'hb25-s13-desktop-de-light.png',
      },
      {
        viewport: { width: 320, height: 640 },
        isMobile: true,
        locale: 'ru',
        theme: 'dark',
        tabName: 'Выписки',
        heading: 'Архив банковских выписок (PDF)',
        shot: 'hb25-s13-mobile-ru-dark.png',
      },
      {
        viewport: { width: 320, height: 640 },
        isMobile: true,
        locale: 'de',
        theme: 'light',
        tabName: 'Kontoauszüge',
        heading: 'Archiv der Kontoauszüge (PDF)',
        shot: 'hb25-s13-mobile-de-light.png',
      },
      {
        viewport: { width: 320, height: 640 },
        isMobile: true,
        locale: 'en',
        theme: 'dark',
        tabName: 'Statements',
        heading: 'Bank Statement Archive (PDF)',
        shot: 'hb25-s13-mobile-en-dark.png',
      },
    ];

    for (const item of matrix) {
      const context = await browser.newContext({
        viewport: item.viewport,
        hasTouch: item.isMobile,
        isMobile: item.isMobile,
        colorScheme: item.theme,
      });
      await setAuthAndPrefs(context, item.locale);
      const page = await context.newPage();
      await applyTheme(page, item.theme);

      await page.goto(`${BASE_URL}/analytics`, { waitUntil: 'networkidle' });
      const tab = page.getByRole('tab', { name: item.tabName });
      if (item.isMobile) {
        await tab.tap();
      } else {
        await tab.click();
      }

      await expect(page.getByText(item.heading)).toBeVisible();
      for (const fixture of ARCHIVE_FIXTURES) {
        await expect(page.getByText(fixture.filename)).toBeVisible();
      }

      await assertNoHorizontalOverflowOrButtonClip(page);

      if (SCREENSHOT_DIR) {
        await mkdir(SCREENSHOT_DIR, { recursive: true });
        await page.screenshot({
          path: join(SCREENSHOT_DIR, item.shot),
          fullPage: true,
        });
      }

      await context.close();
    }

    // Delete one PDF with confirmation dialog in desktop RU light and verify 404 on file endpoint
    const cleanupContext = await browser.newContext({
      viewport: { width: 1280, height: 900 },
      colorScheme: 'light',
    });
    await setAuthAndPrefs(cleanupContext, 'ru');
    const cleanupPage = await cleanupContext.newPage();
    await applyTheme(cleanupPage, 'light');
    await cleanupPage.goto(`${BASE_URL}/analytics`, { waitUntil: 'networkidle' });
    await cleanupPage.getByRole('tab', { name: 'Выписки' }).click();

    const targetCard = cleanupPage
      .locator('#analytics-statements-panel .MuiCard-root')
      .filter({ hasText: ARCHIVE_FIXTURES[2].filename });
    const openHref = await targetCard.getByRole('link', { name: 'Открыть' }).getAttribute('href');
    await targetCard.getByRole('button', { name: 'Удалить' }).click();
    await expect(cleanupPage.getByText('Удалить выписку из архива?')).toBeVisible();
    await cleanupPage.getByRole('button', { name: 'Удалить файл' }).click();
    await expect(cleanupPage.getByText('Выписка удалена из архива.')).toBeVisible();
    await expect(cleanupPage.getByText(ARCHIVE_FIXTURES[2].filename)).toHaveCount(0);

    const deletedRes = await cleanupContext.request.get(`${BASE_URL}${openHref}`);
    expect(deletedRes.status()).toBe(404);
    await cleanupContext.close();
  });
});
