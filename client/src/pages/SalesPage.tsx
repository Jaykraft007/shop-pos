import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronDown, Ban, Printer, Receipt } from 'lucide-react';
import { api, apiErrorMessage } from '../lib/api';
import { lineQuantityLabel, money, dateTime, timeOnly } from '../lib/format';
import { useNegotiationEnabled } from '../lib/useShopSettings';
import ReceiptPrinter from '../components/ReceiptPrinter';
import { useAuth } from '../context/AuthContext';
import {
  Badge,
  Button,
  EmptyState,
  Modal,
  SelectField,
  Skeleton,
  TableFrame,
  Td,
  Th,
  Thead,
  cx,
} from '../components/ui';
import type { NegotiationReport, PaginatedSales, Sale } from '../types';

/**
 * Who is giving away how much.
 *
 * A generous sale on its own means nothing. The same cashier giving away far
 * more than everyone else, week after week, is the thing worth looking at —
 * and it only becomes visible when the figures sit next to each other.
 */
function NegotiationPanel({ report }: { report: NegotiationReport }) {
  const rows = report.cashiers.filter((r) => Number(r.negotiatedOff) > 0);
  if (rows.length === 0) return null;

  const worst = Math.max(...rows.map((r) => r.percentOfAsking));

  return (
    <div className="rounded-card border border-line-200 bg-surface shadow-raise">
      <div className="flex items-center justify-between gap-3 border-b border-line-100 px-5 py-3.5">
        <h2 className="text-sm font-bold text-body">Prices agreed with customers</h2>
        <span className="text-[13px] font-bold text-amber-700 tabular">
          {money(report.totalNegotiatedOff)} in view
        </span>
      </div>
      <ul className="divide-y divide-line-100">
        {rows.map((row) => (
          <li key={row.cashierName} className="flex items-center gap-4 px-5 py-3">
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-bold text-body">{row.cashierName}</span>
              <span className="block text-[11px] text-muted-500">
                {row.saleCount} sale{row.saleCount === 1 ? '' : 's'} · {money(row.sold)} taken
              </span>
            </span>
            <span className="hidden w-32 shrink-0 sm:block">
              {/* Measured against the whole row, so the one giving away most
                  is obvious at a glance rather than by reading the numbers. */}
              <span className="block h-1.5 overflow-hidden rounded-full bg-line-100">
                <span
                  className="block h-full rounded-full bg-amber-600"
                  style={{ width: `${Math.max(4, (row.percentOfAsking / Math.max(worst, 1)) * 100)}%` }}
                />
              </span>
              <span className="mt-1 block text-right text-[10px] text-muted-400">
                {row.percentOfAsking}% of asking
              </span>
            </span>
            <span className="w-28 shrink-0 text-right text-sm font-extrabold text-amber-700 tabular">
              {money(row.negotiatedOff)}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function SaleRow({
  sale,
  canVoid,
  onVoid,
  onPrint,
}: {
  sale: Sale;
  canVoid: boolean;
  onVoid: (sale: Sale) => void;
  onPrint: (sale: Sale) => void;
}) {
  const [open, setOpen] = useState(false);
  const voided = sale.status === 'VOID';

  return (
    <>
      <tr className={cx('transition-colors hover:bg-paper/60', voided && 'opacity-65')}>
        <Td>
          <span className="font-mono text-[13px] font-medium text-body">#{sale.receiptNo}</span>
        </Td>
        <Td>
          <p className="text-body">{dateTime(sale.createdAt)}</p>
        </Td>
        <Td className="text-muted-600">{sale.cashierName}</Td>
        {/* Falls back to the snapshot so a deleted customer's sale doesn't
            wrongly read as a walk-in. */}
        <Td className="text-muted-600">
          <span className="flex items-center gap-1.5">
            {sale.customer?.name ?? sale.customerName ?? 'Walk-in'}
            {sale.pricedAsTailor && <Badge tone="jade">Tailor</Badge>}
          </span>
        </Td>
        <Td className="text-right">
          <span className={cx('font-bold tabular', voided && 'line-through')}>{money(sale.total)}</span>
          {/* Visible without opening the sale: whether a price was agreed on
              it, and how much was given away. */}
          {Number(sale.negotiatedOff) > 0 && (
            <span className="block text-[11px] font-bold text-amber-700 tabular">
              −{money(sale.negotiatedOff)} agreed
            </span>
          )}
        </Td>
        <Td>
          <Badge tone={voided ? 'red' : 'jade'}>{voided ? 'Voided' : 'Paid'}</Badge>
        </Td>
        <Td>
          <div className="flex items-center justify-end gap-1">
            {/* The sale is already loaded in this list, so reprinting needs
                neither a new tab nor another request. */}
            <button
              onClick={() => onPrint(sale)}
              title="Print receipt"
              className="rounded-md p-2 text-muted-500 transition-colors hover:bg-line-100 hover:text-body"
            >
              <Printer size={15} />
            </button>
            {canVoid && !voided && (
              <button
                onClick={() => onVoid(sale)}
                title="Void this sale"
                className="rounded-md p-2 text-muted-500 transition-colors hover:bg-red-50 hover:text-red-600"
              >
                <Ban size={15} />
              </button>
            )}
            <button
              onClick={() => setOpen((v) => !v)}
              aria-expanded={open}
              title="Show items"
              className="rounded-md p-2 text-muted-500 transition-colors hover:bg-line-100 hover:text-body"
            >
              <ChevronDown size={16} className={cx('transition-transform', open && 'rotate-180')} />
            </button>
          </div>
        </Td>
      </tr>

      {open && (
        <tr className="bg-paper/70">
          <td colSpan={7} className="px-4 py-3">
            <div className="mx-auto max-w-lg">
              <ul className="flex flex-col gap-1.5">
                {sale.items.map((item) => (
                  <li key={item.id} className="flex justify-between gap-4 text-sm">
                    <span className="min-w-0 text-body">
                      <span className="font-bold">{lineQuantityLabel(item.quantity, item.part?.unit)}</span>{' '}
                  {item.part?.name ?? 'Item'}
                      {item.part?.sku && <span className="ml-1.5 font-mono text-[11px] text-muted-400">{item.part.sku}</span>}
                      {/* The line the owner is looking for: what was asked,
                          and what it actually went for. */}
                      {Number(item.listPrice) > Number(item.unitPrice) && (
                        <span className="ml-1.5 text-[11px] font-bold text-amber-700">
                          {money(item.unitPrice)} instead of {money(item.listPrice)}
                        </span>
                      )}
                    </span>
                    <span className="shrink-0 tabular">{money(item.lineTotal)}</span>
                  </li>
                ))}
              </ul>
              <dl className="mt-2.5 flex flex-col gap-1 border-t border-line-200 pt-2.5 text-sm">
                <div className="flex justify-between">
                  <dt className="text-muted-500">Subtotal</dt>
                  <dd className="tabular">{money(sale.subtotal)}</dd>
                </div>
                {Number(sale.negotiatedOff) > 0 && (
                  <div className="flex justify-between">
                    <dt className="text-muted-500">Negotiated off</dt>
                    <dd className="text-amber-700 tabular">−{money(sale.negotiatedOff)}</dd>
                  </div>
                )}
                {Number(sale.discount) > 0 && (
                  <div className="flex justify-between">
                    <dt className="text-muted-500">Discount</dt>
                    <dd className="tabular">−{money(sale.discount)}</dd>
                  </div>
                )}
                <div className="flex justify-between font-bold text-body">
                  <dt>Total</dt>
                  <dd className="tabular">{money(sale.total)}</dd>
                </div>
              </dl>
            </div>
          </td>
        </tr>
      )}
    </>
  );
}

export default function SalesPage() {
  const { user } = useAuth();
  const isAdmin = user?.role === 'ADMIN';
  const queryClient = useQueryClient();

  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const [voidTarget, setVoidTarget] = useState<Sale | null>(null);
  const [voidError, setVoidError] = useState<string | null>(null);
  // Set only for the instant it takes to put the print dialog up.
  const [printing, setPrinting] = useState<Sale | null>(null);

  const adminQuery = useQuery({
    queryKey: ['sales', from, to, status, page],
    queryFn: async () =>
      (
        await api.get<PaginatedSales>('/sales', {
          params: { from: from || undefined, to: to || undefined, status: status || undefined, page },
        })
      ).data,
    enabled: isAdmin,
  });

  const mineQuery = useQuery({
    queryKey: ['sales-mine'],
    queryFn: async () => (await api.get<Sale[]>('/sales/mine')).data,
    enabled: !isAdmin,
  });

  const voidMutation = useMutation({
    mutationFn: async (id: string) => (await api.post(`/sales/${id}/void`)).data,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['sales'] });
      queryClient.invalidateQueries({ queryKey: ['sales-mine'] });
      queryClient.invalidateQueries({ queryKey: ['products'] });
      setVoidTarget(null);
    },
    onError: (err) => setVoidError(apiErrorMessage(err, 'Could not void this sale')),
  });

  const sales = isAdmin ? (adminQuery.data?.sales ?? []) : (mineQuery.data ?? []);
  const isLoading = isAdmin ? adminQuery.isLoading : mineQuery.isLoading;
  const total = adminQuery.data?.total ?? 0;
  const pageSize = adminQuery.data?.pageSize ?? 50;
  const pageCount = Math.ceil(total / pageSize);

  const takings = sales
    .filter((s) => s.status === 'COMPLETED')
    .reduce((sum, s) => sum + Number(s.total), 0);

  // Only fetched once haggling is actually in use — a fixed-price shop never
  // sees the panel and never pays for the query.
  const negotiationOn = useNegotiationEnabled();
  const reportQuery = useQuery({
    queryKey: ['negotiations', from, to],
    queryFn: async () =>
      (
        await api.get<NegotiationReport>('/sales/negotiations', {
          params: { from: from || undefined, to: to || undefined },
        })
      ).data,
    enabled: isAdmin && negotiationOn,
  });

  return (
    <div className="flex flex-col gap-5">
      <p className="text-sm text-muted-500">
        {isAdmin ? (
          <>
            <span className="font-bold text-body">{total}</span> sales in view ·{' '}
            <span className="font-bold text-body">{money(takings)}</span> on this page
          </>
        ) : (
          <>
            Your shift so far · <span className="font-bold text-body">{money(takings)}</span> across{' '}
            <span className="font-bold text-body">{sales.length}</span> sale{sales.length === 1 ? '' : 's'}
          </>
        )}
      </p>

      {isAdmin && (
        <div className="flex flex-wrap items-end gap-2.5">
          <div>
            <label className="mb-1.5 block text-[11px] font-bold uppercase tracking-[0.07em] text-muted-500">
              From
            </label>
            <input
              type="date"
              value={from}
              onChange={(e) => {
                setFrom(e.target.value);
                setPage(1);
              }}
              className="h-10 rounded-md border border-line-200 bg-surface px-3 text-sm text-body focus:border-jade-600 focus:outline-none focus:ring-2 focus:ring-jade-600/15"
            />
          </div>
          <div>
            <label className="mb-1.5 block text-[11px] font-bold uppercase tracking-[0.07em] text-muted-500">To</label>
            <input
              type="date"
              value={to}
              onChange={(e) => {
                setTo(e.target.value);
                setPage(1);
              }}
              className="h-10 rounded-md border border-line-200 bg-surface px-3 text-sm text-body focus:border-jade-600 focus:outline-none focus:ring-2 focus:ring-jade-600/15"
            />
          </div>
          <SelectField
            label="Status"
            value={status}
            onChange={(e) => {
              setStatus(e.target.value);
              setPage(1);
            }}
            className="w-36"
          >
            <option value="">All</option>
            <option value="COMPLETED">Paid</option>
            <option value="VOID">Voided</option>
          </SelectField>
          {(from || to || status) && (
            <Button
              variant="ghost"
              onClick={() => {
                setFrom('');
                setTo('');
                setStatus('');
                setPage(1);
              }}
            >
              Reset
            </Button>
          )}
        </div>
      )}

      <ReceiptPrinter sale={printing} onDone={() => setPrinting(null)} />

      {/* Sits above the list, so it is read on the way to the sales rather
          than only when somebody goes looking for it. */}
      {isAdmin && negotiationOn && reportQuery.data && <NegotiationPanel report={reportQuery.data} />}

      {isLoading ? (
        <div className="flex flex-col gap-2">
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="h-14" />
          ))}
        </div>
      ) : sales.length === 0 ? (
        <div className="rounded-card border border-line-200 bg-surface">
          <EmptyState
            icon={<Receipt size={20} />}
            title={isAdmin ? 'No sales match these filters' : 'No sales on your shift yet'}
            hint={isAdmin ? 'Try widening the date range.' : 'Completed sales show up here as you ring them up.'}
          />
        </div>
      ) : (
        <TableFrame>
          <Thead>
            <tr>
              <Th>Receipt</Th>
              <Th>When</Th>
              <Th>Cashier</Th>
              <Th>Customer</Th>
              <Th className="text-right">Total</Th>
              <Th>Status</Th>
              <Th />
            </tr>
          </Thead>
          <tbody className="divide-y divide-line-100">
            {sales.map((sale) => (
              <SaleRow
                key={sale.id}
                sale={sale}
                canVoid={isAdmin}
                onPrint={setPrinting}
                onVoid={(s) => {
                  setVoidError(null);
                  setVoidTarget(s);
                }}
              />
            ))}
          </tbody>
        </TableFrame>
      )}

      {isAdmin && pageCount > 1 && (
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

      {voidTarget && (
        <Modal
          title={`Void sale #${voidTarget.receiptNo}?`}
          onClose={() => setVoidTarget(null)}
          width="max-w-md"
          footer={
            <>
              <Button variant="secondary" onClick={() => setVoidTarget(null)}>
                Keep sale
              </Button>
              <Button variant="danger" onClick={() => voidMutation.mutate(voidTarget.id)} disabled={voidMutation.isPending}>
                {voidMutation.isPending ? 'Voiding…' : 'Void sale'}
              </Button>
            </>
          }
        >
          <p className="text-sm text-muted-600">
            Every item on this sale goes back into stock, and the {money(voidTarget.total)} is removed from your
            takings. The sale stays on record as voided — it isn't deleted.
          </p>
          <div className="mt-4 rounded-md bg-paper px-3.5 py-3">
            <p className="text-[11px] font-bold uppercase tracking-[0.07em] text-muted-500">Returning to stock</p>
            <ul className="mt-1.5 flex flex-col gap-1">
              {voidTarget.items.map((item) => (
                <li key={item.id} className="text-sm text-body">
                  <span className="font-bold">{lineQuantityLabel(item.quantity, item.part?.unit)}</span>{' '}
                  {item.part?.name ?? 'Item'}
                </li>
              ))}
            </ul>
            <p className="mt-2 text-xs text-muted-500">
              Rung up by {voidTarget.cashierName} at {timeOnly(voidTarget.createdAt)}
            </p>
          </div>
          {voidError && (
            <p className="mt-3 rounded-md border border-red-100 bg-red-50 px-3 py-2 text-sm font-medium text-red-700">
              {voidError}
            </p>
          )}
        </Modal>
      )}
    </div>
  );
}
