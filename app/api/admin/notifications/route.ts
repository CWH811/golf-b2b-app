import { NextResponse } from 'next/server';
import { getAdminUser, isOwnerUser } from '../auth';
import { logger } from '@/lib/logger';

// Undelivered notifications for the admin panel: order emails
// (Step 3) plus account emails (signup-request alert,
// account-approved). RLS already restricts both tables to
// admins; the owner check matches every other admin route.
// account_notifications may not exist yet (migration
// 20261217000000 pending) — that read degrades to an empty list
// instead of failing the whole panel.
export async function GET() {
  try {
    const { supabase, user, error: authError } = await getAdminUser();
    if (authError || !user || !isOwnerUser(user)) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { data, error } = await supabase
      .from('order_notifications')
      .select(
        'id, order_id, kind, recipient, subject, status, error, created_at, orders(order_number)'
      )
      .neq('status', 'sent')
      .order('created_at', { ascending: false })
      .limit(50);

    if (error) {
      throw error;
    }

    const notifications = (data ?? []).map((row) => {
      const order = row.orders as
        | { order_number: string | null }
        | { order_number: string | null }[]
        | null;
      return {
        id: row.id,
        order_id: row.order_id,
        order_number: Array.isArray(order)
          ? order[0]?.order_number ?? null
          : order?.order_number ?? null,
        user_id: null,
        kind: row.kind,
        recipient: row.recipient,
        subject: row.subject,
        status: row.status,
        error: row.error,
        created_at: row.created_at,
      };
    });

    // Account notifications, best-effort (table may not exist
    // until its migration is applied).
    let accountNotifications: typeof notifications = [];
    try {
      const { data: accountData, error: accountError } = await supabase
        .from('account_notifications')
        .select(
          'id, user_id, kind, recipient, subject, status, error, created_at'
        )
        .neq('status', 'sent')
        .order('created_at', { ascending: false })
        .limit(50);
      if (accountError) {
        logger.error('Failed to load account notifications', {
          error: accountError.message,
        });
      } else {
        accountNotifications = (accountData ?? []).map((row) => ({
          id: row.id,
          order_id: null,
          order_number: null,
          user_id: row.user_id,
          kind: row.kind,
          recipient: row.recipient,
          subject: row.subject,
          status: row.status,
          error: row.error,
          created_at: row.created_at,
        }));
      }
    } catch (accountLoadError) {
      logger.error('Failed to load account notifications', {
        error:
          accountLoadError instanceof Error
            ? accountLoadError.message
            : 'unknown error',
      });
    }

    const merged = [...notifications, ...accountNotifications]
      .sort((a, b) => b.created_at.localeCompare(a.created_at))
      .slice(0, 50);
    return NextResponse.json({ notifications: merged });
  } catch (error: unknown) {
    const message =
      error instanceof Error ? error.message : 'Failed to load notifications';
    logger.error('Failed to load order notifications', { error: message });
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
