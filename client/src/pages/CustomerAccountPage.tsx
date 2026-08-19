import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  BanknoteArrowUp,
  HandCoins,
  Pencil,
  Receipt,
  Scissors,
  ShoppingBag,
  Trash2,
  UsersRound,
  Wallet,
} from 'lucide-react';
import { api, apiErrorMessage } from '../lib/api';
import { dateTime, money } from '../lib/format';
import { useAuth } from '../context/AuthContext';
import {
  Alert,
  Badge,
  Button,
  Card,
  CardHeader,
  EmptyState,
  Field,
  Modal,
  SelectField,
  Skeleton,
  Td,
  Th,
  Thead,
  cx,
} from '../components/ui';
import type { CustomerAccountDetail } from '../types';

/** Like the shared TableFrame, minus its own border and shadow — these
    tables sit inside a Card that already provides both. */
function TableInCard({ children }: { children: React.ReactNode }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[640px]">{children}</table>
    </div>
  );
}

export default function CustomerAccountPage() {
  const { customerId } = useParams<{ customerId: string }>();
  const { user } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [payOpen, setPayOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);

  const accountQuery = useQuery({
    queryKey: ['customer-account', customerId],
    queryFn: async () => (await api.get<CustomerAccountDetail>(`/customers/${customerId}`)).data,
    enabled: !!customerId,
  });

  const tailorMutation = useMutation({
    mutationFn: async (isTailor: boolean) =>
      (await api.patch(`/customers/${customerId}/tailor`, { isTailor })).data,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['customer-account', customerId] });
      queryClient.invalidateQueries({ queryKey: ['customers'] });
    },
  });

  if (accountQuery.isLoading) {
    return (
      <div className="flex flex-col gap-5">
        <Skeleton className="h-9 w-48" />
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          {Array.from({ length: 3 }).map((_, i) => (
            <Skeleton key={i} className="h-[124px]" />
          ))}
        </div>
        <Skeleton className="h-64" />
      </div>
    );
  }

  if (accountQuery.isError || !accountQuery.data) {
    return (
      <Card>
        <EmptyState
          icon={<UsersRound size={20} />}
          title="Couldn't load this customer"
          hint="They may have been deleted. Go back to the customer list and try again."
        />
      </Card>
    );
  }

  const account = accountQuery.data;
  const owed = Number(account.owed);
  const creditInHand = Number(account.creditInHand);
  const isAdmin = user?.role === 'ADMIN';

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <Link
            to="/customers"
            className="inline-flex items-center gap-1.5 text-[13px] font-bold text-muted-500 transition-colors hover:text-body"
          >
            <ArrowLeft size={15} />
            All customers
          </Link>
          <span className="mt-2 flex items-center gap-2">
            <h2 className="truncate text-2xl font-extrabold tracking-tight text-body">{account.name}</h2>
            {account.isTailor && <Badge tone="jade">Tailor</Badge>}
          </span>
          <p className="mt-0.5 text-sm text-muted-500">
            {account.phone ? <span className="font-mono">{account.phone}</span> : 'No phone number'}
            <span className="mx-2 text-muted-300">·</span>
            Customer since {dateTime(account.createdAt)}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Any staff member can take money — a customer paying up should
              never have to wait for the owner to be around. */}
          {owed > 0 && (
            <Button onClick={() => setPayOpen(true)}>
              <HandCoins size={16} strokeWidth={2.3} />
              Record payment
            </Button>
          )}
          {/* Same reasoning: a tailor should not be turned away because the
              owner is out. Each change is its own entry in Activity. */}
          <Button
            variant="secondary"
            onClick={() => tailorMutation.mutate(!account.isTailor)}
            disabled={tailorMutation.isPending}
          >
            <Scissors size={15} />
            {account.isTailor ? 'Not a tailor' : 'Mark as tailor'}
          </Button>
          {isAdmin && (
            <>
              <Button variant="secondary" onClick={() => setEditOpen(true)}>
                <Pencil size={15} />
                Edit
              </Button>
              <Button variant="secondary" onClick={() => setDeleteOpen(true)}>
                <Trash2 size={15} />
                Delete
              </Button>
            </>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <StatCard
          icon={<ShoppingBag size={15} />}
          label="Total bought"
          value={money(account.totalBought)}
          hint={`${account.saleCount} ${account.saleCount === 1 ? 'purchase' : 'purchases'}`}
        />
        <StatCard
          icon={<Wallet size={15} />}
          label="Currently owing"
          value={money(Math.max(owed, 0))}
          hint={owed > 0 ? 'Sold on credit, not yet settled' : 'All settled up'}
          tone={owed > 0 ? 'warn' : 'good'}
        />
        <StatCard
          icon={<BanknoteArrowUp size={15} />}
          label="Paid off"
          value={money(account.payments.reduce((sum, p) => sum + Number(p.amount), 0))}
          hint={`${account.payments.length} ${account.payments.length === 1 ? 'payment' : 'payments'} recorded`}
        />
      </div>

      {creditInHand > 0 && (
        <Alert tone="jade">
          {account.name} has {money(creditInHand)} in credit with you — they have paid more than they currently owe,
          usually because a paid-for sale was voided.
        </Alert>
      )}

      {/* Purchases ---------------------------------------------------- */}
      <Card>
        <CardHeader title="Purchases" />
        {account.sales.length === 0 ? (
          <EmptyState icon={<Receipt size={20} />} title="Nothing bought yet" hint="Attach them to a sale at checkout." />
        ) : (
          <TableInCard>
            <Thead>
              <tr>
                <Th>Receipt</Th>
                <Th>Date</Th>
                <Th>Items</Th>
                <Th className="text-right">Total</Th>
                <Th className="text-right">Status</Th>
              </tr>
            </Thead>
            <tbody className="divide-y divide-line-100">
              {account.sales.map((sale) => {
                const remaining = Number(sale.remaining);
                const voided = sale.status === 'VOID';
                return (
                  <tr key={sale.id} className="transition-colors hover:bg-paper/60">
                    <Td>
                      <Link
                        to={`/receipt/${sale.id}`}
                        target="_blank"
                        className="font-mono text-[13px] font-bold text-body hover:text-jade-700"
                      >
                        #{sale.receiptNo}
                      </Link>
                    </Td>
                    <Td className="text-muted-500">{dateTime(sale.createdAt)}</Td>
                    <Td className="text-muted-600">
                      {sale.items.length} {sale.items.length === 1 ? 'item' : 'items'}
                    </Td>
                    <Td className="text-right font-bold text-body tabular">{money(sale.total)}</Td>
                    <Td className="text-right">
                      {voided ? (
                        <Badge tone="red">Voided</Badge>
                      ) : remaining > 0 ? (
                        <span className="inline-flex flex-col items-end">
                          <Badge tone="amber">Owing</Badge>
                          <span className="mt-0.5 text-[11px] font-bold text-amber-700 tabular">{money(remaining)}</span>
                        </span>
                      ) : (
                        <Badge tone="jade">Settled</Badge>
                      )}
                    </Td>
                  </tr>
                );
              })}
            </tbody>
          </TableInCard>
        )}
      </Card>

      {/* Payments ----------------------------------------------------- */}
      <Card>
        <CardHeader title="Payments received" />
        {account.payments.length === 0 ? (
          <EmptyState
            icon={<HandCoins size={20} />}
            title="No payments recorded"
            hint="Money paid against a credit sale shows up here."
          />
        ) : (
          <TableInCard>
            <Thead>
              <tr>
                <Th>Date</Th>
                <Th>Method</Th>
                <Th>Received by</Th>
                <Th>Note</Th>
                <Th className="text-right">Amount</Th>
              </tr>
            </Thead>
            <tbody className="divide-y divide-line-100">
              {account.payments.map((p) => (
                <tr key={p.id} className="transition-colors hover:bg-paper/60">
                  <Td className="text-muted-500">{dateTime(p.createdAt)}</Td>
                  <Td className="text-muted-600">{p.method.toLowerCase()}</Td>
                  <Td className="font-bold text-body">{p.receivedByName}</Td>
                  <Td className="text-muted-500">{p.note ?? '—'}</Td>
                  <Td className="text-right font-extrabold text-jade-700 tabular">{money(p.amount)}</Td>
                </tr>
              ))}
            </tbody>
          </TableInCard>
        )}
      </Card>

      {payOpen && (
        <PaymentModal
          account={account}
          onClose={() => setPayOpen(false)}
          onDone={() => {
            queryClient.invalidateQueries({ queryKey: ['customer-account', customerId] });
            queryClient.invalidateQueries({ queryKey: ['customers'] });
            queryClient.invalidateQueries({ queryKey: ['dashboard-summary'] });
            setPayOpen(false);
          }}
        />
      )}

      {editOpen && (
        <EditModal
          account={account}
          onClose={() => setEditOpen(false)}
          onDone={() => {
            queryClient.invalidateQueries({ queryKey: ['customer-account', customerId] });
            queryClient.invalidateQueries({ queryKey: ['customers'] });
            setEditOpen(false);
          }}
        />
      )}

      {deleteOpen && (
        <DeleteModal
          account={account}
          onClose={() => setDeleteOpen(false)}
          onDone={() => {
            queryClient.invalidateQueries({ queryKey: ['customers'] });
            navigate('/customers');
          }}
        />
      )}
    </div>
  );
}

/* ------------------------------------------------------------- Stat card */

function StatCard({
  label,
  value,
  hint,
  icon,
  tone = 'plain',
}: {
  label: string;
  value: string;
  hint?: string;
  icon: React.ReactNode;
  tone?: 'plain' | 'warn' | 'good';
}) {
  return (
    <div
      className={cx(
        'rounded-card border p-5 shadow-raise',
        tone === 'warn' ? 'border-amber-100 bg-amber-50' : 'border-line-200 bg-surface',
      )}
    >
      <div className="flex items-center gap-2">
        <span className={tone === 'warn' ? 'text-amber-600' : 'text-muted-400'}>{icon}</span>
        <p
          className={cx(
            'text-[11px] font-bold uppercase tracking-[0.07em]',
            tone === 'warn' ? 'text-amber-800/70' : 'text-muted-500',
          )}
        >
          {label}
        </p>
      </div>
      <p
        className={cx(
          'mt-3 text-[28px] font-extrabold leading-none tracking-tight tabular',
          tone === 'warn' ? 'text-amber-900' : 'text-body',
        )}
      >
        {value}
      </p>
      {hint && <p className={cx('mt-2 text-xs', tone === 'warn' ? 'text-amber-800/60' : 'text-muted-500')}>{hint}</p>}
    </div>
  );
}

/* --------------------------------------------------------------- Payment */

function PaymentModal({
  account,
  onClose,
  onDone,
}: {
  account: CustomerAccountDetail;
  onClose: () => void;
  onDone: () => void;
}) {
  const owed = Number(account.owed);
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState('CASH');
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);

  const payMutation = useMutation({
    mutationFn: async () =>
      (
        await api.post(`/customers/${account.id}/payments`, {
          amount: Number(amount),
          method,
          note: note || undefined,
        })
      ).data,
    onSuccess: onDone,
    onError: (err) => setError(apiErrorMessage(err, 'Could not record that payment')),
  });

  const value = Number(amount) || 0;
  const remaining = owed - Math.min(value, owed);
  const valid = value > 0 && value <= owed;

  return (
    <Modal
      title="Record payment"
      description={`${account.name} owes ${money(owed)}`}
      onClose={onClose}
      width="max-w-md"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={payMutation.isPending}>
            Cancel
          </Button>
          <Button onClick={() => valid && payMutation.mutate()} disabled={!valid || payMutation.isPending}>
            {payMutation.isPending ? 'Recording…' : 'Record payment'}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <Field
          label="Amount paid"
          type="number"
          min={0}
          max={owed}
          step="0.01"
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          placeholder="0.00"
          autoFocus
          hint={value > owed ? `That is more than the ${money(owed)} owed.` : undefined}
        />

        <button
          type="button"
          onClick={() => setAmount(owed.toFixed(2))}
          className="self-start text-[13px] font-bold text-jade-700 transition-colors hover:text-jade-800"
        >
          Pay off the full {money(owed)}
        </button>

        <SelectField label="How did they pay?" value={method} onChange={(e) => setMethod(e.target.value)}>
          <option value="CASH">Cash</option>
          <option value="TRANSFER">Bank transfer</option>
          <option value="OTHER">Other</option>
        </SelectField>

        <Field
          label="Note"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="Optional — e.g. part payment for July"
        />

        {valid && (
          <div className="flex items-center justify-between rounded-md bg-paper px-3.5 py-3 text-sm">
            <span className="font-bold text-muted-600">Balance after this</span>
            <span className={cx('font-extrabold tabular', remaining > 0 ? 'text-amber-700' : 'text-jade-700')}>
              {remaining > 0 ? money(remaining) : 'Fully settled'}
            </span>
          </div>
        )}

        {error && <Alert>{error}</Alert>}
      </div>
    </Modal>
  );
}

/* ------------------------------------------------------------------ Edit */

function EditModal({
  account,
  onClose,
  onDone,
}: {
  account: CustomerAccountDetail;
  onClose: () => void;
  onDone: () => void;
}) {
  const [name, setName] = useState(account.name);
  const [phone, setPhone] = useState(account.phone ?? '');
  const [note, setNote] = useState(account.note ?? '');
  const [error, setError] = useState<string | null>(null);

  const saveMutation = useMutation({
    mutationFn: async () => (await api.patch(`/customers/${account.id}`, { name, phone, note })).data,
    onSuccess: onDone,
    onError: (err) => setError(apiErrorMessage(err, 'Could not save those details')),
  });

  return (
    <Modal
      title="Edit customer"
      onClose={onClose}
      width="max-w-md"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={() => name.trim() && saveMutation.mutate()} disabled={!name.trim() || saveMutation.isPending}>
            {saveMutation.isPending ? 'Saving…' : 'Save changes'}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <Field label="Name" value={name} onChange={(e) => setName(e.target.value)} autoFocus />
        <Field label="Phone" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="Optional" />
        <Field label="Note" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Optional" />
        {error && <Alert>{error}</Alert>}
      </div>
    </Modal>
  );
}

/* ---------------------------------------------------------------- Delete */

function DeleteModal({
  account,
  onClose,
  onDone,
}: {
  account: CustomerAccountDetail;
  onClose: () => void;
  onDone: () => void;
}) {
  const [error, setError] = useState<string | null>(null);

  const deleteMutation = useMutation({
    mutationFn: async () => (await api.delete(`/customers/${account.id}`)).data,
    onSuccess: onDone,
    onError: (err) => setError(apiErrorMessage(err, 'Could not delete this customer')),
  });

  return (
    <Modal
      title={`Delete ${account.name}?`}
      onClose={onClose}
      width="max-w-md"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={() => deleteMutation.mutate()} disabled={deleteMutation.isPending}>
            {deleteMutation.isPending ? 'Deleting…' : 'Delete customer'}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <p className="text-sm text-muted-600">
          Their account and payment history will be removed. Past sales stay in your books and receipts still show their
          name, but those sales will no longer be linked to a customer.
        </p>
        {error && <Alert>{error}</Alert>}
      </div>
    </Modal>
  );
}
