import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { KeyRound, Plus, ShieldCheck, Trash2, UserRound, Users } from 'lucide-react';
import { api, apiErrorMessage } from '../lib/api';
import { dateTime } from '../lib/format';
import { useAuth } from '../context/AuthContext';
import {
  Alert,
  Badge,
  Button,
  EmptyState,
  Field,
  Modal,
  SelectField,
  Skeleton,
  TableFrame,
  Td,
  Th,
  Thead,
  cx,
} from '../components/ui';
import type { Role, User } from '../types';

export default function UsersPage() {
  const { user: currentUser } = useAuth();
  const queryClient = useQueryClient();
  const [formOpen, setFormOpen] = useState(false);
  const [passwordTarget, setPasswordTarget] = useState<User | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<User | null>(null);

  const usersQuery = useQuery({
    queryKey: ['users'],
    queryFn: async () => (await api.get<User[]>('/users')).data,
  });

  const toggleActiveMutation = useMutation({
    mutationFn: async ({ id, active }: { id: string; active: boolean }) =>
      (await api.patch(`/users/${id}`, { active })).data,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['users'] }),
  });

  const users = usersQuery.data ?? [];

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-500">
          <span className="font-bold text-body">{users.filter((u) => u.active).length}</span> active ·{' '}
          {users.filter((u) => u.role === 'ADMIN').length} owner
          {users.filter((u) => u.role === 'ADMIN').length === 1 ? '' : 's'}
        </p>
        <Button onClick={() => setFormOpen(true)}>
          <Plus size={16} strokeWidth={2.5} />
          Add staff
        </Button>
      </div>

      {usersQuery.isLoading ? (
        <div className="flex flex-col gap-2">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-14" />
          ))}
        </div>
      ) : users.length === 0 ? (
        <div className="rounded-card border border-line-200 bg-surface">
          <EmptyState icon={<Users size={20} />} title="No staff accounts yet" />
        </div>
      ) : (
        <TableFrame>
          <Thead>
            <tr>
              <Th>Name</Th>
              <Th>Username</Th>
              <Th>Role</Th>
              <Th>Status</Th>
              <Th>Added</Th>
              <Th className="text-right">Actions</Th>
            </tr>
          </Thead>
          <tbody className="divide-y divide-line-100">
            {users.map((u) => {
              const isSelf = u.id === currentUser?.id;
              return (
                <tr key={u.id} className={cx('transition-colors hover:bg-paper/60', !u.active && 'opacity-60')}>
                  <Td>
                    <div className="flex items-center gap-2.5">
                      <span
                        className={cx(
                          'flex size-7 shrink-0 items-center justify-center rounded-full text-[11px] font-extrabold',
                          u.role === 'ADMIN' ? 'bg-ink-900 text-white' : 'bg-line-100 text-muted-600',
                        )}
                      >
                        {u.name
                          .split(' ')
                          .map((w) => w[0])
                          .slice(0, 2)
                          .join('')
                          .toUpperCase()}
                      </span>
                      <span className="font-bold">
                        {u.name}
                        {isSelf && <span className="ml-1.5 text-[11px] font-medium text-muted-400">you</span>}
                      </span>
                    </div>
                  </Td>
                  <Td className="font-mono text-[13px] text-muted-600">@{u.username}</Td>
                  <Td>
                    <span className="inline-flex items-center gap-1.5 text-[13px] font-bold text-muted-600">
                      {u.role === 'ADMIN' ? <ShieldCheck size={14} /> : <UserRound size={14} />}
                      {u.role === 'ADMIN' ? 'Owner' : 'Cashier'}
                    </span>
                  </Td>
                  <Td>
                    <Badge tone={u.active ? 'jade' : 'neutral'}>{u.active ? 'Active' : 'Disabled'}</Badge>
                  </Td>
                  <Td className="text-muted-500">{dateTime(u.createdAt)}</Td>
                  <Td>
                    <div className="flex items-center justify-end gap-1">
                      <button
                        onClick={() => setPasswordTarget(u)}
                        title="Set a new password"
                        className="rounded-md p-2 text-muted-500 transition-colors hover:bg-line-100 hover:text-body"
                      >
                        <KeyRound size={15} />
                      </button>
                      <button
                        onClick={() => toggleActiveMutation.mutate({ id: u.id, active: !u.active })}
                        disabled={isSelf}
                        title={isSelf ? "You can't disable your own account" : u.active ? 'Disable' : 'Enable'}
                        className="rounded-md px-2.5 py-1.5 text-[13px] font-bold text-muted-600 transition-colors hover:bg-line-100 hover:text-body disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent"
                      >
                        {u.active ? 'Disable' : 'Enable'}
                      </button>
                      {/* Deliberately distinct from Disable above: this one
                          removes the account for good. */}
                      <button
                        onClick={() => setDeleteTarget(u)}
                        disabled={isSelf}
                        title={isSelf ? "You can't delete your own account" : 'Delete this account permanently'}
                        className="rounded-md p-2 text-muted-500 transition-colors hover:bg-red-50 hover:text-red-600 disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent disabled:hover:text-muted-500"
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>
                  </Td>
                </tr>
              );
            })}
          </tbody>
        </TableFrame>
      )}

      {formOpen && <AddStaffModal onClose={() => setFormOpen(false)} />}
      {passwordTarget && <PasswordModal user={passwordTarget} onClose={() => setPasswordTarget(null)} />}
      {deleteTarget && <DeleteStaffModal user={deleteTarget} onClose={() => setDeleteTarget(null)} />}
    </div>
  );
}

/** Deleting a staff account is permanent, so it asks for the username to be
    typed out rather than relying on a single click landing in the right row. */
function DeleteStaffModal({ user, onClose }: { user: User; onClose: () => void }) {
  const queryClient = useQueryClient();
  const [confirmText, setConfirmText] = useState('');
  const [error, setError] = useState<string | null>(null);

  const deleteMutation = useMutation({
    mutationFn: async () => (await api.delete(`/users/${user.id}`)).data,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['users'] });
      onClose();
    },
    onError: (err) => setError(apiErrorMessage(err, 'Could not delete this account')),
  });

  const confirmed = confirmText.trim().toLowerCase() === user.username.toLowerCase();

  return (
    <Modal
      title={`Delete ${user.name}?`}
      description={`@${user.username} · ${user.role === 'ADMIN' ? 'Owner' : 'Cashier'}`}
      onClose={onClose}
      width="max-w-md"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={() => confirmed && deleteMutation.mutate()} disabled={!confirmed || deleteMutation.isPending}>
            {deleteMutation.isPending ? 'Deleting…' : 'Delete account'}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <p className="text-sm text-muted-600">
          They will no longer be able to sign in, and the account disappears from this list for good.{' '}
          <span className="font-bold text-body">Your books are not affected</span> — their past sales, stock changes and
          activity history stay exactly as they are, still showing their name.
        </p>
        <Field
          label={`Type ${user.username} to confirm`}
          value={confirmText}
          onChange={(e) => setConfirmText(e.target.value)}
          autoFocus
        />
        {error && <Alert>{error}</Alert>}
      </div>
    </Modal>
  );
}

function AddStaffModal({ onClose }: { onClose: () => void }) {
  const queryClient = useQueryClient();
  const [name, setName] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<Role>('SALES');
  const [error, setError] = useState<string | null>(null);

  const createMutation = useMutation({
    mutationFn: async () => (await api.post('/users', { name, username, password, role })).data,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['users'] });
      onClose();
    },
    onError: (err) => setError(apiErrorMessage(err, 'Could not create this account')),
  });

  const canSubmit = name.trim() && username.trim().length >= 3 && password.length >= 6;

  return (
    <Modal
      title="Add staff"
      description="They sign in with the username and password you set here."
      onClose={onClose}
      width="max-w-md"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={() => canSubmit && createMutation.mutate()} disabled={!canSubmit || createMutation.isPending}>
            {createMutation.isPending ? 'Creating…' : 'Create account'}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <Field label="Full name" value={name} onChange={(e) => setName(e.target.value)} autoFocus />
        <Field
          label="Username"
          value={username}
          onChange={(e) => setUsername(e.target.value.toLowerCase().replace(/\s/g, ''))}
          hint="At least 3 characters. This is what they type to sign in."
        />
        <Field
          label="Password"
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          hint="At least 6 characters."
        />
        <SelectField label="Role" value={role} onChange={(e) => setRole(e.target.value as Role)}>
          <option value="SALES">Cashier — checkout, products and their own sales</option>
          <option value="ADMIN">Owner — full access including staff and backups</option>
        </SelectField>
        {error && <Alert>{error}</Alert>}
      </div>
    </Modal>
  );
}

function PasswordModal({ user, onClose }: { user: User; onClose: () => void }) {
  const queryClient = useQueryClient();
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);

  const updateMutation = useMutation({
    mutationFn: async () => (await api.patch(`/users/${user.id}`, { password })).data,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['users'] });
      onClose();
    },
    onError: (err) => setError(apiErrorMessage(err, 'Could not update the password')),
  });

  return (
    <Modal
      title="Set a new password"
      description={`${user.name} · @${user.username}`}
      onClose={onClose}
      width="max-w-md"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={() => updateMutation.mutate()} disabled={password.length < 6 || updateMutation.isPending}>
            {updateMutation.isPending ? 'Saving…' : 'Set password'}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <Field
          label="New password"
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          autoFocus
          hint="At least 6 characters. Tell them what you set — they can't reset it themselves."
        />
        {error && <Alert>{error}</Alert>}
      </div>
    </Modal>
  );
}
