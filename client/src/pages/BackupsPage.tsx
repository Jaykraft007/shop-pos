import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Check,
  CheckCircle2,
  Copy,
  DatabaseBackup,
  FolderOpen,
  HardDriveDownload,
  Loader2,
  TriangleAlert,
} from 'lucide-react';
import { api, apiErrorMessage } from '../lib/api';
import { dateTime, fileSize } from '../lib/format';
import { Alert, Button, EmptyState, Skeleton, TableFrame, Td, Th, Thead, cx } from '../components/ui';
import type { BackupsInfo } from '../types';

function CopyButton({ value, label }: { value: string; label: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      onClick={async () => {
        await navigator.clipboard.writeText(value);
        setCopied(true);
        setTimeout(() => setCopied(false), 1500);
      }}
      title={label}
      className={cx(
        'inline-flex shrink-0 items-center gap-1 rounded-md border px-2 py-1 text-[11px] font-bold transition-colors',
        copied
          ? 'border-jade-600/30 bg-jade-50 text-jade-700'
          : 'border-line-200 text-muted-500 hover:border-line-300 hover:text-body',
      )}
    >
      {copied ? <Check size={12} /> : <Copy size={12} />}
      {copied ? 'Copied' : 'Copy'}
    </button>
  );
}

/** A restore command for one specific backup file — password left for the
    terminal to prompt for, so it never has to appear on screen. */
function restoreCommand(info: BackupsInfo, fileName: string): string {
  const db = info.database;
  const filePath = `${info.directory}\\${fileName}`;
  if (!db) return `"${info.pgRestorePath}" --clean --if-exists -d shop_pos "${filePath}"`;
  return `"${info.pgRestorePath}" -h ${db.host} -p ${db.port} -U ${db.user} -d ${db.database} --clean --if-exists "${filePath}"`;
}

export default function BackupsPage() {
  const queryClient = useQueryClient();

  const backupsQuery = useQuery({
    queryKey: ['backups'],
    queryFn: async () => (await api.get<BackupsInfo>('/backups')).data,
  });

  const runMutation = useMutation({
    mutationFn: async () => (await api.post('/backups/run')).data,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['backups'] }),
  });

  const info = backupsQuery.data;
  const files = info?.files ?? [];
  const latest = files[0];

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-card border border-line-200 bg-surface p-5 shadow-raise">
        <div className="flex items-start gap-3.5">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-jade-50 text-jade-600">
            {latest ? <CheckCircle2 size={19} /> : <DatabaseBackup size={19} />}
          </span>
          <div>
            <p className="text-sm font-bold text-body">
              {latest ? `Last backed up ${dateTime(latest.createdAt)}` : 'No backup taken yet'}
            </p>
            <p className="mt-0.5 text-sm text-muted-500">
              Runs automatically every night at 2:00 AM. The 30 most recent are kept on this computer.
            </p>
          </div>
        </div>
        <Button onClick={() => runMutation.mutate()} disabled={runMutation.isPending}>
          {runMutation.isPending ? (
            <>
              <Loader2 size={16} className="animate-spin" /> Backing up
            </>
          ) : (
            <>
              <HardDriveDownload size={16} /> Back up now
            </>
          )}
        </Button>
      </div>

      {runMutation.isError && <Alert>{apiErrorMessage(runMutation.error, 'The backup could not be completed')}</Alert>}
      {runMutation.isSuccess && <Alert tone="jade">Backup completed and saved.</Alert>}

      {/* Where the files actually live — the whole point of this section. */}
      {info && (
        <div className="rounded-card border border-line-200 bg-surface p-5 shadow-raise">
          <div className="flex items-center gap-2">
            <FolderOpen size={16} className="text-muted-500" />
            <h2 className="text-sm font-bold text-body">Saved to this folder</h2>
          </div>
          <div className="mt-2.5 flex items-center gap-2 rounded-md bg-paper px-3 py-2.5">
            <code className="min-w-0 flex-1 truncate font-mono text-[13px] text-body">{info.directory}</code>
            <CopyButton value={info.directory} label="Copy folder path" />
          </div>
          <p className="mt-2 text-xs text-muted-500">
            Open this path in File Explorer to copy a backup onto a USB drive or cloud folder. Each file is a full,
            self-contained snapshot of the shop's data.
          </p>
        </div>
      )}

      {backupsQuery.isLoading ? (
        <div className="flex flex-col gap-2">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-12" />
          ))}
        </div>
      ) : files.length === 0 ? (
        <div className="rounded-card border border-line-200 bg-surface">
          <EmptyState
            icon={<DatabaseBackup size={20} />}
            title="No backups on file"
            hint="Run one now, or wait for tonight's automatic backup."
          />
        </div>
      ) : (
        <TableFrame>
          <Thead>
            <tr>
              <Th>File</Th>
              <Th className="text-right">Size</Th>
              <Th>Taken</Th>
              <Th className="text-right">Restore</Th>
            </tr>
          </Thead>
          <tbody className="divide-y divide-line-100">
            {files.map((b, i) => (
              <tr key={b.name} className="transition-colors hover:bg-paper/60">
                <Td>
                  <span className="font-mono text-[13px] text-body">{b.name}</span>
                  {i === 0 && (
                    <span className="ml-2 text-[11px] font-bold uppercase tracking-[0.04em] text-jade-600">Latest</span>
                  )}
                </Td>
                <Td className="text-right text-muted-600 tabular">{fileSize(b.sizeBytes)}</Td>
                <Td className="text-muted-500">{dateTime(b.createdAt)}</Td>
                <Td className="text-right">
                  {info && <CopyButton value={restoreCommand(info, b.name)} label="Copy restore command" />}
                </Td>
              </tr>
            ))}
          </tbody>
        </TableFrame>
      )}

      {info && <RestoreInstructions info={info} />}
    </div>
  );
}

function RestoreInstructions({ info }: { info: BackupsInfo }) {
  return (
    <div className="rounded-card border border-line-200 bg-surface p-5 shadow-raise">
      <h2 className="text-sm font-bold text-body">Restoring a backup</h2>
      <p className="mt-1 text-sm text-muted-500">
        There's no "restore" button in the app on purpose — restoring replaces everything currently in the shop's
        database, including any sales made since that backup. Do this only when you mean to, from a terminal on this
        computer.
      </p>
      <p className="mt-2 text-sm text-muted-500">
        A full step-by-step version of this — written for someone with no technical background — is saved as{' '}
        <code className="rounded bg-paper px-1.5 py-0.5 font-mono text-[12px] text-body">RESTORE.md</code> in the
        project folder. Keep that file somewhere you can find it even if this app isn't running.
      </p>

      <ol className="mt-4 flex flex-col gap-3 text-sm text-body">
        <li className="flex gap-3">
          <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-line-100 text-[11px] font-bold text-muted-600">
            1
          </span>
          <span>Stop the shop app so nothing writes to the database while it's being replaced.</span>
        </li>
        <li className="flex gap-3">
          <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-line-100 text-[11px] font-bold text-muted-600">
            2
          </span>
          <span>
            Click <strong>Copy</strong> next to the backup you want in the table above, then paste it into a terminal
            (Command Prompt or PowerShell) and press Enter.
          </span>
        </li>
        <li className="flex gap-3">
          <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-line-100 text-[11px] font-bold text-muted-600">
            3
          </span>
          <span>
            If asked for a password, use the database password from the shop server's setup — not something this
            page shows.
          </span>
        </li>
        <li className="flex gap-3">
          <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-line-100 text-[11px] font-bold text-muted-600">
            4
          </span>
          <span>Start the shop app again once it finishes.</span>
        </li>
      </ol>

      <div className="mt-4 flex items-start gap-2.5 rounded-md border border-amber-100 bg-amber-50 px-3.5 py-3">
        <TriangleAlert size={16} className="mt-0.5 shrink-0 text-amber-600" />
        <p className="text-[13px] text-amber-700">
          Not comfortable with a terminal? Ask whoever set up this system to do the restore for you — it's not
          something to guess at.
        </p>
      </div>

      {info.database && (
        <div className="mt-4 border-t border-line-100 pt-4">
          <p className="mb-2 text-[11px] font-bold uppercase tracking-[0.07em] text-muted-500">Command format</p>
          <div className="flex items-center gap-2 rounded-md bg-ink-900 px-3 py-2.5">
            <code className="min-w-0 flex-1 overflow-x-auto whitespace-nowrap font-mono text-[12px] text-white/90">
              "{info.pgRestorePath}" -h {info.database.host} -p {info.database.port} -U {info.database.user} -d{' '}
              {info.database.database} --clean --if-exists "{'<backup file>'}"
            </code>
          </div>
        </div>
      )}
    </div>
  );
}
