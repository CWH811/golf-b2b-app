// Step 4 admin customers: action validation + order rollups (pure).
//
// The admin API route (app/api/admin/customers) is owner-gated like
// every other admin route, and the database independently requires
// is_admin() for profile/org writes via RLS — this module only
// shapes and validates what the admin UI may ask for.

import {
  isApprovalStatus,
  MAX_COMPANY_LENGTH,
  type ApprovalStatus,
} from '@/lib/profile';

export type CustomerAdminAction =
  | { action: 'set_status'; userId: string; status: ApprovalStatus }
  | { action: 'assign_org'; userId: string; organizationId: string | null }
  | { action: 'create_org'; name: string; assignUserId: string | null };

export type CustomerActionValidation =
  | { ok: true; value: CustomerAdminAction }
  | { ok: false; error: string };

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuid(value: unknown): value is string {
  return typeof value === 'string' && UUID_PATTERN.test(value);
}

/**
 * Validate a POST /api/admin/customers body. UI verbs map to
 * statuses here so the route only ever writes a known status:
 * approve/re-enable -> approved, disable -> disabled,
 * set_pending -> pending.
 */
export function validateCustomerAdminAction(
  body: unknown
): CustomerActionValidation {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { ok: false, error: 'Invalid request body.' };
  }
  const record = body as Record<string, unknown>;
  const action = record.action;

  if (
    action === 'approve' ||
    action === 'disable' ||
    action === 're_enable' ||
    action === 'set_pending'
  ) {
    if (!isUuid(record.userId)) {
      return { ok: false, error: 'A valid customer id is required.' };
    }
    const status: ApprovalStatus =
      action === 'disable'
        ? 'disabled'
        : action === 'set_pending'
          ? 'pending'
          : 'approved';
    return {
      ok: true,
      value: { action: 'set_status', userId: record.userId, status },
    };
  }

  if (action === 'set_status') {
    if (!isUuid(record.userId)) {
      return { ok: false, error: 'A valid customer id is required.' };
    }
    if (!isApprovalStatus(record.status)) {
      return {
        ok: false,
        error: 'Status must be pending, approved, or disabled.',
      };
    }
    return {
      ok: true,
      value: {
        action: 'set_status',
        userId: record.userId,
        status: record.status,
      },
    };
  }

  if (action === 'assign_org') {
    if (!isUuid(record.userId)) {
      return { ok: false, error: 'A valid customer id is required.' };
    }
    const organizationId = record.organizationId ?? null;
    if (organizationId !== null && !isUuid(organizationId)) {
      return { ok: false, error: 'A valid organization id is required.' };
    }
    return {
      ok: true,
      value: { action: 'assign_org', userId: record.userId, organizationId },
    };
  }

  if (action === 'create_org') {
    const name = typeof record.name === 'string' ? record.name.trim() : '';
    if (!name) {
      return { ok: false, error: 'Organization name is required.' };
    }
    if (name.length > MAX_COMPANY_LENGTH) {
      return {
        ok: false,
        error: `Organization name is too long (max ${MAX_COMPANY_LENGTH} characters).`,
      };
    }
    const assignUserId = record.assignUserId ?? null;
    if (assignUserId !== null && !isUuid(assignUserId)) {
      return { ok: false, error: 'A valid customer id is required.' };
    }
    return {
      ok: true,
      value: { action: 'create_org', name, assignUserId },
    };
  }

  return { ok: false, error: 'Unknown action.' };
}

// ── Order rollups for the customers view ───────────────────────

export interface CustomerOrderSummary {
  id: string;
  orderNumber: string | null;
  userId: string;
  /** Organization stamped on the order at purchase (Step 4), if any. */
  orgId?: string | null;
  status: string;
  total: number;
  createdAt: string;
}

export interface OrderRollup {
  orderCount: number;
  totalSpent: number;
  lastOrderAt: string | null;
  recentOrders: CustomerOrderSummary[];
}

const EMPTY_ROLLUP: OrderRollup = {
  orderCount: 0,
  totalSpent: 0,
  lastOrderAt: null,
  recentOrders: [],
};

function rollup(orders: CustomerOrderSummary[]): OrderRollup {
  if (orders.length === 0) return { ...EMPTY_ROLLUP, recentOrders: [] };
  const sorted = [...orders].sort((a, b) =>
    b.createdAt.localeCompare(a.createdAt)
  );
  return {
    orderCount: sorted.length,
    totalSpent:
      Math.round(
        sorted.reduce((sum, order) => sum + (order.total || 0), 0) * 100
      ) / 100,
    lastOrderAt: sorted[0].createdAt,
    recentOrders: sorted.slice(0, 10),
  };
}

/** Per-customer rollup keyed by user id. */
export function summarizeOrdersByCustomer(
  orders: CustomerOrderSummary[]
): Map<string, OrderRollup> {
  const byUser = new Map<string, CustomerOrderSummary[]>();
  for (const order of orders) {
    const list = byUser.get(order.userId) ?? [];
    list.push(order);
    byUser.set(order.userId, list);
  }
  const result = new Map<string, OrderRollup>();
  for (const [userId, userOrders] of byUser) {
    result.set(userId, rollup(userOrders));
  }
  return result;
}

/**
 * Per-organization rollup. Orders stamped with org_id at purchase
 * time (Step 4 on) stay attributed to that course even if the
 * customer later moves organizations; unstamped legacy orders fall
 * back to the customer's current organization.
 */
export function summarizeOrdersByOrganization(
  orders: CustomerOrderSummary[],
  organizationByUser: Map<string, string | null>
): Map<string, OrderRollup> {
  const byOrg = new Map<string, CustomerOrderSummary[]>();
  for (const order of orders) {
    const organizationId =
      order.orgId ?? organizationByUser.get(order.userId);
    if (!organizationId) continue;
    const list = byOrg.get(organizationId) ?? [];
    list.push(order);
    byOrg.set(organizationId, list);
  }
  const result = new Map<string, OrderRollup>();
  for (const [organizationId, orgOrders] of byOrg) {
    result.set(organizationId, rollup(orgOrders));
  }
  return result;
}

export function emptyOrderRollup(): OrderRollup {
  return { ...EMPTY_ROLLUP, recentOrders: [] };
}
