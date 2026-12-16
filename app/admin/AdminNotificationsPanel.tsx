'use client';

import type { AdminOrderNotification } from '@/src/lib/types/admin';

type NotificationsPanelProps = {
  notifications: AdminOrderNotification[];
  loading: boolean;
  loadError: string | null;
};

const KIND_LABELS: Record<string, string> = {
  new_order_admin: 'New-order alert',
  order_confirmation: 'Customer confirmation',
  order_status: 'Status update',
  signup_request_admin: 'Signup-request alert',
  account_approved: 'Account-approved email',
};

// Undelivered order + account emails (queued/failed) so a broken or
// unconfigured email provider is visible instead of silent. Rows
// clear from this panel once delivery succeeds (status = sent).
export function AdminNotificationsPanel({
  notifications,
  loading,
  loadError,
}: NotificationsPanelProps) {
  return (
    <section className="overflow-hidden rounded-2xl border border-white/10 bg-[#1b1d20]/95 shadow-[0_12px_45px_rgba(0,0,0,0.35)]">
      <div className="border-b border-white/10 px-5 py-4">
        <h2 className="text-lg font-semibold text-white">
          Undelivered Notifications
          {!loading && !loadError && notifications.length > 0 ? (
            <span className="ml-2 rounded-full border border-amber-500/20 bg-amber-500/10 px-2.5 py-0.5 text-xs font-semibold uppercase tracking-wide text-amber-400">
              {notifications.length}
            </span>
          ) : null}
        </h2>
        <p className="mt-1 text-sm text-slate-400">
          Order and account emails that have not been delivered. A &quot;provider_not_configured&quot;
          error means RESEND_API_KEY / NOTIFY_FROM_EMAIL are not set yet.
        </p>
      </div>
      <div className="px-5 py-4">
        {loading ? (
          <div className="h-10 rounded-lg bg-white/5 animate-pulse" />
        ) : loadError ? (
          <p className="text-sm text-red-400">{loadError}</p>
        ) : notifications.length === 0 ? (
          <p className="text-sm text-slate-400">
            All notifications have been delivered.
          </p>
        ) : (
          <ul className="divide-y divide-white/10">
            {notifications.map((notification) => (
              <li key={notification.id} className="py-3 text-sm">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-xs text-slate-400">
                    {notification.order_number ??
                      (notification.order_id
                        ? notification.order_id.slice(0, 8)
                        : 'account')}
                  </span>
                  <span className="rounded-full border border-amber-500/20 bg-amber-500/10 px-2.5 py-0.5 text-xs font-semibold uppercase tracking-wide text-amber-400">
                    {notification.status}
                  </span>
                  <span className="text-slate-200">
                    {KIND_LABELS[notification.kind] ?? notification.kind} to{' '}
                    {notification.recipient}
                  </span>
                  <span className="text-xs text-slate-500">
                    {new Date(notification.created_at).toLocaleString()}
                  </span>
                </div>
                <p className="mt-1 text-slate-400">{notification.subject}</p>
                {notification.error ? (
                  <p className="mt-1 font-mono text-xs text-red-400">
                    {notification.error}
                  </p>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
