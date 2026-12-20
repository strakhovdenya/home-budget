'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Dialog,
  DialogActions,
  DialogContent,
  DialogContentText,
  DialogTitle,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import {
  MAX_STATEMENT_PDF_BYTES,
  type StatementCursor,
  type StatementDeleteOutcome,
  type StatementDocument,
  type StatementErrorCode,
  type StatementListPage,
  type StatementResult,
} from '@/domain/statements/contracts';
import { formatMonth } from '@/features/dashboard/presentation';
import {
  formatStatementByteSize,
  formatStatementUploadedAt,
  getCurrentBerlinMonth,
} from './presentation';

export interface StatementsTabActions {
  readonly list: (raw?: {
    readonly limit?: number;
    readonly cursor?: StatementCursor | null;
  }) => Promise<StatementResult<StatementListPage>>;
  readonly remove: (raw: {
    readonly documentId: string;
    readonly deleteRequestId: string;
  }) => Promise<StatementResult<StatementDeleteOutcome>>;
  readonly upload?: (input: {
    readonly file: File;
    readonly statementPeriod: string;
    readonly requestId: string;
  }) => Promise<
    | { readonly ok: true; readonly document: StatementDocument; readonly created: boolean }
    | {
        readonly ok: false;
        readonly code: StatementErrorCode;
        readonly existingStatementPeriod?: string;
      }
  >;
}

interface UploadErrorState {
  readonly code: StatementErrorCode;
  readonly existingStatementPeriod?: string;
}

function generateClientUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return '00000000-0000-4000-8000-000000000000';
}

async function defaultUploadViaApi(input: {
  readonly file: File;
  readonly statementPeriod: string;
  readonly requestId: string;
}): Promise<
  | { readonly ok: true; readonly document: StatementDocument; readonly created: boolean }
  | {
      readonly ok: false;
      readonly code: StatementErrorCode;
      readonly existingStatementPeriod?: string;
    }
> {
  const form = new FormData();
  form.append('file', input.file);
  form.append('statementPeriod', input.statementPeriod);
  form.append('requestId', input.requestId);

  try {
    const response = await fetch('/api/statements', {
      method: 'POST',
      body: form,
      credentials: 'same-origin',
    });
    const body = (await response.json()) as {
      ok?: boolean;
      document?: StatementDocument;
      created?: boolean;
      code?: StatementErrorCode;
      existingStatementPeriod?: string;
    };
    if (response.ok && body.ok && body.document) {
      return {
        ok: true,
        document: body.document,
        created: Boolean(body.created),
      };
    }
    return {
      ok: false,
      code: body.code ?? 'STORAGE_ERROR',
      existingStatementPeriod: body.existingStatementPeriod,
    };
  } catch {
    return { ok: false, code: 'STORAGE_ERROR' };
  }
}

export function StatementsTab({
  isActive,
  actions,
}: {
  readonly isActive: boolean;
  readonly actions: StatementsTabActions;
}) {
  const t = useTranslations('statements');
  const locale = useLocale();
  const maxPeriod = getCurrentBerlinMonth();

  const [items, setItems] = useState<readonly StatementDocument[]>([]);
  const [nextCursor, setNextCursor] = useState<StatementCursor | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [listError, setListError] = useState<StatementErrorCode | null>(null);

  const [statementPeriod, setStatementPeriod] = useState(maxPeriod);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [uploadRequestId, setUploadRequestId] = useState<string>(() => generateClientUuid());
  const [isUploading, setIsUploading] = useState(false);
  const [uploadError, setUploadError] = useState<UploadErrorState | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const [pendingDelete, setPendingDelete] = useState<StatementDocument | null>(null);
  const [deleteRequestId, setDeleteRequestId] = useState<string>(() => generateClientUuid());
  const [isDeleting, setIsDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<StatementErrorCode | null>(null);

  const hasLoadedOnce = useRef(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const loadStatements = useCallback(
    async (cursor: StatementCursor | null, append: boolean) => {
      if (append) {
        setIsLoadingMore(true);
      } else {
        setIsLoading(true);
      }
      setListError(null);

      try {
        const result = await actions.list({ cursor });
        if (!result.ok) {
          setListError(result.code);
          return;
        }
        setItems((previous) =>
          append ? [...previous, ...result.value.items] : result.value.items,
        );
        setNextCursor(result.value.nextCursor);
      } catch {
        setListError('STORAGE_ERROR');
      } finally {
        if (append) {
          setIsLoadingMore(false);
        } else {
          setIsLoading(false);
        }
      }
    },
    [actions],
  );

  // Lazy load statements only when the tab is opened for the first time.
  useEffect(() => {
    if (!isActive || hasLoadedOnce.current) {
      return;
    }
    hasLoadedOnce.current = true;
    void loadStatements(null, false);
  }, [isActive, loadStatements]);

  function formatErrorMessage(error: UploadErrorState): string {
    switch (error.code) {
      case 'DUPLICATE_STATEMENT':
        if (error.existingStatementPeriod) {
          return t('errorDuplicate', {
            month: formatMonth(error.existingStatementPeriod, locale),
          });
        }
        return t('errorDuplicateNoMonth');
      case 'FILE_TOO_LARGE':
        return t('errorTooLarge');
      case 'UNSUPPORTED_FILE_TYPE':
        return t('errorUnsupportedType');
      case 'FUTURE_PERIOD':
        return t('errorFuturePeriod');
      case 'UPLOAD_IN_PROGRESS':
        return t('errorUploadInProgress');
      case 'COMMIT_OUTCOME_UNKNOWN':
        return t('errorCommitUnknown');
      default:
        return t('errorGeneric');
    }
  }

  function handleFileChange(file: File | null) {
    setSelectedFile(file);
    setUploadError(null);
    setStatusMessage(null);
    setUploadRequestId(generateClientUuid());
  }

  function handlePeriodChange(nextPeriod: string) {
    setStatementPeriod(nextPeriod);
    setUploadError(null);
    setUploadRequestId(generateClientUuid());
  }

  async function handleUpload() {
    if (!selectedFile || isUploading) {
      return;
    }
    if (selectedFile.size === 0 || selectedFile.size > MAX_STATEMENT_PDF_BYTES) {
      setUploadError({
        code: selectedFile.size === 0 ? 'INVALID_INPUT' : 'FILE_TOO_LARGE',
      });
      return;
    }

    setIsUploading(true);
    setUploadError(null);
    setStatusMessage(null);

    const uploader = actions.upload ?? defaultUploadViaApi;
    const result = await uploader({
      file: selectedFile,
      statementPeriod,
      requestId: uploadRequestId,
    });

    setIsUploading(false);

    if (!result.ok) {
      setUploadError({
        code: result.code,
        existingStatementPeriod: result.existingStatementPeriod,
      });
      // Rotate requestId if previous attempt is terminally failed/deleted so retry creates a new attempt.
      if (
        result.code === 'UPLOAD_ATTEMPT_FAILED' ||
        result.code === 'REQUEST_ALREADY_DELETED'
      ) {
        setUploadRequestId(generateClientUuid());
      }
      return;
    }

    setSelectedFile(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
    setUploadRequestId(generateClientUuid());
    setStatusMessage(t('uploadSuccess'));
    await loadStatements(null, false);
  }

  function handleRequestDelete(doc: StatementDocument) {
    setPendingDelete(doc);
    setDeleteRequestId(generateClientUuid());
    setDeleteError(null);
    setStatusMessage(null);
  }

  async function handleConfirmDelete() {
    if (!pendingDelete || isDeleting) {
      return;
    }
    setIsDeleting(true);
    setDeleteError(null);

    try {
      const result = await actions.remove({
        documentId: pendingDelete.id,
        deleteRequestId,
      });
      if (!result.ok) {
        setDeleteError(result.code);
        return;
      }
      const deletedId = pendingDelete.id;
      setItems((previous) => previous.filter((item) => item.id !== deletedId));
      setPendingDelete(null);
      setStatusMessage(t('deleteSuccess'));
    } catch {
      setDeleteError('STORAGE_ERROR');
    } finally {
      setIsDeleting(false);
    }
  }

  return (
    <Stack spacing={2} sx={{ minWidth: 0 }}>
      <Typography variant="h6" component="h2">
        {t('title')}
      </Typography>
      <Alert severity="info">{t('infoNotice')}</Alert>

      <Card variant="outlined">
        <CardContent>
          <Stack spacing={2}>
            <Stack
              direction={{ xs: 'column', sm: 'row' }}
              spacing={2}
              sx={{ alignItems: { xs: 'stretch', sm: 'center' } }}
            >
              <TextField
                label={t('periodLabel')}
                type="month"
                size="small"
                value={statementPeriod}
                disabled={isUploading}
                slotProps={{
                  inputLabel: { shrink: true },
                  htmlInput: { max: maxPeriod },
                }}
                onChange={(event) => handlePeriodChange(event.target.value)}
                sx={{ minWidth: { sm: 190 } }}
              />
              <Box sx={{ minWidth: 0, flex: 1 }}>
                <input
                  ref={fileInputRef}
                  id="statement-pdf-input"
                  type="file"
                  accept="application/pdf,.pdf"
                  disabled={isUploading}
                  style={{ display: 'none' }}
                  onChange={(event) => {
                    const nextFile = event.target.files?.[0] ?? null;
                    handleFileChange(nextFile);
                  }}
                />
                <Stack
                  direction={{ xs: 'column', sm: 'row' }}
                  spacing={1}
                  sx={{ alignItems: { xs: 'stretch', sm: 'center' } }}
                >
                  <Button
                    variant="outlined"
                    component="label"
                    htmlFor="statement-pdf-input"
                    disabled={isUploading}
                    sx={{ flexShrink: 0 }}
                  >
                    {t('chooseFile')}
                  </Button>
                  <Typography
                    variant="body2"
                    color="text.secondary"
                    sx={{ minWidth: 0, overflowWrap: 'anywhere' }}
                  >
                    {selectedFile ? selectedFile.name : t('noFileSelected')}
                  </Typography>
                </Stack>
                <Typography variant="caption" color="text.secondary">
                  {t('fileLabel')}
                </Typography>
              </Box>
              <Button
                variant="contained"
                disabled={!selectedFile || isUploading || !statementPeriod}
                onClick={() => {
                  void handleUpload();
                }}
                sx={{ flexShrink: 0 }}
              >
                {isUploading ? t('uploading') : t('upload')}
              </Button>
            </Stack>

            {uploadError && (
              <Alert
                severity="error"
                role="alert"
                action={
                  selectedFile ? (
                    <Button
                      color="inherit"
                      size="small"
                      disabled={isUploading}
                      onClick={() => {
                        void handleUpload();
                      }}
                    >
                      {t('retry')}
                    </Button>
                  ) : undefined
                }
              >
                {formatErrorMessage(uploadError)}
              </Alert>
            )}

            {statusMessage && (
              <Alert severity="success" role="status">
                {statusMessage}
              </Alert>
            )}
          </Stack>
        </CardContent>
      </Card>

      {isLoading && (
        <Typography role="status" color="text.secondary">
          {t('loading')}
        </Typography>
      )}

      {listError && (
        <Alert
          severity="error"
          role="alert"
          action={
            <Button
              color="inherit"
              size="small"
              onClick={() => {
                void loadStatements(null, false);
              }}
            >
              {t('retry')}
            </Button>
          }
        >
          {t('errorGeneric')}
        </Alert>
      )}

      {!isLoading && !listError && items.length === 0 && (
        <Typography color="text.secondary">{t('empty')}</Typography>
      )}

      {items.length > 0 && (
        <Stack spacing={1.5} sx={{ minWidth: 0 }}>
          {items.map((doc) => (
            <Card key={doc.id} variant="outlined" sx={{ minWidth: 0 }}>
              <CardContent sx={{ py: 1.5, '&:last-child': { pb: 1.5 } }}>
                <Stack
                  direction={{ xs: 'column', md: 'row' }}
                  spacing={1.5}
                  sx={{
                    justifyContent: 'space-between',
                    alignItems: { xs: 'stretch', md: 'center' },
                    minWidth: 0,
                  }}
                >
                  <Box sx={{ minWidth: 0, flex: 1 }}>
                    <Typography
                      variant="subtitle2"
                      sx={{ fontWeight: 600, overflowWrap: 'anywhere' }}
                    >
                      {formatMonth(doc.statementPeriod, locale)}
                    </Typography>
                    <Typography
                      variant="body2"
                      sx={{ overflowWrap: 'anywhere', wordBreak: 'break-word' }}
                    >
                      {doc.originalFilename}
                    </Typography>
                    <Typography
                      variant="caption"
                      color="text.secondary"
                      sx={{ display: 'block', overflowWrap: 'anywhere' }}
                    >
                      {formatStatementByteSize(doc.byteSize, locale)} ·{' '}
                      {t('uploadedAt', {
                        date: formatStatementUploadedAt(doc.uploadedAt, locale),
                      })}
                    </Typography>
                  </Box>
                  <Stack
                    direction="row"
                    spacing={1}
                    useFlexGap
                    sx={{ flexWrap: 'wrap', flexShrink: 0 }}
                  >
                    <Button
                      size="small"
                      variant="outlined"
                      component="a"
                      href={`/api/statements/${doc.id}/file?disposition=inline`}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      {t('open')}
                    </Button>
                    <Button
                      size="small"
                      variant="outlined"
                      component="a"
                      href={`/api/statements/${doc.id}/file?disposition=attachment`}
                      download={doc.originalFilename}
                    >
                      {t('download')}
                    </Button>
                    <Button
                      size="small"
                      variant="outlined"
                      color="error"
                      onClick={() => handleRequestDelete(doc)}
                    >
                      {t('delete')}
                    </Button>
                  </Stack>
                </Stack>
              </CardContent>
            </Card>
          ))}
        </Stack>
      )}

      {nextCursor && (
        <Box>
          <Button
            variant="outlined"
            disabled={isLoadingMore}
            onClick={() => {
              void loadStatements(nextCursor, true);
            }}
          >
            {t('loadMore')}
          </Button>
        </Box>
      )}

      <Dialog
        open={pendingDelete !== null}
        onClose={() => {
          if (!isDeleting) {
            setPendingDelete(null);
          }
        }}
        aria-labelledby="statement-delete-dialog-title"
      >
        <DialogTitle id="statement-delete-dialog-title">
          {t('deleteDialogTitle')}
        </DialogTitle>
        <DialogContent>
          {pendingDelete && (
            <DialogContentText sx={{ overflowWrap: 'anywhere' }}>
              {t('deleteDialogBody', {
                filename: pendingDelete.originalFilename,
                month: formatMonth(pendingDelete.statementPeriod, locale),
              })}
            </DialogContentText>
          )}
          {deleteError && (
            <Alert severity="error" role="alert" sx={{ mt: 2 }}>
              {t('errorGeneric')}
            </Alert>
          )}
        </DialogContent>
        <DialogActions>
          <Button
            disabled={isDeleting}
            onClick={() => setPendingDelete(null)}
          >
            {t('cancel')}
          </Button>
          <Button
            color="error"
            variant="contained"
            disabled={isDeleting}
            onClick={() => {
              void handleConfirmDelete();
            }}
          >
            {isDeleting ? t('deleting') : t('confirmDelete')}
          </Button>
        </DialogActions>
      </Dialog>
    </Stack>
  );
}
