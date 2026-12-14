import { describe, it, expect } from 'vitest';
import {
  summarizeOrdersByCustomer,
  summarizeOrdersByOrganization,
  validateCustomerAdminAction,
  type CustomerOrderSummary,
} from '@/lib/customers';

const USER_ID = '11111111-1111-4111-8111-111111111111';
const ORG_ID = '22222222-2222-4222-8222-222222222222';

describe('validateCustomerAdminAction (Step 4)', () => {
  it('maps UI verbs to statuses', () => {
    expect(
      validateCustomerAdminAction({ action: 'approve', userId: USER_ID })
    ).toEqual({
      ok: true,
      value: { action: 'set_status', userId: USER_ID, status: 'approved' },
    });
    expect(
      validateCustomerAdminAction({ action: 're_enable', userId: USER_ID })
    ).toMatchObject({ ok: true, value: { status: 'approved' } });
    expect(
      validateCustomerAdminAction({ action: 'disable', userId: USER_ID })
    ).toMatchObject({ ok: true, value: { status: 'disabled' } });
    expect(
      validateCustomerAdminAction({ action: 'set_pending', userId: USER_ID })
    ).toMatchObject({ ok: true, value: { status: 'pending' } });
  });

  it('rejects non-UUID customer ids', () => {
    expect(
      validateCustomerAdminAction({ action: 'approve', userId: 'user-1' }).ok
    ).toBe(false);
    expect(validateCustomerAdminAction({ action: 'approve' }).ok).toBe(false);
  });

  it('validates explicit set_status values', () => {
    expect(
      validateCustomerAdminAction({
        action: 'set_status',
        userId: USER_ID,
        status: 'superuser',
      }).ok
    ).toBe(false);
    expect(
      validateCustomerAdminAction({
        action: 'set_status',
        userId: USER_ID,
        status: 'disabled',
      }).ok
    ).toBe(true);
  });

  it('validates org assignment, including unassign', () => {
    expect(
      validateCustomerAdminAction({
        action: 'assign_org',
        userId: USER_ID,
        organizationId: ORG_ID,
      })
    ).toEqual({
      ok: true,
      value: { action: 'assign_org', userId: USER_ID, organizationId: ORG_ID },
    });
    expect(
      validateCustomerAdminAction({
        action: 'assign_org',
        userId: USER_ID,
        organizationId: null,
      })
    ).toMatchObject({ ok: true, value: { organizationId: null } });
    expect(
      validateCustomerAdminAction({
        action: 'assign_org',
        userId: USER_ID,
        organizationId: 'pine-valley',
      }).ok
    ).toBe(false);
  });

  it('validates org creation', () => {
    expect(
      validateCustomerAdminAction({
        action: 'create_org',
        name: '  Pine Valley  ',
        assignUserId: USER_ID,
      })
    ).toEqual({
      ok: true,
      value: { action: 'create_org', name: 'Pine Valley', assignUserId: USER_ID },
    });
    expect(
      validateCustomerAdminAction({ action: 'create_org', name: ' ' }).ok
    ).toBe(false);
    expect(
      validateCustomerAdminAction({
        action: 'create_org',
        name: 'x'.repeat(161),
      }).ok
    ).toBe(false);
  });

  it('rejects unknown actions and non-objects', () => {
    expect(validateCustomerAdminAction({ action: 'delete_user' }).ok).toBe(
      false
    );
    expect(validateCustomerAdminAction(null).ok).toBe(false);
    expect(validateCustomerAdminAction('approve').ok).toBe(false);
  });
});

const ORDERS: CustomerOrderSummary[] = [
  {
    id: 'order-1',
    orderNumber: 'GC-1001',
    userId: 'user-a',
    status: 'fulfilled',
    total: 100,
    createdAt: '2026-12-01T00:00:00Z',
  },
  {
    id: 'order-2',
    orderNumber: 'GC-1002',
    userId: 'user-a',
    status: 'pending',
    total: 59.98,
    createdAt: '2026-12-10T00:00:00Z',
  },
  {
    id: 'order-3',
    orderNumber: 'GC-1003',
    userId: 'user-b',
    status: 'pending',
    total: 25,
    createdAt: '2026-12-11T00:00:00Z',
  },
];

describe('order rollups (Step 4)', () => {
  it('summarizes per customer, newest first', () => {
    const byCustomer = summarizeOrdersByCustomer(ORDERS);
    const a = byCustomer.get('user-a');
    expect(a?.orderCount).toBe(2);
    expect(a?.totalSpent).toBe(159.98);
    expect(a?.lastOrderAt).toBe('2026-12-10T00:00:00Z');
    expect(a?.recentOrders.map((order) => order.id)).toEqual([
      'order-2',
      'order-1',
    ]);
    expect(byCustomer.get('user-b')?.orderCount).toBe(1);
    expect(byCustomer.get('nobody')).toBeUndefined();
  });

  it('summarizes per organization via current membership', () => {
    const byOrg = summarizeOrdersByOrganization(
      ORDERS,
      new Map([
        ['user-a', 'org-1'],
        ['user-b', null],
      ])
    );
    expect(byOrg.get('org-1')?.orderCount).toBe(2);
    expect(byOrg.get('org-1')?.totalSpent).toBe(159.98);
    expect(byOrg.size).toBe(1);
  });

  it('keeps org-stamped orders with their purchase-time org', () => {
    const stamped: CustomerOrderSummary[] = [
      { ...ORDERS[0], orgId: 'org-old' },
      { ...ORDERS[1], orgId: null },
    ];
    const byOrg = summarizeOrdersByOrganization(
      stamped,
      new Map([['user-a', 'org-new']])
    );
    // Stamped order stays with org-old even though the customer
    // now belongs to org-new; the unstamped legacy order follows
    // current membership.
    expect(byOrg.get('org-old')?.orderCount).toBe(1);
    expect(byOrg.get('org-new')?.orderCount).toBe(1);
  });

  it('handles no orders', () => {
    expect(summarizeOrdersByCustomer([]).size).toBe(0);
    expect(summarizeOrdersByOrganization([], new Map()).size).toBe(0);
  });
});
