import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { ArrowRight, Boxes, HandCoins, PackageCheck, Receipt, TrendingUp, Wallet } from 'lucide-react';
import { api } from '../lib/api';
import { money, moneyShort, qty } from '../lib/format';
import { Badge, Card, CardHeader, EmptyState, Skeleton, cx } from '../components/ui';
import { FabricDashboardCard } from '../modules/fabric/FabricPage';
import { useFabricEnabled } from '../modules/fabric/useFabric';
import type { DashboardSummary } from '../types';

function StatCard({
  label,
  value,
  hint,
  icon,
  emphasis,
}: {
  label: string;
  value: string;
  hint?: string;
  icon: React.ReactNode;
  emphasis?: boolean;
}) {
  return (
    <div
      className={cx(
        'rounded-card border p-5 shadow-raise',
        emphasis ? 'border-ink-800 bg-ink-900' : 'border-line-200 bg-surface',
      )}
    >
      <div className="flex items-center gap-2">
        <span className={cx(emphasis ? 'text-jade-500' : 'text-muted-400')}>{icon}</span>
        <p
          className={cx(
            'text-[11px] font-bold uppercase tracking-[0.07em]',
            emphasis ? 'text-white/50' : 'text-muted-500',
          )}
        >
          {label}
        </p>
      </div>
      <p
        className={cx(
          'mt-3 text-[28px] font-extrabold leading-none tracking-tight tabular',
          emphasis ? 'text-white' : 'text-body',
        )}
      >
        {value}
      </p>
      {hint && <p className={cx('mt-2 text-xs', emphasis ? 'text-white/40' : 'text-muted-500')}>{hint}</p>}
    </div>
  );
}

export default function DashboardPage() {
  const { data, isLoading, error } = useQuery({
    queryKey: ['dashboard-summary'],
    queryFn: async () => (await api.get<DashboardSummary>('/dashboard/summary')).data,
    refetchInterval: 60_000,
  });
  // Runs before the early returns below — hook order has to stay stable.
  const fabricEnabled = useFabricEnabled();

  if (isLoading) {
    return (
      <div className="flex flex-col gap-5">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-[124px]" />
          ))}
        </div>
        <Skeleton className="h-64" />
      </div>
    );
  }

  if (error || !data) {
    return (
      <Card>
        <EmptyState
          icon={<TrendingUp size={20} />}
          title="Couldn't load the dashboard"
          hint="Check that the server is running, then refresh the page."
        />
      </Card>
    );
  }

  const avgSale = data.todaySalesCount > 0 ? Number(data.todaySalesTotal) / data.todaySalesCount : 0;

  return (
    <div className="flex flex-col gap-5">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          emphasis
          label="Sold today"
          value={money(data.todaySalesTotal)}
          hint={
            data.todaySalesCount > 0
              ? `${data.todaySalesCount} sale${data.todaySalesCount === 1 ? '' : 's'} · ${money(avgSale)} average`
              : 'No sales rung up yet today'
          }
          icon={<Wallet size={15} />}
        />
        <StatCard
          label="Transactions"
          value={String(data.todaySalesCount)}
          hint="Completed today"
          icon={<Receipt size={15} />}
        />
        <StatCard
          label="Products"
          value={String(data.totalActiveParts)}
          hint="Active in the catalogue"
          icon={<Boxes size={15} />}
        />
        <StatCard
          label="Stock value"
          value={moneyShort(data.inventoryCostValue)}
          hint="At cost price"
          icon={<PackageCheck size={15} />}
        />
      </div>

      {/* Money that has left the shelves but not come back as cash. Only
          shown when somebody actually owes, so it stays meaningful. */}
      {Number(data.customerCreditOwed) > 0 && (
        <Link
          to="/customers"
          className="group flex flex-wrap items-center justify-between gap-3 rounded-card border border-amber-100 bg-amber-50 px-5 py-4 transition-colors hover:border-amber-200"
        >
          <div className="flex items-center gap-3">
            <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-amber-600/10 text-amber-700">
              <HandCoins size={17} />
            </span>
            <div>
              <p className="text-[11px] font-bold uppercase tracking-[0.07em] text-amber-800/70">Owed to you</p>
              <p className="text-xs text-amber-800/70">
                {data.customersOwingCount} customer{data.customersOwingCount === 1 ? '' : 's'} buying on credit
              </p>
            </div>
          </div>
          <span className="flex items-center gap-2">
            <span className="text-[28px] font-extrabold leading-none tracking-tight text-amber-900 tabular">
              {money(data.customerCreditOwed)}
            </span>
            <ArrowRight size={17} className="text-amber-700 transition-transform group-hover:translate-x-0.5" />
          </span>
        </Link>
      )}

      {/* Renders nothing at all unless a shop sells cloth and some of it needs
          a decision today. */}
      {fabricEnabled && <FabricDashboardCard />}

      <Card>
        <CardHeader
          title="Needs restocking"
          action={
            <Link
              to="/inventory"
              className="inline-flex items-center gap-1 text-[13px] font-bold text-jade-600 transition-colors hover:text-jade-700"
            >
              Open products
              <ArrowRight size={14} />
            </Link>
          }
        />
        {data.lowStockParts.length === 0 ? (
          <EmptyState
            icon={<PackageCheck size={20} />}
            title="Everything is well stocked"
            hint="Products appear here once they drop to their restock level."
          />
        ) : (
          <ul className="divide-y divide-line-100">
            {data.lowStockParts.map((product) => {
              const out = product.quantity < 1;
              return (
                <li key={product.id} className="flex items-center gap-4 px-5 py-3">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-bold text-body">{product.name}</p>
                    <p className="font-mono text-[11px] text-muted-400">{product.sku}</p>
                  </div>

                  {/* The bar makes "how bad is it" readable without doing arithmetic. */}
                  <div className="hidden w-28 shrink-0 sm:block">
                    <div className="h-1.5 overflow-hidden rounded-full bg-line-100">
                      <div
                        className={cx('h-full rounded-full', out ? 'bg-red-600' : 'bg-amber-600')}
                        style={{
                          width: `${Math.max(4, Math.min(100, (product.quantity / Math.max(product.reorderLevel, 1)) * 100))}%`,
                        }}
                      />
                    </div>
                    <p className="mt-1 text-right text-[10px] text-muted-400">restock at {product.reorderLevel}</p>
                  </div>

                  <div className="w-28 shrink-0 text-right">
                    <Badge tone={out ? 'red' : 'amber'}>{out ? 'Out of stock' : `${qty(product.quantity)} left`}</Badge>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </Card>
    </div>
  );
}
