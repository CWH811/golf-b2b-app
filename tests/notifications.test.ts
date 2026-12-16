import { describe, it, expect, vi } from 'vitest';
import {
  buildNewOrderNotifications,
  buildStatusNotification,
  confirmationEmailStatus,
  isEmailProviderConfigured,
  notifyReplyToEmail,
  orderNotifyEmail,
  sendOrderNotifications,
  type NotificationRpcClient,
  type OrderNotificationContext,
} from '@/lib/notifications';

const CONTEXT: OrderNotificationContext = {
  orderId: 'order-abc',
  orderNumber: 'GC-1001',
  total: 59.98,
  items: [
    {
      sku: 'GB-12',
      name: 'Golf Balls',
      quantity: 2,
      price_at_purchase: 29.99,
      line_total: 59.98,
    },
  ],
  customerEmail: 'customer@example.com',
  poNumber: 'PO-42',
  deliveryAddress: '1 Fairway Dr',
  notes: 'Gate code 1234',
};

function fakeClient(
  overrides: Partial<Record<string, { data: unknown; error: { message: string; code?: string } | null }>> = {}
) {
  const rpc = vi.fn(
    async (...call: [string, Record<string, unknown>]) =>
      overrides[call[0]] ?? {
        data: call[0] === 'queue_order_notification' ? 'notification-1' : null,
        error: null,
      }
  );
  return { client: { rpc } as NotificationRpcClient, rpc };
}

describe('buildNewOrderNotifications', () => {
  it('alerts Colin with line items, customer, and checkout fields', () => {
    const [admin] = buildNewOrderNotifications(CONTEXT, {});
    expect(admin.kind).toBe('new_order_admin');
    expect(admin.recipient).toBe('arrowheadcolin@gmail.com');
    expect(admin.subject).toContain('GC-1001');
    expect(admin.subject).toContain('$59.98');
    expect(admin.text).toContain('customer@example.com');
    expect(admin.text).toContain('Golf Balls (GB-12) x 2');
    expect(admin.text).toContain('PO number: PO-42');
    expect(admin.text).toContain('Delivery address: 1 Fairway Dr');
    expect(admin.text).toContain('Notes: Gate code 1234');
  });

  it('honors the ORDER_NOTIFY_EMAIL override', () => {
    expect(orderNotifyEmail({ ORDER_NOTIFY_EMAIL: 'ops@example.com' })).toBe(
      'ops@example.com'
    );
    const [admin] = buildNewOrderNotifications(CONTEXT, {
      ORDER_NOTIFY_EMAIL: 'ops@example.com',
    });
    expect(admin.recipient).toBe('ops@example.com');
  });

  it('sends the customer a confirmation', () => {
    const notifications = buildNewOrderNotifications(CONTEXT, {});
    expect(notifications).toHaveLength(2);
    expect(notifications[1].kind).toBe('order_confirmation');
    expect(notifications[1].recipient).toBe('customer@example.com');
    expect(notifications[1].subject).toContain('GC-1001');
  });

  it('skips the confirmation when the customer has no email', () => {
    const notifications = buildNewOrderNotifications(
      { ...CONTEXT, customerEmail: null },
      {}
    );
    expect(notifications).toHaveLength(1);
    expect(notifications[0].kind).toBe('new_order_admin');
  });
});

describe('buildStatusNotification', () => {
  it('builds a status email for the customer', () => {
    const notification = buildStatusNotification({ ...CONTEXT, status: 'shipped' });
    expect(notification?.kind).toBe('order_status');
    expect(notification?.recipient).toBe('customer@example.com');
    expect(notification?.subject).toBe('GCore order GC-1001 is now shipped');
  });

  it('returns null without a customer email or status', () => {
    expect(
      buildStatusNotification({ ...CONTEXT, customerEmail: null, status: 'shipped' })
    ).toBeNull();
    expect(buildStatusNotification(CONTEXT)).toBeNull();
  });
});

describe('sendOrderNotifications degradation', () => {
  it('logs and marks failed/provider_not_configured when no provider is set', async () => {
    const { client, rpc } = fakeClient();
    const fetchFn = vi.fn();

    const results = await sendOrderNotifications(
      client,
      CONTEXT.orderId,
      buildNewOrderNotifications(CONTEXT, {}),
      { env: {}, fetchFn: fetchFn as unknown as typeof fetch }
    );

    expect(fetchFn).not.toHaveBeenCalled();
    expect(results).toHaveLength(2);
    for (const result of results) {
      expect(result.status).toBe('failed');
      expect(result.error).toBe('provider_not_configured');
      expect(result.notificationId).toBe('notification-1');
    }
    const markCalls = rpc.mock.calls.filter(
      ([name]) => name === 'mark_order_notification'
    );
    expect(markCalls).toHaveLength(2);
    expect(markCalls[0][1]).toMatchObject({
      p_status: 'failed',
      p_error: 'provider_not_configured',
    });
  });

  it('requires both RESEND_API_KEY and NOTIFY_FROM_EMAIL', () => {
    expect(isEmailProviderConfigured({})).toBe(false);
    expect(isEmailProviderConfigured({ RESEND_API_KEY: 'key' })).toBe(false);
    expect(isEmailProviderConfigured({ NOTIFY_FROM_EMAIL: 'a@b.com' })).toBe(false);
    expect(
      isEmailProviderConfigured({
        RESEND_API_KEY: 'key',
        NOTIFY_FROM_EMAIL: 'a@b.com',
      })
    ).toBe(true);
  });

  it('delivers via Resend and marks sent when configured', async () => {
    const { client, rpc } = fakeClient();
    const fetchFn = vi.fn(async () => ({
      ok: true,
      status: 200,
      text: async () => '',
    }));

    const results = await sendOrderNotifications(
      client,
      CONTEXT.orderId,
      buildNewOrderNotifications(CONTEXT, {}),
      {
        env: { RESEND_API_KEY: 'test-key', NOTIFY_FROM_EMAIL: 'orders@gcoregolf.com' },
        fetchFn: fetchFn as unknown as typeof fetch,
      }
    );

    expect(results.every((result) => result.status === 'sent')).toBe(true);
    expect(fetchFn).toHaveBeenCalledTimes(2);
    const [url, init] = fetchFn.mock.calls[0] as unknown as [
      string,
      { headers: Record<string, string>; body: string },
    ];
    expect(url).toBe('https://api.resend.com/emails');
    expect(init.headers.Authorization).toBe('Bearer test-key');
    const payload = JSON.parse(init.body);
    expect(payload.from).toBe('orders@gcoregolf.com');
    expect(payload.to).toEqual(['arrowheadcolin@gmail.com']);
    // Replies forward to Colin; the From address has no mailbox.
    expect(payload.reply_to).toBe('arrowheadcolin@gmail.com');
    expect(payload.subject).toContain('GC-1001');

    const markCalls = rpc.mock.calls.filter(
      ([name]) => name === 'mark_order_notification'
    );
    expect(markCalls[0][1]).toMatchObject({ p_status: 'sent', p_error: null });
  });

  it('honors the NOTIFY_REPLY_TO_EMAIL override for reply_to', async () => {
    expect(notifyReplyToEmail({})).toBe('arrowheadcolin@gmail.com');
    expect(
      notifyReplyToEmail({ NOTIFY_REPLY_TO_EMAIL: 'ops@example.com' })
    ).toBe('ops@example.com');

    const { client } = fakeClient();
    const fetchFn = vi.fn(async () => ({
      ok: true,
      status: 200,
      text: async () => '',
    }));
    await sendOrderNotifications(
      client,
      CONTEXT.orderId,
      buildNewOrderNotifications(CONTEXT, {}),
      {
        env: {
          RESEND_API_KEY: 'test-key',
          NOTIFY_FROM_EMAIL: 'GCore <info@gcoregolf.com>',
          NOTIFY_REPLY_TO_EMAIL: 'ops@example.com',
        },
        fetchFn: fetchFn as unknown as typeof fetch,
      }
    );
    const [, init] = fetchFn.mock.calls[0] as unknown as [
      string,
      { body: string },
    ];
    const payload = JSON.parse(init.body);
    expect(payload.from).toBe('GCore <info@gcoregolf.com>');
    expect(payload.reply_to).toBe('ops@example.com');
  });

  it('marks failed with the provider status when Resend rejects', async () => {
    const { client } = fakeClient();
    const fetchFn = vi.fn(async () => ({
      ok: false,
      status: 422,
      text: async () => 'invalid from address',
    }));

    const results = await sendOrderNotifications(
      client,
      CONTEXT.orderId,
      buildNewOrderNotifications(CONTEXT, {}),
      {
        env: { RESEND_API_KEY: 'test-key', NOTIFY_FROM_EMAIL: 'orders@gcoregolf.com' },
        fetchFn: fetchFn as unknown as typeof fetch,
      }
    );

    expect(results[0].status).toBe('failed');
    expect(results[0].error).toContain('provider_error_422');
  });

  it('never throws, even when logging and delivery both blow up', async () => {
    const client: NotificationRpcClient = {
      rpc: vi.fn(async () => {
        throw new Error('database down');
      }),
    };
    const fetchFn = vi.fn(async () => {
      throw new Error('network down');
    });

    const results = await sendOrderNotifications(
      client,
      CONTEXT.orderId,
      buildNewOrderNotifications(CONTEXT, {}),
      {
        env: { RESEND_API_KEY: 'test-key', NOTIFY_FROM_EMAIL: 'orders@gcoregolf.com' },
        fetchFn: fetchFn as unknown as typeof fetch,
      }
    );

    // A thrown queue RPC is not an undefined-function error:
    // delivery is skipped rather than risking a double-send.
    expect(fetchFn).not.toHaveBeenCalled();
    expect(results).toHaveLength(2);
    expect(results[0].status).toBe('failed');
    expect(results[0].error).toContain('queue_failed');
    expect(results[0].notificationId).toBeNull();
  });

  it('does not send on a non-undefined-function queue RPC error', async () => {
    const { client } = fakeClient({
      queue_order_notification: {
        data: null,
        error: { message: 'permission denied', code: '42501' },
      },
    });
    const fetchFn = vi.fn(async () => ({
      ok: true,
      status: 200,
      text: async () => '',
    }));

    const results = await sendOrderNotifications(
      client,
      CONTEXT.orderId,
      buildNewOrderNotifications(CONTEXT, {}),
      {
        env: { RESEND_API_KEY: 'test-key', NOTIFY_FROM_EMAIL: 'orders@gcoregolf.com' },
        fetchFn: fetchFn as unknown as typeof fetch,
      }
    );

    expect(fetchFn).not.toHaveBeenCalled();
    expect(results.every((r) => r.status === 'failed')).toBe(true);
    expect(results[0].error).toContain('queue_failed');
  });

  it('falls through to delivery when the queue RPC is missing (PGRST202)', async () => {
    const { client } = fakeClient({
      queue_order_notification: {
        data: null,
        error: { message: 'function not found', code: 'PGRST202' },
      },
    });
    const fetchFn = vi.fn(async () => ({
      ok: true,
      status: 200,
      text: async () => '',
    }));

    const results = await sendOrderNotifications(
      client,
      CONTEXT.orderId,
      buildNewOrderNotifications(CONTEXT, {}),
      {
        env: { RESEND_API_KEY: 'test-key', NOTIFY_FROM_EMAIL: 'orders@gcoregolf.com' },
        fetchFn: fetchFn as unknown as typeof fetch,
      }
    );

    expect(fetchFn).toHaveBeenCalledTimes(2);
    expect(results.every((r) => r.status === 'sent')).toBe(true);
    expect(results[0].notificationId).toBeNull();
  });
});

describe('confirmationEmailStatus (review fix)', () => {
  it('reports sent/failed/none from the customer confirmation result', () => {
    expect(
      confirmationEmailStatus([
        { kind: 'new_order_admin', status: 'failed' },
        { kind: 'order_confirmation', status: 'sent' },
      ])
    ).toBe('sent');
    expect(
      confirmationEmailStatus([
        { kind: 'order_confirmation', status: 'failed' },
      ])
    ).toBe('failed');
    expect(
      confirmationEmailStatus([{ kind: 'new_order_admin', status: 'sent' }])
    ).toBe('none');
    expect(confirmationEmailStatus([])).toBe('none');
  });
});
