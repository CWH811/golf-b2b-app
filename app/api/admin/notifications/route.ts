import { NextResponse } from 'next/server';
import { getAdminUser, isOwnerUser } from '../auth';
import { logger } from '@/lib/logger';

// Step 3: undelivered order notifications for the admin panel.
// RLS already restricts order_notifications reads to admins; the
// owner check matches every other admin route.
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
        kind: row.kind,
        recipient: row.recipient,
        subject: row.subject,
        status: row.status,
        error: row.error,
        created_at: row.created_at,
      };
    });

    return NextResponse.json({ notifications });
  } catch (error: unknown) {
    const message =
      error instanceof Error ? error.message : 'Failed to load notifications';
    logger.error('Failed to load order notifications', { error: message });
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
