import { NextResponse } from 'next/server';
import { getAdminUser, isOwnerUser } from '../auth';
import { logAdminAction } from '../auditLog';
import { logger } from '@/lib/logger';
import {
  isGoHighLevelConfigured,
  syncApprovalStatusToGoHighLevel,
} from '@/lib/gohighlevel';
import { scheduleGoHighLevelSync } from '@/lib/gohighlevel-schedule';
import { parseProfile } from '@/lib/profile';
import { fetchAllPages } from '@/lib/pagination';
import {
  buildAccountApprovedNotification,
  sendAccountNotifications,
  type NotificationRpcClient,
} from '@/lib/notifications';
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
      // Read the prior state first so the account-approved email
      // fires only on a real transition into 'approved' (not on
      // re-approve/double-click). Best-effort: a failed read
      // means no email, never a blocked approval.
      let priorProfile: ReturnType<typeof parseProfile> = null;
      // Also read the profile for non-approval changes when CRM
      // sync is configured, so pending/disabled tags + the
      // approval_status field can mirror the decision.
      if (action.status === 'approved' || isGoHighLevelConfigured()) {
        try {
          const { data: priorRow } = await supabase
            .from('profiles')
            .select(
              'user_id, email, full_name, phone, company_name, organization_id, approval_status, created_at, updated_at'
            )
            .eq('user_id', action.userId)
            .maybeSingle();
          priorProfile = parseProfile(priorRow);
        } catch {
          priorProfile = null;
        }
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
      // Account-approved customer email: logged + attempted via
      // Resend when configured, logged undelivered otherwise.
      // sendAccountNotifications never throws, so approval stands
      // regardless of email state.
      //
      // Fires on a real transition into 'approved', and also on
      // an explicit re-approve when the previous approval email
      // never landed — latest logged attempt failed with
      // provider_not_configured (approved before Resend was set
      // up), no attempt was ever logged, or the log table is
      // not there yet (migration pending). A sent/queued/recent
      // attempt is left to the queue RPC's dedupe. Without this,
      // a pre-Resend approval email would be permanently lost:
      // the account is already approved, so no later transition
      // would ever re-trigger it.
      let notificationStatus: string | null = null;
      let shouldEmailApproval =
        action.status === 'approved' &&
        priorProfile !== null &&
        priorProfile.approvalStatus !== 'approved';
      if (
        action.status === 'approved' &&
        priorProfile?.approvalStatus === 'approved'
      ) {
        try {
          const { data: lastAttempt, error: lastAttemptError } =
            await supabase
              .from('account_notifications')
              .select('status, error')
              .eq('user_id', action.userId)
              .eq('kind', 'account_approved')
              .order('created_at', { ascending: false })
              .limit(1)
              .maybeSingle();
          shouldEmailApproval =
            Boolean(lastAttemptError) ||
            !lastAttempt ||
            (lastAttempt.status === 'failed' &&
              lastAttempt.error === 'provider_not_configured');
        } catch {
          // Log unreadable (e.g. migration pending): an explicit
          // re-approve is the admin asking for the email, so try.
          shouldEmailApproval = true;
        }
      }
      if (shouldEmailApproval && priorProfile) {
        const approvedEmail = buildAccountApprovedNotification({
          userId: action.userId,
          email: priorProfile.email,
          fullName: priorProfile.fullName,
          companyName: priorProfile.companyName,
          phone: priorProfile.phone,
        });
        if (approvedEmail) {
          const [result] = await sendAccountNotifications(
            supabase as unknown as NotificationRpcClient,
            action.userId,
            [approvedEmail]
          );
          notificationStatus = result?.status ?? null;
        }
      }
      // CRM: mirror the approval decision (single status tag +
      // approval_status custom field). After the response,
      // no-op when unconfigured, never blocks the admin action.
      if (priorProfile?.email) {
        const profileForCrm = priorProfile;
        const approvalStatus = action.status;
        scheduleGoHighLevelSync(() =>
          syncApprovalStatusToGoHighLevel({
            email: profileForCrm.email as string,
            name: profileForCrm.fullName,
            phone: profileForCrm.phone,
            companyName: profileForCrm.companyName,
            approvalStatus,
          })
        );
      }
      return NextResponse.json({
        success: true,
        customer: data,
        notificationStatus,
      });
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
