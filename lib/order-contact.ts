// Best-effort contact/org lookup for personalized order emails.
// RLS decides what the caller's session may read (own profile/org
// for customers, all for admins); any failure just means the email
// uses the generic greeting — it must never block an order.

export interface OrderContact {
  contactName: string | null;
  orgName: string | null;
}

interface QueryResult {
  data: Record<string, unknown> | null;
  error: { message: string } | null;
}

export interface OrderContactClient {
  from: (table: string) => {
    select: (columns: string) => {
      eq: (
        column: string,
        value: string
      ) => { maybeSingle: () => PromiseLike<QueryResult> };
    };
  };
}

function asText(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value : null;
}

export async function fetchOrderContact(
  client: OrderContactClient,
  userId: string | null | undefined,
  orgId?: string | null
): Promise<OrderContact> {
  let contactName: string | null = null;
  let orgName: string | null = null;
  let profileOrgId: string | null = orgId ?? null;
  try {
    if (userId) {
      const { data } = await client
        .from('profiles')
        .select('full_name, company_name, organization_id')
        .eq('user_id', userId)
        .maybeSingle();
      if (data) {
        contactName = asText(data.full_name);
        orgName = asText(data.company_name);
        profileOrgId = profileOrgId ?? asText(data.organization_id);
      }
    }
    if (!orgName && profileOrgId) {
      const { data } = await client
        .from('organizations')
        .select('name')
        .eq('id', profileOrgId)
        .maybeSingle();
      if (data) orgName = asText(data.name);
    }
  } catch {
    // Generic greeting fallback.
  }
  return { contactName, orgName };
}
