import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronRight, Plus, Search, UsersRound } from 'lucide-react';
import { api, apiErrorMessage } from '../lib/api';
import { money } from '../lib/format';
import { Alert, Badge, Button, EmptyState, Field, Modal, Skeleton, TableFrame, Td, Th, Thead } from '../components/ui';
import type { CustomerAccount } from '../types';

export default function CustomersPage() {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');
  const [formOpen, setFormOpen] = useState(false);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [isTailor, setIsTailor] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const customersQuery = useQuery({
    queryKey: ['customers', 'list', search],
    queryFn: async () =>
      (await api.get<CustomerAccount[]>('/customers', { params: { search: search || undefined } })).data,
  });

  const createMutation = useMutation({
    mutationFn: async () => (await api.post('/customers', { name, phone: phone || undefined, isTailor })).data,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['customers'] });
      setName('');
      setPhone('');
      setIsTailor(false);
      setError(null);
      setFormOpen(false);
    },
    onError: (err) => setError(apiErrorMessage(err, 'Could not add customer')),
  });

  const customers = customersQuery.data ?? [];
  const totalOwed = customers.reduce((sum, c) => sum + Math.max(Number(c.owed), 0), 0);

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="relative min-w-[220px] flex-1 sm:max-w-xs">
          <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-400" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by name or phone…"
            className="h-10 w-full rounded-md border border-line-200 bg-surface pl-9 pr-3 text-sm text-body placeholder:text-muted-400 focus:border-jade-600 focus:outline-none focus:ring-2 focus:ring-jade-600/15"
          />
        </div>
        <Button onClick={() => setFormOpen(true)}>
          <Plus size={16} strokeWidth={2.5} />
          Add customer
        </Button>
      </div>

      {totalOwed > 0 && (
        <div className="flex items-baseline justify-between gap-3 rounded-card border border-amber-100 bg-amber-50 px-5 py-3.5">
          <span className="text-sm font-bold text-amber-900">Owed to you on this page</span>
          <span className="text-xl font-extrabold tracking-tight text-amber-900 tabular">{money(totalOwed)}</span>
        </div>
      )}

      {customersQuery.isLoading ? (
        <div className="flex flex-col gap-2">
          {Array.from({ length: 5 }).map((_, i) => (
            <Skeleton key={i} className="h-14" />
          ))}
        </div>
      ) : customers.length === 0 ? (
        <div className="rounded-card border border-line-200 bg-surface">
          <EmptyState
            icon={<UsersRound size={20} />}
            title={search ? 'No customers match that search' : 'No customers yet'}
            hint={
              search
                ? 'Try part of their name or phone number.'
                : 'Attach a customer during checkout, or add one here.'
            }
          />
        </div>
      ) : (
        <TableFrame>
          <Thead>
            <tr>
              <Th>Name</Th>
              <Th>Phone</Th>
              <Th className="text-right">Total bought</Th>
              <Th className="text-right">Owing</Th>
              <Th />
            </tr>
          </Thead>
          <tbody className="divide-y divide-line-100">
            {customers.map((c) => {
              const owed = Number(c.owed);
              return (
                <tr key={c.id} className="transition-colors hover:bg-paper/60">
                  <Td>
                    <span className="flex items-center gap-1.5">
                      <Link to={`/customers/${c.id}`} className="font-bold text-body hover:text-jade-700">
                        {c.name}
                      </Link>
                      {c.isTailor && <Badge tone="jade">Tailor</Badge>}
                    </span>
                    <span className="block text-[11px] text-muted-500">
                      {c.saleCount} {c.saleCount === 1 ? 'purchase' : 'purchases'}
                    </span>
                  </Td>
                  <Td className="font-mono text-[13px] text-muted-600">{c.phone ?? '—'}</Td>
                  <Td className="text-right font-bold text-body tabular">{money(c.totalBought)}</Td>
                  <Td className="text-right tabular">
                    {owed > 0 ? (
                      <span className="font-extrabold text-amber-700">{money(owed)}</span>
                    ) : owed < 0 ? (
                      <span className="font-bold text-jade-700">{money(-owed)} credit</span>
                    ) : (
                      <span className="text-muted-400">—</span>
                    )}
                  </Td>
                  <Td className="text-right">
                    <Link
                      to={`/customers/${c.id}`}
                      aria-label={`Open ${c.name}'s account`}
                      className="inline-flex items-center text-muted-400 transition-colors hover:text-body"
                    >
                      <ChevronRight size={17} />
                    </Link>
                  </Td>
                </tr>
              );
            })}
          </tbody>
        </TableFrame>
      )}

      {formOpen && (
        <Modal
          title="Add customer"
          description="Handy for receipts, credit sales and tracking repeat buyers."
          onClose={() => setFormOpen(false)}
          width="max-w-md"
          footer={
            <>
              <Button variant="secondary" onClick={() => setFormOpen(false)}>
                Cancel
              </Button>
              <Button
                onClick={() => name.trim() && createMutation.mutate()}
                disabled={!name.trim() || createMutation.isPending}
              >
                {createMutation.isPending ? 'Adding…' : 'Add customer'}
              </Button>
            </>
          }
        >
          <div className="flex flex-col gap-4">
            <Field label="Name" value={name} onChange={(e) => setName(e.target.value)} autoFocus />
            <Field
              label="Phone"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="Optional"
            />
            {/* Open to any staff member, and recorded in Activity under the
                name of whoever granted it. */}
            <label className="flex cursor-pointer items-start gap-2.5">
              <input
                type="checkbox"
                checked={isTailor}
                onChange={(e) => setIsTailor(e.target.checked)}
                className="mt-0.5 size-4 shrink-0 cursor-pointer accent-jade-600"
              />
              <span>
                <span className="block text-[13px] font-bold text-body">This is a tailor</span>
                <span className="block text-xs text-muted-500">
                  They buy at tailor prices wherever one is set.
                </span>
              </span>
            </label>
            {error && <Alert>{error}</Alert>}
          </div>
        </Modal>
      )}
    </div>
  );
}
