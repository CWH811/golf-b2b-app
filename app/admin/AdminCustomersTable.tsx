'use client';

// Step 4 admin customers: approval queue + account management.
// Approve/disable/re-enable, assign or create organizations, and
// per-customer / per-organization order history. All mutations go
// through the owner-gated /api/admin/customers route and are
// audit-logged server-side.

import { useCallback, useEffect, useState } from 'react';
import { toast } from 'sonner';
import type { ApprovalStatus } from '@/lib/profile';
import type { OrderRollup } from '@/lib/customers';
import {
  ESTIMATED_PRICE_SHORT_LABEL,
  formatMoney,
} from '@/lib/pricing';

export type AdminCustomer = {
  userId: string;
  email: string | null;
  fullName: string | null;
  phone: string | null;
  companyName: string | null;
  organizationId: string | null;
  organizationName: string | null;
  approvalStatus: ApprovalStatus;
  createdAt: string | null;
  orders: OrderRollup;
};

export type AdminOrganization = {
  id: string;
  name: string | null;
  createdAt: string | null;
  memberCount: number;
  orders: OrderRollup;
};

const STATUS_STYLES: Record<ApprovalStatus, string> = {
  approved: 'bg-[#39FF14]/15 text-[#39FF14]',
  pending: 'bg-amber-400/15 text-amber-300',
  disabled: 'bg-red-500/15 text-red-300',
};

function formatDate(value: string | null): string {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? '—'
    : date.toLocaleDateString(undefined, {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
      });
}

function OrderHistory({ rollup }: { rollup: OrderRollup }) {
  if (rollup.orderCount === 0) {
    return <p className="text-xs text-slate-500">No orders yet.</p>;
  }
  return (
    <div className="space-y-1">
      <p className="text-xs text-slate-400">
        {rollup.orderCount} order{rollup.orderCount === 1 ? '' : 's'} ·{' '}
        {formatMoney(rollup.totalSpent)} estimated total · last{' '}
        {formatDate(rollup.lastOrderAt)}
      </p>
      <ul className="space-y-0.5">
        {rollup.recentOrders.map((order) => (
          <li
            key={order.id}
            className="flex flex-wrap gap-x-3 text-xs text-slate-500"
          >
            <span className="font-mono text-slate-300">
              {order.orderNumber ?? order.id.slice(0, 8)}
            </span>
            <span>{formatDate(order.createdAt)}</span>
            <span className="uppercase">{order.status}</span>
            <span>
              {ESTIMATED_PRICE_SHORT_LABEL} {formatMoney(order.total)}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function AdminCustomersTable({
  searchQuery,
}: {
  searchQuery: string;
}) {
  const [customers, setCustomers] = useState<AdminCustomer[]>([]);
  const [organizations, setOrganizations] = useState<AdminOrganization[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyUserId, setBusyUserId] = useState<string | null>(null);
  const [newOrgName, setNewOrgName] = useState('');
  const [expandedUserId, setExpandedUserId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await fetch('/api/admin/customers');
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || 'Unable to load customers');
      }
      setCustomers(data.customers ?? []);
      setOrganizations(data.organizations ?? []);
    } catch (loadError) {
      setError(
        loadError instanceof Error
          ? loadError.message
          : 'Unable to load customers'
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timeoutId = window.setTimeout(() => {
      void load();
    }, 0);
    return () => window.clearTimeout(timeoutId);
  }, [load]);

  const runAction = useCallback(
    async (body: Record<string, unknown>, successMessage: string) => {
      const response = await fetch('/api/admin/customers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || 'Action failed');
      }
      toast.success(successMessage);
      await load();
    },
    [load]
  );

  const handleStatus = async (
    customer: AdminCustomer,
    action: 'approve' | 'disable' | 're_enable'
  ) => {
    setBusyUserId(customer.userId);
    try {
      await runAction(
        { action, userId: customer.userId },
        action === 'disable'
          ? 'Customer disabled.'
          : 'Customer approved.'
      );
    } catch (actionError) {
      toast.error(
        actionError instanceof Error ? actionError.message : 'Action failed'
      );
    } finally {
      setBusyUserId(null);
    }
  };

  const handleAssignOrg = async (
    customer: AdminCustomer,
    organizationId: string
  ) => {
    setBusyUserId(customer.userId);
    try {
      await runAction(
        {
          action: 'assign_org',
          userId: customer.userId,
          organizationId: organizationId || null,
        },
        organizationId
          ? 'Organization assigned.'
          : 'Organization unassigned.'
      );
    } catch (actionError) {
      toast.error(
        actionError instanceof Error ? actionError.message : 'Action failed'
      );
    } finally {
      setBusyUserId(null);
    }
  };

  const handleCreateOrg = async (assignUserId?: string) => {
    const name = newOrgName.trim();
    if (!name) {
      toast.error('Enter an organization name first.');
      return;
    }
    try {
      await runAction(
        { action: 'create_org', name, assignUserId: assignUserId ?? null },
        'Organization created.'
      );
      setNewOrgName('');
    } catch (actionError) {
      toast.error(
        actionError instanceof Error ? actionError.message : 'Action failed'
      );
    }
  };

  const query = searchQuery.trim().toLowerCase();
  const visibleCustomers = query
    ? customers.filter((customer) =>
        [
          customer.fullName,
          customer.companyName,
          customer.email,
          customer.phone,
          customer.organizationName,
          customer.approvalStatus,
        ]
          .filter(Boolean)
          .some((value) => value!.toLowerCase().includes(query))
      )
    : customers;
  const pendingCount = customers.filter(
    (customer) => customer.approvalStatus === 'pending'
  ).length;

  return (
    <section className="rounded-2xl border border-white/10 bg-[#1b1d20]/95 p-6 shadow-[0_12px_45px_rgba(0,0,0,0.35)]">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-white">Customers</h2>
          <p className="mt-1 text-sm text-slate-400">
            {pendingCount > 0
              ? `${pendingCount} account${pendingCount === 1 ? '' : 's'} awaiting approval. Pending customers can browse the catalog but cannot scan or order.`
              : 'No accounts awaiting approval.'}
          </p>
        </div>
        <button
          type="button"
          onClick={() => void load()}
          className="rounded-full bg-white/5 px-4 py-2 text-sm font-semibold text-slate-300 transition hover:bg-white/10"
        >
          Refresh
        </button>
      </div>

      {/* Create organization */}
      <div className="mt-4 flex flex-wrap gap-2">
        <input
          type="text"
          value={newOrgName}
          onChange={(event) => setNewOrgName(event.target.value)}
          placeholder="New organization (course) name…"
          aria-label="New organization name"
          className="min-w-56 flex-1 rounded-xl border border-white/10 bg-[#161719] px-4 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-[#39FF14]/40 focus:outline-none"
        />
        <button
          type="button"
          onClick={() => void handleCreateOrg()}
          className="rounded-xl bg-[#39FF14] px-4 py-2.5 text-sm font-bold uppercase tracking-wide text-black transition hover:bg-[#32e012]"
        >
          Create Organization
        </button>
      </div>

      {organizations.length > 0 && (
        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {organizations.map((org) => (
            <div
              key={org.id}
              className="rounded-xl border border-white/10 bg-black/20 p-4"
            >
              <p className="font-semibold text-white">
                {org.name ?? 'Unnamed organization'}
              </p>
              <p className="mt-0.5 text-xs text-slate-500">
                {org.memberCount} member{org.memberCount === 1 ? '' : 's'}
              </p>
              <div className="mt-2">
                <OrderHistory rollup={org.orders} />
              </div>
            </div>
          ))}
        </div>
      )}

      {loading ? (
        <p className="mt-6 text-sm text-slate-400">Loading customers…</p>
      ) : error ? (
        <div className="mt-6 rounded-xl border border-red-500/40 bg-red-500/10 px-4 py-3 text-sm text-red-300">
          {error}
        </div>
      ) : visibleCustomers.length === 0 ? (
        <p className="mt-6 text-sm text-slate-400">
          {customers.length === 0
            ? 'No customer accounts yet.'
            : 'No customers match your search.'}
        </p>
      ) : (
        <ul className="mt-6 space-y-3">
          {visibleCustomers.map((customer) => {
            const busy = busyUserId === customer.userId;
            const expanded = expandedUserId === customer.userId;
            return (
              <li
                key={customer.userId}
                className="rounded-xl border border-white/10 bg-black/20 p-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-semibold text-white">
                      {customer.fullName ?? 'Unnamed customer'}
                      <span
                        className={`ml-2 rounded-full px-2.5 py-0.5 text-[0.65rem] font-bold uppercase tracking-[0.14em] ${STATUS_STYLES[customer.approvalStatus]}`}
                      >
                        {customer.approvalStatus}
                      </span>
                    </p>
                    <p className="mt-1 text-sm text-slate-400">
                      {customer.companyName ?? 'No course/company'}
                      {customer.organizationName
                        ? ` · ${customer.organizationName}`
                        : ''}
                    </p>
                    <p className="mt-0.5 text-xs text-slate-500">
                      {customer.email ?? 'No email'}
                      {customer.phone ? ` · ${customer.phone}` : ''} ·
                      signed up {formatDate(customer.createdAt)}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {customer.approvalStatus !== 'approved' && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          void handleStatus(
                            customer,
                            customer.approvalStatus === 'disabled'
                              ? 're_enable'
                              : 'approve'
                          )
                        }
                        className="rounded-full bg-[#39FF14] px-3.5 py-1.5 text-xs font-bold uppercase tracking-wide text-black transition hover:bg-[#32e012] disabled:opacity-60"
                      >
                        {customer.approvalStatus === 'disabled'
                          ? 'Re-enable'
                          : 'Approve'}
                      </button>
                    )}
                    {customer.approvalStatus !== 'disabled' && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleStatus(customer, 'disable')}
                        className="rounded-full border border-red-500/40 px-3.5 py-1.5 text-xs font-bold uppercase tracking-wide text-red-300 transition hover:bg-red-500/10 disabled:opacity-60"
                      >
                        Disable
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedUserId(expanded ? null : customer.userId)
                      }
                      className="rounded-full bg-white/5 px-3.5 py-1.5 text-xs font-semibold text-slate-300 transition hover:bg-white/10"
                    >
                      {expanded ? 'Hide orders' : 'Order history'}
                    </button>
                  </div>
                </div>

                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <label
                    htmlFor={`org-${customer.userId}`}
                    className="text-xs font-semibold uppercase tracking-[0.14em] text-slate-500"
                  >
                    Organization
                  </label>
                  <select
                    id={`org-${customer.userId}`}
                    value={customer.organizationId ?? ''}
                    disabled={busy}
                    onChange={(event) =>
                      void handleAssignOrg(customer, event.target.value)
                    }
                    className="rounded-lg border border-white/10 bg-[#161719] px-3 py-1.5 text-sm text-white focus:border-[#39FF14]/40 focus:outline-none disabled:opacity-60"
                  >
                    <option value="">None</option>
                    {organizations.map((org) => (
                      <option key={org.id} value={org.id}>
                        {org.name ?? 'Unnamed organization'}
                      </option>
                    ))}
                  </select>
                  {newOrgName.trim() && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleCreateOrg(customer.userId)}
                      className="rounded-full bg-[#007BFF]/15 px-3 py-1.5 text-xs font-semibold text-[#7db8ff] transition hover:bg-[#007BFF]/25 disabled:opacity-60"
                    >
                      Create “{newOrgName.trim()}” &amp; assign
                    </button>
                  )}
                </div>

                {expanded && (
                  <div className="mt-3 border-t border-white/10 pt-3">
                    <OrderHistory rollup={customer.orders} />
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
