import { describe, it, expect, vi } from 'vitest';
import {
  buildAccountApprovedNotification,
  buildSignupRequestNotification,
  sendAccountNotifications,
  type AccountNotificationContext,
  type NotificationRpcClient,
} from '@/lib/notifications';

const CONTEXT: AccountNotificationContext = {
  userId: '11111111-1111-4111-8111-111111111111',
  email: 'jane@example.com',
  fullName: 'Jane Smith',
  companyName: 'Pine Valley Golf Club',
  phone: '555-555-5555',
};

function fakeClient(
  overrides: Partial<
    Record<string, { data: unknown; error: { message: string; code?: string } | null }>
  > = {}
) {
  const rpc = vi.fn(
    async (...call: [string, Record<string, unknown>]) =>
      overrides[call[0]] ?? {
        data: call[0] === 'queue_account_notification' ? 'acct-1' : null,
        error: null,
      }
  );
  return { client: { rpc } as NotificationRpcClient, rpc };
}

describe('account notification builders', () => {
  it('alerts the admin inbox with the pending account details', () => {
    const alert = buildSignupRequestNotification(CONTEXT, {});
    expect(alert.kind).toBe('signup_request_admin');
    expect(alert.recipient).toBe('arrowheadcolin@gmail.com');
    expect(alert.subject).toContain('Pine Valley Golf Club');
    expect(alert.text).toContain('Jane Smith');
    expect(alert.text).toContain('jane@example.com');
    expect(alert.text).toContain('555-555-5555');
    expect(alert.text).toContain('awaiting approval');
  });

  it('honors the ORDER_NOTIFY_EMAIL override for the signup alert', () => {
    const alert = buildSignupRequestNotification(CONTEXT, {
      ORDER_NOTIFY_EMAIL: 'ops@example.com',
    });
    expect(alert.recipient).toBe('ops@example.com');
  });

  it('builds the account-approved customer email with estimate labeling', () => {
    const email = buildAccountApprovedNotification(CONTEXT);
    expect(email?.kind).toBe('account_approved');
    expect(email?.recipient).toBe('jane@example.com');
    expect(email?.subject).toContain('approved');
    expect(email?.text).toContain('Scanning and ordering are now unlocked');
    expect(email?.text).toContain('prices are estimates');
  });

  it('returns null for the approved email without a customer email', () => {
    expect(
      buildAccountApprovedNotification({ ...CONTEXT, email: null })
    ).toBeNull();
  });
});

describe('sendAccountNotifications degradation', () => {
  it('logs and marks failed/provider_not_configured when no provider is set', async () => {
    const { client, rpc } = fakeClient();
    const fetchFn = vi.fn();

    const results = await sendAccountNotifications(
      client,
      CONTEXT.userId,
      [buildSignupRequestNotification(CONTEXT, {})],
      { env: {}, fetchFn: fetchFn as unknown as typeof fetch }
    );

    expect(fetchFn).not.toHaveBeenCalled();
    expect(results[0]).toMatchObject({
      kind: 'signup_request_admin',
      status: 'failed',
      error: 'provider_not_configured',
      notificationId: 'acct-1',
    });
    const markCalls = rpc.mock.calls.filter(
      ([name]) => name === 'mark_account_notification'
    );
    expect(markCalls).toHaveLength(1);
    expect(markCalls[0][1]).toMatchObject({
      p_status: 'failed',
      p_error: 'provider_not_configured',
    });
  });

  it('delivers via Resend with reply_to when configured', async () => {
    const { client } = fakeClient();
    const fetchFn = vi.fn(async () => ({
      ok: true,
      status: 200,
      text: async () => '',
    }));

    const email = buildAccountApprovedNotification(CONTEXT);
    const results = await sendAccountNotifications(
      client,
      CONTEXT.userId,
      email ? [email] : [],
      {
        env: {
          RESEND_API_KEY: 'test-key',
          NOTIFY_FROM_EMAIL: 'GCore <info@gcoregolf.com>',
        },
        fetchFn: fetchFn as unknown as typeof fetch,
      }
    );

    expect(results[0].status).toBe('sent');
    const [, init] = fetchFn.mock.calls[0] as unknown as [
      string,
      { body: string },
    ];
    const payload = JSON.parse(init.body);
    expect(payload.from).toBe('GCore <info@gcoregolf.com>');
    expect(payload.to).toEqual(['jane@example.com']);
    expect(payload.reply_to).toBe('arrowheadcolin@gmail.com');
  });

  it('skips delivery when the queue RPC dedupes (returns null)', async () => {
    const { client } = fakeClient({
      queue_account_notification: { data: null, error: null },
    });
    const fetchFn = vi.fn();

    const results = await sendAccountNotifications(
      client,
      CONTEXT.userId,
      [buildSignupRequestNotification(CONTEXT, {})],
      {
        env: {
          RESEND_API_KEY: 'test-key',
          NOTIFY_FROM_EMAIL: 'GCore <info@gcoregolf.com>',
        },
        fetchFn: fetchFn as unknown as typeof fetch,
      }
    );

    expect(fetchFn).not.toHaveBeenCalled();
    expect(results[0].status).toBe('deduped');
    expect(results[0].notificationId).toBeNull();
  });

  it('still attempts delivery when the log RPC is missing (migration pending)', async () => {
    const { client } = fakeClient({
      queue_account_notification: {
        data: null,
        error: {
          message: 'function public.queue_account_notification does not exist',
          code: 'PGRST202',
        },
      },
    });
    const fetchFn = vi.fn(async () => ({
      ok: true,
      status: 200,
      text: async () => '',
    }));

    const results = await sendAccountNotifications(
      client,
      CONTEXT.userId,
      [buildSignupRequestNotification(CONTEXT, {})],
      {
        env: {
          RESEND_API_KEY: 'test-key',
          NOTIFY_FROM_EMAIL: 'GCore <info@gcoregolf.com>',
        },
        fetchFn: fetchFn as unknown as typeof fetch,
      }
    );

    expect(fetchFn).toHaveBeenCalledTimes(1);
    expect(results[0].status).toBe('sent');
    expect(results[0].notificationId).toBeNull();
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

    const results = await sendAccountNotifications(
      client,
      CONTEXT.userId,
      [buildSignupRequestNotification(CONTEXT, {})],
      {
        env: {
          RESEND_API_KEY: 'test-key',
          NOTIFY_FROM_EMAIL: 'GCore <info@gcoregolf.com>',
        },
        fetchFn: fetchFn as unknown as typeof fetch,
      }
    );

    // A thrown queue RPC is not an undefined-function error:
    // delivery is skipped rather than risking a double-send.
    expect(fetchFn).not.toHaveBeenCalled();
    expect(results[0].status).toBe('failed');
    expect(results[0].error).toContain('queue_failed');
  });

  it('does not send on a non-undefined-function queue RPC error', async () => {
    const { client } = fakeClient({
      queue_account_notification: {
        data: null,
        error: { message: 'Too many notifications for this account.', code: 'P0001' },
      },
    });
    const fetchFn = vi.fn(async () => ({
      ok: true,
      status: 200,
      text: async () => '',
    }));

    const results = await sendAccountNotifications(
      client,
      CONTEXT.userId,
      [buildSignupRequestNotification(CONTEXT, {})],
      {
        env: {
          RESEND_API_KEY: 'test-key',
          NOTIFY_FROM_EMAIL: 'GCore <info@gcoregolf.com>',
        },
        fetchFn: fetchFn as unknown as typeof fetch,
      }
    );

    expect(fetchFn).not.toHaveBeenCalled();
    expect(results[0].status).toBe('failed');
    expect(results[0].error).toContain('queue_failed');
    expect(results[0].notificationId).toBeNull();
  });

  it('falls through to delivery on Postgres 42883 (migration pending)', async () => {
    const { client } = fakeClient({
      queue_account_notification: {
        data: null,
        error: { message: 'function does not exist', code: '42883' },
      },
    });
    const fetchFn = vi.fn(async () => ({
      ok: true,
      status: 200,
      text: async () => '',
    }));

    const results = await sendAccountNotifications(
      client,
      CONTEXT.userId,
      [buildSignupRequestNotification(CONTEXT, {})],
      {
        env: {
          RESEND_API_KEY: 'test-key',
          NOTIFY_FROM_EMAIL: 'GCore <info@gcoregolf.com>',
        },
        fetchFn: fetchFn as unknown as typeof fetch,
      }
    );

    expect(fetchFn).toHaveBeenCalledTimes(1);
    expect(results[0].status).toBe('sent');
  });
});

describe('account email field sanitizing (review fix)', () => {
  it('strips CR/LF and collapses whitespace in subject, body, and greeting', () => {
    const dirty: AccountNotificationContext = {
      userId: CONTEXT.userId,
      email: ' jane@example.com\r\nBcc: evil@example.com ',
      fullName: 'Jane\r\nSmith   Jr.',
      companyName: 'Pine Valley\nBcc: evil@example.com',
      phone: '555\r555\n5555',
    };

    const alert = buildSignupRequestNotification(dirty, {});
    expect(alert.subject).not.toMatch(/[\r\n]/);
    expect(alert.subject).toContain('Pine Valley Bcc: evil@example.com');
    for (const line of alert.text.split('\n')) {
      expect(line).not.toMatch(/\r/);
    }
    expect(alert.text).toContain('Name: Jane Smith Jr.');
    expect(alert.text).toContain('Phone: 555 555 5555');

    const approved = buildAccountApprovedNotification(dirty);
    expect(approved?.recipient).not.toMatch(/\s/);
    expect(approved?.text).toContain('Hi Jane Smith Jr.,');
    expect(approved?.subject).not.toMatch(/[\r\n]/);
  });
});
