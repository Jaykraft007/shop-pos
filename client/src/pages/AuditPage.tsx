import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ClipboardList } from 'lucide-react';
import { api } from '../lib/api';
import { dateTime } from '../lib/format';
import {
  Badge,
  Button,
  EmptyState,
  SelectField,
  Skeleton,
  TableFrame,
  Td,
  Th,
  Thead,
} from '../components/ui';
import type { PaginatedAudit } from '../types';

/** The log stores machine actions; staff read plain English. */
const ACTION_LABELS: Record<string, string> = {
  PART_CREATE: 'Added a product',
  PART_UPDATE: 'Edited a product',
  PART_DEACTIVATE: 'Removed a product',
  STOCK_ADJUST: 'Adjusted stock',
  SALE_CREATE: 'Rang up a sale',
  SALE_VOID: 'Voided a sale',
  USER_CREATE: 'Added a staff account',
  USER_UPDATE: 'Changed a staff account',
  BACKUP_RUN: 'Ran a backup',
};

const DESTRUCTIVE = new Set(['SALE_VOID', 'PART_DEACTIVATE']);

const FILTERS = [
  { value: '', label: 'Everything' },
  { value: 'Part', label: 'Products' },
  { value: 'Sale', label: 'Sales' },
  { value: 'User', label: 'Staff' },
  { value: 'System', label: 'System' },
];

export default function AuditPage() {
  const [entityType, setEntityType] = useState('');
  const [page, setPage] = useState(1);

  const auditQuery = useQuery({
    queryKey: ['audit', entityType, page],
    queryFn: async () =>
      (await api.get<PaginatedAudit>('/audit', { params: { entityType: entityType || undefined, page } })).data,
  });

  const logs = auditQuery.data?.logs ?? [];
  const total = auditQuery.data?.total ?? 0;
  const pageSize = auditQuery.data?.pageSize ?? 50;
  const pageCount = Math.ceil(total / pageSize);

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <p className="max-w-lg text-sm text-muted-500">
          Every change to products, sales and staff is recorded here — useful when the numbers don't add up at the end
          of the day.
        </p>
        <SelectField
          label="Show"
          value={entityType}
          onChange={(e) => {
            setEntityType(e.target.value);
            setPage(1);
          }}
          className="w-44"
        >
          {FILTERS.map((f) => (
            <option key={f.value} value={f.value}>
              {f.label}
            </option>
          ))}
        </SelectField>
      </div>

      {auditQuery.isLoading ? (
        <div className="flex flex-col gap-2">
          {Array.from({ length: 8 }).map((_, i) => (
            <Skeleton key={i} className="h-12" />
          ))}
        </div>
      ) : logs.length === 0 ? (
        <div className="rounded-card border border-line-200 bg-surface">
          <EmptyState icon={<ClipboardList size={20} />} title="Nothing recorded yet" />
        </div>
      ) : (
        <TableFrame>
          <Thead>
            <tr>
              <Th>When</Th>
              <Th>Who</Th>
              <Th>What happened</Th>
              <Th>Record</Th>
            </tr>
          </Thead>
          <tbody className="divide-y divide-line-100">
            {logs.map((log) => (
              <tr key={log.id} className="transition-colors hover:bg-paper/60">
                <Td className="whitespace-nowrap text-muted-500">{dateTime(log.createdAt)}</Td>
                <Td>
                  {/* The snapshot, not the relation — the relation goes null
                      when that staff account is deleted, but the log must
                      still say who did this. */}
                  <span className="font-bold text-body">{log.userName}</span>
                  {log.user?.username ? (
                    <span className="ml-1.5 font-mono text-[11px] text-muted-400">@{log.user.username}</span>
                  ) : (
                    <span className="ml-1.5 text-[11px] text-muted-400">(deleted)</span>
                  )}
                </Td>
                <Td>
                  {DESTRUCTIVE.has(log.action) ? (
                    <Badge tone="red">{ACTION_LABELS[log.action] ?? log.action}</Badge>
                  ) : (
                    <span className="text-body">{ACTION_LABELS[log.action] ?? log.action}</span>
                  )}
                </Td>
                <Td className="text-muted-500">
                  {log.entityType}
                  {log.entityId && (
                    <span className="ml-1.5 font-mono text-[11px] text-muted-400">{log.entityId.slice(0, 8)}</span>
                  )}
                </Td>
              </tr>
            ))}
          </tbody>
        </TableFrame>
      )}

      {pageCount > 1 && (
        <div className="flex items-center justify-between">
          <p className="text-[13px] text-muted-500">
            Page <span className="font-bold text-body">{page}</span> of {pageCount}
          </p>
          <div className="flex gap-2">
            <Button variant="secondary" size="sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
              Previous
            </Button>
            <Button variant="secondary" size="sm" disabled={page >= pageCount} onClick={() => setPage((p) => p + 1)}>
              Next
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
