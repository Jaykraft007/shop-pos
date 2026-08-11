import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Search, UsersRound } from 'lucide-react';
import { api, apiErrorMessage } from '../lib/api';
import { dateTime } from '../lib/format';
import { Alert, Button, EmptyState, Field, Modal, Skeleton, TableFrame, Td, Th, Thead } from '../components/ui';
import type { Customer } from '../types';

export default function CustomersPage() {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');
  const [formOpen, setFormOpen] = useState(false);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [error, setError] = useState<string | null>(null);

  const customersQuery = useQuery({
    queryKey: ['customers-admin', search],
    queryFn: async () => (await api.get<Customer[]>('/customers', { params: { search: search || undefined } })).data,
  });

  const createMutation = useMutation({
    mutationFn: async () => (await api.post('/customers', { name, phone: phone || undefined })).data,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['customers-admin'] });
      setName('');
      setPhone('');
      setError(null);
      setFormOpen(false);
    },
    onError: (err) => setError(apiErrorMessage(err, 'Could not add customer')),
  });

  const customers = customersQuery.data ?? [];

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
              <Th>Added</Th>
            </tr>
          </Thead>
          <tbody className="divide-y divide-line-100">
            {customers.map((c) => (
              <tr key={c.id} className="transition-colors hover:bg-paper/60">
                <Td className="font-bold">{c.name}</Td>
                <Td className="font-mono text-[13px] text-muted-600">{c.phone ?? '—'}</Td>
                <Td className="text-muted-500">{dateTime(c.createdAt)}</Td>
              </tr>
            ))}
          </tbody>
        </TableFrame>
      )}

      {formOpen && (
        <Modal
          title="Add customer"
          description="Handy for receipts and tracking repeat buyers."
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
            {error && <Alert>{error}</Alert>}
          </div>
        </Modal>
      )}
    </div>
  );
}
