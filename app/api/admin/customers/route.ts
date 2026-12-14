import { NextResponse } from 'next/server';
import { getAdminUser, isOwnerUser } from '../auth';
import { logAdminAction } from '../auditLog';
import { logger } from '@/lib/logger';
import { parseProfile } from '@/lib/profile';
import { fetchAllPages } from '@/lib/pagination';
import {
  emptyOrderRollup,
  summarizeOrdersByCustomer,
  summarizeOrdersByOrganization,
  validateCustomerAdminAction,
  type CustomerOrderSummary,
} from '@/lib/customers';

// Step 4 admin customers: list profiles with order rollups,
// approve/disable/re-enable accounts, assign or create
// organizations. Owner-gated like every admin route; the database
// independently requires is_admin() for profile/org writes (RLS +
// guard trigger), so a session that passes the env check but is
// not in admin_users gets a clear error instead of a silent no-op.
// Every mutation is audit-logged (best-effort, like other admin
// actions).

const MAX_ORDERS_FOR_ROLLUP = 1000;

type OrganizationRow = {
  id: string;
  name: string | null;
  created_at: string | null;
};

export async function GET() {
  try {
    const { supabase, user, error: authError } = await getAdminUser();
    if (authError || !user || !isOwnerUser(user)) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    // Profiles/organizations page through everything (PostgREST
    // max-rows would silently truncate the approval queue at
    // 1000); the order rollup stays capped at the most recent
    // MAX_ORDERS_FOR_ROLLUP orders by design.
    const [profilesResult, organizationsResult, ordersResult] =
      await Promise.all([
        fetchAllPages((from, to) =>
          supabase
            .from('profiles')
            .select(
              'user_id, email, full_name, phone, company_name, organization_id, approval_status, created_at, updated_at'
            )
            .order('created_at', { ascending: true })
            .order('user_id', { ascending: true })
            .range(from, to)
        ),
        fetchAllPages((from, to) =>
          supabase
            .from('organizations')
            .select('id, name, created_at')
            .order('name', { ascending: true })
            .order('id', { ascending: true })
            .range(from, to)
        ),
        supabase
          .from('orders')
          .select('id, order_number, user_id, org_id, status, total, created_at')
          .order('created_at', { ascending: false })
          .limit(MAX_ORDERS_FOR_ROLLUP),
      ]);

    if (profilesResult.error) throw new Error(profilesResult.error.message);
    if (organizationsResult.error)
      throw new Error(organizationsResult.error.message);
    if (ordersResult.error) throw ordersResult.error;

    const profiles = profilesResult.data
      .map((row) => parseProfile(row))
      .filter((profile) => profile !== null);
    const organizations = organizationsResult.data as OrganizationRow[];
    const organizationName = new Map(
      organizations.map((org) => [org.id, org.name])
    );

    const orders: CustomerOrderSummary[] = (ordersResult.data ?? []).map(
      (order) => ({
        id: order.id,
        orderNumber: order.order_number ?? null,
        userId: order.user_id,
        orgId: order.org_id ?? null,
        status: order.status,
        total: typeof order.total === 'number' ? order.total : 0,
        createdAt: order.created_at,
      })
    );
    const byCustomer = summarizeOrdersByCustomer(orders);
    const byOrganization = summarizeOrdersByOrganization(
      orders,
      new Map(profiles.map((p) => [p.userId, p.organizationId]))
    );

    return NextResponse.json({
      customers: profiles.map((profile) => ({
        userId: profile.userId,
        email: profile.email,
        fullName: profile.fullName,
        phone: profile.phone,
        companyName: profile.companyName,
        organizationId: profile.organizationId,
        organizationName: profile.organizationId
          ? (organizationName.get(profile.organizationId) ?? null)
          : null,
        approvalStatus: profile.approvalStatus,
        createdAt: profile.createdAt,
        orders: byCustomer.get(profile.userId) ?? emptyOrderRollup(),
      })),
      organizations: organizations.map((org) => ({
        id: org.id,
        name: org.name,
        createdAt: org.created_at,
        memberCount: profiles.filter((p) => p.organizationId === org.id)
          .length,
        orders: byOrganization.get(org.id) ?? emptyOrderRollup(),
      })),
    });
  } catch (error: unknown) {
    const message =
      error instanceof Error ? error.message : 'Failed to load customers';
    logger.error('Failed to load admin customers', { error: message });
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const { supabase, user, error: authError } = await getAdminUser();
    if (authError || !user || !isOwnerUser(user)) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    let body: unknown = null;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json(
        { error: 'Invalid request body.' },
        { status: 400 }
      );
    }

    const validation = validateCustomerAdminAction(body);
    if (!validation.ok) {
      return NextResponse.json({ error: validation.error }, { status: 400 });
    }
    const action = validation.value;

    if (action.action === 'set_status') {
      // An admin disabling their own account would lock the pilot
      // out of ordering/scanning (is_admin still bypasses, but the
      // state would be confusing) — refuse it outright.
      if (action.userId === user.id && action.status !== 'approved') {
        return NextResponse.json(
          { error: 'You cannot disable or un-approve your own account.' },
          { status: 400 }
        );
      }
      const { data, error } = await supabase
        .from('profiles')
        .update({ approval_status: action.status })
        .eq('user_id', action.userId)
        .select('user_id, approval_status')
        .maybeSingle();
      if (error) throw error;
      if (!data) {
        return NextResponse.json(
          {
            error:
              'Customer not found, or your account is not an admin in the database (admin_users).',
          },
          { status: 404 }
        );
      }
      await logAdminAction(
        supabase,
        user,
        `customer_${action.status}`,
        'customer',
        action.userId,
        { approval_status: action.status }
      );
      return NextResponse.json({ success: true, customer: data });
    }

    if (action.action === 'assign_org') {
      const { data, error } = await supabase
        .from('profiles')
        .update({ organization_id: action.organizationId })
        .eq('user_id', action.userId)
        .select('user_id, organization_id')
        .maybeSingle();
      if (error) throw error;
      if (!data) {
        return NextResponse.json(
          {
            error:
              'Customer not found, or your account is not an admin in the database (admin_users).',
          },
          { status: 404 }
        );
      }
      await logAdminAction(
        supabase,
        user,
        'customer_assign_org',
        'customer',
        action.userId,
        { organization_id: action.organizationId }
      );
      return NextResponse.json({ success: true, customer: data });
    }

    // create_org (optionally assigning a customer in the same call)
    const { data: organization, error: orgError } = await supabase
      .from('organizations')
      .insert({ name: action.name })
      .select('id, name, created_at')
      .single();
    if (orgError) throw orgError;

    await logAdminAction(
      supabase,
      user,
      'organization_create',
      'organization',
      organization.id,
      { name: action.name }
    );

    if (action.assignUserId) {
      const { data: assigned, error: assignError } = await supabase
        .from('profiles')
        .update({ organization_id: organization.id })
        .eq('user_id', action.assignUserId)
        .select('user_id, organization_id')
        .maybeSingle();
      if (assignError) throw assignError;
      if (!assigned) {
        return NextResponse.json(
          {
            error:
              'Organization created, but the customer could not be assigned (not found, or not a database admin).',
            organization,
          },
          { status: 404 }
        );
      }
      await logAdminAction(
        supabase,
        user,
        'customer_assign_org',
        'customer',
        action.assignUserId,
        { organization_id: organization.id }
      );
    }

    return NextResponse.json({ success: true, organization });
  } catch (error: unknown) {
    const message =
      error instanceof Error ? error.message : 'Failed to update customer';
    logger.error('Admin customer action failed', { error: message });
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
