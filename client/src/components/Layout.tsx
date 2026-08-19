import { useEffect, useRef, useState } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import {
  Archive,
  ChevronDown,
  ClipboardList,
  DatabaseBackup,
  LayoutGrid,
  LogOut,
  type LucideIcon,
  Receipt,
  ScanBarcode,
  Scissors,
  Settings,
  Users,
  UsersRound,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useShopTitle } from '../lib/useShopName';
import { useFabricEnabled } from '../modules/fabric/useFabric';
import { cx } from './ui';
import type { Role } from '../types';

interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  roles?: Role[];
  /** Belongs to an optional module and only appears once it is switched on. */
  module?: 'fabric';
}

const primaryNav: NavItem[] = [
  { to: '/pos', label: 'Checkout', icon: ScanBarcode },
  { to: '/inventory', label: 'Products', icon: Archive },
  { to: '/fabric', label: 'Fabric', icon: Scissors, module: 'fabric' },
  { to: '/sales', label: 'Sales', icon: Receipt },
  { to: '/dashboard', label: 'Dashboard', icon: LayoutGrid, roles: ['ADMIN'] },
];

const manageNav: NavItem[] = [
  // Not admin-only: a customer can walk in and settle a debt with whoever is
  // at the till. Editing and deleting are still gated inside the page.
  { to: '/customers', label: 'Customers', icon: UsersRound },
  { to: '/users', label: 'Staff', icon: Users, roles: ['ADMIN'] },
  { to: '/audit', label: 'Activity', icon: ClipboardList, roles: ['ADMIN'] },
  { to: '/backups', label: 'Backups', icon: DatabaseBackup, roles: ['ADMIN'] },
  { to: '/settings', label: 'Settings', icon: Settings, roles: ['ADMIN'] },
];

function NavSection({
  items,
  role,
  label,
  fabricEnabled,
}: {
  items: NavItem[];
  role: Role;
  label?: string;
  fabricEnabled: boolean;
}) {
  const visible = items.filter(
    (item) => (!item.roles || item.roles.includes(role)) && (item.module !== 'fabric' || fabricEnabled),
  );
  if (visible.length === 0) return null;

  return (
    <div>
      {label && (
        <p className="mb-1.5 px-3 text-[10px] font-bold uppercase tracking-[0.11em] text-white/30">{label}</p>
      )}
      <div className="flex flex-col gap-0.5">
        {visible.map(({ to, label: text, icon: Icon }) => (
          <NavLink
            key={to}
            to={to}
            className={({ isActive }) =>
              cx(
                'group relative flex items-center gap-3 rounded-md px-3 py-2 text-sm font-semibold transition-colors',
                isActive ? 'bg-white/10 text-white' : 'text-white/55 hover:bg-white/5 hover:text-white/90',
              )
            }
          >
            {({ isActive }) => (
              <>
                <span
                  className={cx(
                    'absolute left-0 top-1/2 h-4 w-[3px] -translate-y-1/2 rounded-r-full bg-jade-500 transition-opacity',
                    isActive ? 'opacity-100' : 'opacity-0',
                  )}
                />
                <Icon size={17} strokeWidth={2.1} className="shrink-0" />
                {text}
              </>
            )}
          </NavLink>
        ))}
      </div>
    </div>
  );
}

function UserMenu() {
  const { user, logout } = useAuth();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onClick = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', onClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onClick);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  if (!user) return null;
  const initials = user.name
    .split(' ')
    .map((w) => w[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();

  return (
    <div className="relative" ref={ref}>
      <button
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="flex w-full items-center gap-2.5 rounded-md p-2 text-left transition-colors hover:bg-white/5"
      >
        <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-jade-600 text-xs font-bold text-white">
          {initials}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[13px] font-bold text-white/90">{user.name}</span>
          <span className="block text-[11px] font-medium text-white/40">
            {user.role === 'ADMIN' ? 'Owner' : 'Cashier'}
          </span>
        </span>
        <ChevronDown size={15} className={cx('shrink-0 text-white/40 transition-transform', open && 'rotate-180')} />
      </button>

      {open && (
        <div className="absolute bottom-full left-0 mb-2 w-full overflow-hidden rounded-lg border border-line-200 bg-surface py-1 shadow-lift">
          <div className="border-b border-line-100 px-3 py-2">
            <p className="text-[13px] font-bold text-body">{user.name}</p>
            <p className="font-mono text-[11px] text-muted-500">@{user.username}</p>
          </div>
          <button
            onClick={logout}
            className="flex w-full items-center gap-2.5 px-3 py-2 text-sm font-semibold text-red-600 transition-colors hover:bg-red-50"
          >
            <LogOut size={15} />
            Sign out
          </button>
        </div>
      )}
    </div>
  );
}

export default function Layout() {
  const { user } = useAuth();
  const location = useLocation();
  // All three hooks run before the early return below — order has to stay stable.
  const current = [...primaryNav, ...manageNav].find((item) => location.pathname.startsWith(item.to));
  const shopName = useShopTitle(current?.label);
  const fabricEnabled = useFabricEnabled();
  if (!user) return null;

  return (
    <div className="flex h-full">
      <aside className="hidden w-[236px] shrink-0 flex-col gap-6 bg-ink-900 p-3 md:flex">
        <div className="flex items-center gap-2.5 px-2 pt-2">
          <span className="flex size-8 items-center justify-center rounded-md bg-jade-600 text-sm font-extrabold text-white">
            ₦
          </span>
          <span className="truncate text-[15px] font-extrabold tracking-tight text-white">{shopName}</span>
        </div>

        <nav className="flex flex-1 flex-col gap-6 overflow-y-auto">
          <NavSection items={primaryNav} role={user.role} fabricEnabled={fabricEnabled} />
          <NavSection items={manageNav} role={user.role} label="Manage" fabricEnabled={fabricEnabled} />
        </nav>

        <UserMenu />
      </aside>

      {/* Mobile bar — a till is desktop-first, but the owner checks it on a phone. */}
      <div className="fixed inset-x-0 bottom-0 z-40 flex items-center gap-1 overflow-x-auto border-t border-ink-800 bg-ink-900 px-2 py-1.5 md:hidden">
        {[...primaryNav, ...manageNav]
          .filter(
            (item) =>
              (!item.roles || item.roles.includes(user.role)) && (item.module !== 'fabric' || fabricEnabled),
          )
          .map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              className={({ isActive }) =>
                cx(
                  'flex min-w-[64px] flex-col items-center gap-1 rounded-md px-2 py-1.5 text-[10px] font-bold transition-colors',
                  isActive ? 'bg-white/10 text-white' : 'text-white/50',
                )
              }
            >
              <Icon size={18} strokeWidth={2.1} />
              {label}
            </NavLink>
          ))}
      </div>

      <div className="flex min-w-0 flex-1 flex-col overflow-y-auto pb-16 md:pb-0">
        <header className="sticky top-0 z-30 flex h-14 shrink-0 items-center border-b border-line-200 bg-paper/85 px-5 backdrop-blur-md md:px-8">
          <h1 className="text-[15px] font-extrabold tracking-tight text-body">{current?.label ?? shopName}</h1>
        </header>
        <main className="flex-1 px-5 py-6 md:px-8">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
