// GoHighLevel (LeadConnector) CRM sync — server-only.
//
// Design rules (2026-12-27 build-out):
// - Graceful no-op when GOHIGHLEVEL_API_KEY / GOHIGHLEVEL_LOCATION_ID
//   are unset: every entry point returns { synced: false, reason:
//   'GoHighLevel is not configured' } and makes NO network call, so
//   signup / ordering / admin fulfillment behave exactly as before.
// - Failures are returned, never thrown into the order/signup path.
//   Callers additionally fire-and-forget with .catch(() => {}).
// - Contacts are upserted WITHOUT tags: HighLevel documents that
//   tags sent to POST /contacts/upsert REPLACE all existing tags.
//   Tags are added/removed via POST|DELETE /contacts/{id}/tags so
//   e.g. an approval tag never wipes an order tag.
// - Opportunities are idempotent per order number: list the
//   contact's opportunities in the configured pipeline (limit 100,
//   matched locally — no free-text `q`, which can miss records)
//   for the deterministic name "GCore Order <orderNumber>" or a
//   gcore_order_number custom field with that value, and update
//   that record; create only when the search succeeds and finds
//   nothing. If the search itself fails we return the failure
//   instead of creating a possible duplicate. The create POST is
//   never blindly retried on an ambiguous failure (5xx/network/
//   timeout — the record may already exist); only 429 retries.
//   NOTE: GET /opportunities/search is deprecated in newer API
//   versions; the pinned Version 2021-07-28 header keeps it
//   working. Before bumping GHL_API_VERSION, migrate the search
//   to the then-current endpoint and re-verify params/response.
// - Only order placement/reorder stamps the contact's last-order
//   fields and clears the dormant tag. Admin fulfillment syncs
//   (kind: 'admin_transition') touch the opportunity and the
//   per-status tag only, so working an older order can never
//   overwrite a newer order's last-order fields or revive a
//   dormant customer. Admin-cleared final total / tracking /
//   invoice fields are sent as explicit empty-string clears.
// - Upstream error bodies are never logged raw: only the status
//   plus a truncated, sanitized code/message (emails, phone
//   numbers, and long tokens stripped).
// - Pipeline/stage IDs come from env (GOHIGHLEVEL_PIPELINE_ID,
//   GOHIGHLEVEL_STAGE_*). Without a pipeline ID, contact sync still
//   runs and the opportunity step is reported as skipped; without a
//   stage ID for a status, the opportunity is created/updated
//   without moving its stage. See TODO-admin-env.md for setup,
//   including the custom fields to create in GoHighLevel and the
//   "allow duplicate opportunities" location setting (one
//   opportunity per order for repeat customers).
// - Money: the order total at placement is the catalog estimate
//   (distributor list prices labeled estimates in the app); it is
//   stored in the estimate_total custom field and used as the
//   opportunity monetaryValue until an admin confirms a final
//   total, which then becomes monetaryValue + final_total. No
//   markup/cost data ever leaves the app.

import { logger } from './logger';
import type { OrderStatus } from './fulfillment';
import type { ApprovalStatus } from './profile';

const GHL_API_VERSION = '2021-07-28';
const DEFAULT_API_BASE = 'https://services.leadconnectorhq.com';
const DEFAULT_TIMEOUT_MS = 8_000;
const DEFAULT_RETRY_BASE_MS = 300;
const MAX_ATTEMPTS = 3; // 1 try + 2 bounded retries on 429/5xx/network

export const GHL_TAGS = {
  login: 'GCore Login',
  signup: 'GCore Signup',
  pendingApproval: 'GCore Pending Approval',
  approved: 'GCore Approved',
  disabled: 'GCore Disabled',
  customer: 'GCore Customer',
  order: 'GCore Order',
  dormant: 'GCore Dormant',
} as const;

/** Contact custom-field keys (create in GHL; unique key contact.<key>). */
export const GHL_CONTACT_FIELDS = {
  approvalStatus: 'approval_status',
  companyName: 'company_name',
  lastOrderNumber: 'last_order_number',
  lastOrderStatus: 'last_order_status',
  lastOrderEstimateTotal: 'last_order_estimate_total',
  lastOrderFinalTotal: 'last_order_final_total',
  lastOrderAt: 'last_order_at',
} as const;

/** Opportunity custom-field keys (create in GHL; key sent bare). */
export const GHL_OPPORTUNITY_FIELDS = {
  orderNumber: 'gcore_order_number',
  poNumber: 'po_number',
  orderStatus: 'order_status',
  estimateTotal: 'estimate_total',
  finalTotal: 'final_total',
  carrier: 'carrier',
  trackingNumber: 'tracking_number',
  invoiceNumber: 'invoice_number',
  invoiceAmount: 'invoice_amount',
  invoiceTerms: 'invoice_terms',
  organizationName: 'organization_name',
} as const;

export type GoHighLevelCustomField = {
  key: string;
  value: string | number | boolean | null | undefined;
};

export type GoHighLevelContactPayload = {
  email: string;
  firstName?: string;
  lastName?: string;
  /** Full name; split into first/last when those are not given. */
  name?: string | null;
  phone?: string | null;
  companyName?: string | null;
  tags?: string[];
  removeTags?: string[];
  customFields?: GoHighLevelCustomField[];
  source?: string;
};

export type GoHighLevelSyncResult =
  | {
      synced: true;
      contactId?: string;
      opportunityId?: string;
      /** Non-fatal skipped sub-step, e.g. 'pipeline_not_configured'. */
      skipped?: string;
    }
  | { synced: false; reason: string; contactId?: string };

type GhlConfig = {
  apiKey: string;
  locationId: string;
  apiBase: string;
  pipelineId: string | null;
  timeoutMs: number;
  retryBaseMs: number;
};

function envTrim(name: string): string | null {
  const value = process.env[name]?.trim();
  return value ? value : null;
}

function envInt(name: string, fallback: number, min: number, max: number): number {
  const parsed = Number(process.env[name]);
  if (!Number.isFinite(parsed) || parsed <= 0) return fallback;
  return Math.min(max, Math.max(min, Math.round(parsed)));
}

function getConfig(): GhlConfig | null {
  const apiKey = envTrim('GOHIGHLEVEL_API_KEY');
  const locationId = envTrim('GOHIGHLEVEL_LOCATION_ID');
  if (!apiKey || !locationId) return null;
  return {
    apiKey,
    locationId,
    apiBase: (envTrim('GOHIGHLEVEL_API_BASE') || DEFAULT_API_BASE).replace(/\/$/, ''),
    pipelineId: envTrim('GOHIGHLEVEL_PIPELINE_ID'),
    timeoutMs: envInt('GOHIGHLEVEL_TIMEOUT_MS', DEFAULT_TIMEOUT_MS, 1_000, 30_000),
    retryBaseMs: envInt('GOHIGHLEVEL_RETRY_BASE_MS', DEFAULT_RETRY_BASE_MS, 1, 5_000),
  };
}

export function isGoHighLevelConfigured(): boolean {
  return getConfig() !== null;
}

export function isGoHighLevelPipelineConfigured(): boolean {
  const config = getConfig();
  return Boolean(config?.pipelineId);
}

/**
 * Env-configured pipeline stage for an order status. Legacy
 * 'fulfilled' ranks with Confirmed. Returns null when the stage
 * env var is unset (opportunity sync then leaves the stage alone).
 */
export function goHighLevelStageIdForStatus(status: OrderStatus): string | null {
  switch (status) {
    case 'pending':
      return envTrim('GOHIGHLEVEL_STAGE_RECEIVED');
    case 'confirmed':
    case 'fulfilled':
      return envTrim('GOHIGHLEVEL_STAGE_CONFIRMED');
    case 'shipped':
      return envTrim('GOHIGHLEVEL_STAGE_SHIPPED');
    case 'invoiced':
      return envTrim('GOHIGHLEVEL_STAGE_INVOICED');
    case 'delivered':
      return envTrim('GOHIGHLEVEL_STAGE_DELIVERED');
    case 'cancelled':
      return envTrim('GOHIGHLEVEL_STAGE_CANCELLED');
  }
}

/** Opportunity status for an order status. */
export function goHighLevelOpportunityStatus(
  status: OrderStatus
): 'open' | 'won' | 'lost' {
  if (status === 'delivered') return 'won';
  if (status === 'cancelled') return 'lost';
  return 'open';
}

export function goHighLevelOpportunityName(orderNumber: string): string {
  return `GCore Order ${orderNumber}`;
}

function splitName(name: string | null | undefined): {
  firstName?: string;
  lastName?: string;
} {
  const trimmed = name?.trim().replace(/\s+/g, ' ');
  if (!trimmed) return {};
  const [firstName, ...rest] = trimmed.split(' ');
  return rest.length
    ? { firstName, lastName: rest.join(' ') }
    : { firstName };
}

function cleanCustomFields(
  fields: GoHighLevelCustomField[] | undefined,
  prefix: 'contact' | null,
  options?: { keepEmptyAsClear?: boolean }
): { key: string; field_value: string | number | boolean }[] {
  if (!fields) return [];
  const out: { key: string; field_value: string | number | boolean }[] = [];
  for (const field of fields) {
    if (field.value === null || field.value === undefined || field.value === '') {
      // Explicit clear: an admin emptied this field, so send ''
      // to wipe the stored CRM value instead of omitting the
      // field (which would leave the stale value in place).
      if (options?.keepEmptyAsClear) {
        const key =
          prefix && !field.key.includes('.') ? `${prefix}.${field.key}` : field.key;
        out.push({ key, field_value: '' });
      }
      continue;
    }
    const key =
      prefix && !field.key.includes('.') ? `${prefix}.${field.key}` : field.key;
    out.push({ key, field_value: field.value });
  }
  return out;
}

type GhlResponse = {
  ok: boolean;
  status: number;
  data: Record<string, unknown> | null;
  errorText: string;
};

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Make an upstream code/message safe to log/return: strip email
 * addresses, phone-like digit runs, and long opaque tokens
 * (ids/keys), collapse whitespace, and truncate. Raw upstream
 * bodies are never logged — they can echo contact PII back.
 */
export function sanitizeGoHighLevelErrorText(value: string): string {
  return value
    .replace(/[^\s@]+@[^\s@]+\.[^\s@]+/g, '[redacted]')
    .replace(/\+?\d[\d\s().-]{5,}\d/g, '[redacted]')
    .replace(/[A-Za-z0-9_-]{24,}/g, '[redacted]')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 160);
}

/** Status + sanitized code/message only; never the raw body. */
function upstreamErrorText(
  status: number,
  data: Record<string, unknown> | null
): string {
  const parts: string[] = [];
  const code = data?.code ?? data?.errorCode;
  if (typeof code === 'string' || typeof code === 'number') {
    const clean = sanitizeGoHighLevelErrorText(String(code));
    if (clean) parts.push(clean);
  }
  const message = data?.message ?? data?.error;
  const messageText = Array.isArray(message)
    ? message.filter((m): m is string => typeof m === 'string').join('; ')
    : typeof message === 'string'
      ? message
      : '';
  const cleanMessage = sanitizeGoHighLevelErrorText(messageText);
  if (cleanMessage && !parts.includes(cleanMessage)) parts.push(cleanMessage);
  return parts.length
    ? `GoHighLevel sync failed (${status}): ${parts.join(' - ')}`
    : `GoHighLevel sync failed (${status})`;
}

function retryDelayMs(config: GhlConfig, attempt: number, retryAfter: string | null): number {
  const retryAfterSeconds = Number(retryAfter);
  if (Number.isFinite(retryAfterSeconds) && retryAfterSeconds > 0) {
    return Math.min(2_000, retryAfterSeconds * 1_000);
  }
  return config.retryBaseMs * 2 ** attempt;
}

/**
 * One API call with timeout + bounded retry on 429/5xx/network.
 * Never throws; the caller decides what a failure means.
 *
 * `retryAmbiguous: false` for non-idempotent creates: a 5xx,
 * network error, or timeout may mean the record was already
 * created server-side, so blindly retrying would duplicate it.
 * Only 429 (rejected before processing) still retries.
 */
async function ghlRequest(
  config: GhlConfig,
  method: 'GET' | 'POST' | 'PUT' | 'DELETE',
  path: string,
  body?: Record<string, unknown>,
  options?: { retryAmbiguous?: boolean }
): Promise<GhlResponse> {
  const retryAmbiguous = options?.retryAmbiguous ?? true;
  let lastError = 'GoHighLevel request failed';
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt += 1) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), config.timeoutMs);
    try {
      const response = await fetch(`${config.apiBase}${path}`, {
        method,
        headers: {
          Authorization: `Bearer ${config.apiKey}`,
          Version: GHL_API_VERSION,
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: controller.signal,
      });
      const text = await response.text().catch(() => '');
      let data: Record<string, unknown> | null = null;
      if (text) {
        try {
          const parsed: unknown = JSON.parse(text);
          if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
            data = parsed as Record<string, unknown>;
          }
        } catch {
          data = null;
        }
      }
      if (response.ok) {
        return { ok: true, status: response.status, data, errorText: '' };
      }
      lastError = upstreamErrorText(response.status, data);
      const retryable =
        response.status === 429 || (retryAmbiguous && response.status >= 500);
      if (!retryable || attempt === MAX_ATTEMPTS - 1) {
        return { ok: false, status: response.status, data, errorText: lastError };
      }
      logger.warn('ghl.request_retry', {
        method,
        path: path.split('?')[0],
        status: response.status,
        attempt: attempt + 1,
      });
      await sleep(
        retryDelayMs(config, attempt, response.headers?.get?.('retry-after') ?? null)
      );
    } catch (error) {
      lastError =
        error instanceof Error && error.name === 'AbortError'
          ? `GoHighLevel request timed out after ${config.timeoutMs}ms`
          : error instanceof Error
            ? sanitizeGoHighLevelErrorText(error.message) ||
              'GoHighLevel sync failed'
            : 'GoHighLevel sync failed';
      if (!retryAmbiguous || attempt === MAX_ATTEMPTS - 1) {
        return { ok: false, status: 0, data: null, errorText: lastError };
      }
      logger.warn('ghl.request_retry', {
        method,
        path: path.split('?')[0],
        status: 0,
        attempt: attempt + 1,
        error: lastError,
      });
      await sleep(retryDelayMs(config, attempt, null));
    } finally {
      clearTimeout(timer);
    }
  }
  return { ok: false, status: 0, data: null, errorText: lastError };
}

function extractContactId(data: Record<string, unknown> | null): string | undefined {
  const contact = data?.contact;
  if (contact && typeof contact === 'object') {
    const id = (contact as Record<string, unknown>).id;
    if (typeof id === 'string' && id) return id;
  }
  return typeof data?.id === 'string' && data.id ? data.id : undefined;
}

/**
 * Upsert a contact (by email), then add/remove tags via the tag
 * endpoints so existing tags are never replaced. If GoHighLevel
 * rejects the custom fields (e.g. they have not been created in
 * the location yet, 400/422), retry the upsert once without them
 * so the contact itself still syncs.
 */
export async function syncContactToGoHighLevel(
  payload: GoHighLevelContactPayload
): Promise<GoHighLevelSyncResult> {
  const config = getConfig();
  if (!config) return { synced: false, reason: 'GoHighLevel is not configured' };

  const email = payload.email?.trim();
  if (!email || !email.includes('@')) {
    return { synced: false, reason: 'GoHighLevel sync skipped: invalid email' };
  }

  const fromName = splitName(payload.name);
  const customFields = cleanCustomFields(payload.customFields, 'contact');
  const baseBody: Record<string, unknown> = {
    locationId: config.locationId,
    email,
    source: payload.source ?? 'GCore',
  };
  const firstName = payload.firstName ?? fromName.firstName;
  const lastName = payload.lastName ?? fromName.lastName;
  if (firstName) baseBody.firstName = firstName;
  if (lastName) baseBody.lastName = lastName;
  if (payload.phone?.trim()) baseBody.phone = payload.phone.trim();
  if (payload.companyName?.trim()) baseBody.companyName = payload.companyName.trim();

  let response = await ghlRequest(config, 'POST', '/contacts/upsert', {
    ...baseBody,
    ...(customFields.length ? { customFields } : {}),
  });
  if (!response.ok && customFields.length && (response.status === 400 || response.status === 422)) {
    logger.warn('ghl.contact_custom_fields_rejected', {
      status: response.status,
      fields: customFields.map((f) => f.key),
    });
    response = await ghlRequest(config, 'POST', '/contacts/upsert', baseBody);
  }
  if (!response.ok) {
    logger.error('ghl.contact_sync_failed', { status: response.status, error: response.errorText });
    return { synced: false, reason: response.errorText };
  }

  const contactId = extractContactId(response.data);
  const tags = [...new Set((payload.tags ?? []).map((t) => t.trim()).filter(Boolean))];
  const removeTags = [
    ...new Set((payload.removeTags ?? []).map((t) => t.trim()).filter(Boolean)),
  ].filter((t) => !tags.includes(t));

  if ((tags.length || removeTags.length) && !contactId) {
    // Real API returns the contact; without an id we cannot use the
    // tag endpoints, and sending tags via upsert would replace all
    // existing tags. Contact synced — log and move on.
    logger.warn('ghl.contact_tags_skipped_no_id', { tags, removeTags });
    return { synced: true, skipped: 'tags_skipped_no_contact_id' };
  }
  if (contactId && tags.length) {
    const tagResponse = await ghlRequest(
      config,
      'POST',
      `/contacts/${encodeURIComponent(contactId)}/tags`,
      { tags }
    );
    if (!tagResponse.ok) {
      logger.error('ghl.contact_add_tags_failed', { status: tagResponse.status, error: tagResponse.errorText });
      return { synced: false, reason: tagResponse.errorText, contactId };
    }
  }
  if (contactId && removeTags.length) {
    const tagResponse = await ghlRequest(
      config,
      'DELETE',
      `/contacts/${encodeURIComponent(contactId)}/tags`,
      { tags: removeTags }
    );
    if (!tagResponse.ok) {
      logger.error('ghl.contact_remove_tags_failed', { status: tagResponse.status, error: tagResponse.errorText });
      return { synced: false, reason: tagResponse.errorText, contactId };
    }
  }

  return contactId ? { synced: true, contactId } : { synced: true };
}

export type GoHighLevelOrderSyncInput = {
  email: string;
  name?: string | null;
  phone?: string | null;
  companyName?: string | null;
  orderNumber: string;
  status: OrderStatus;
  /** Catalog estimate total at placement (list prices, estimates). */
  estimateTotal?: number | null;
  finalTotal?: number | null;
  poNumber?: string | null;
  carrier?: string | null;
  trackingNumber?: string | null;
  invoiceNumber?: string | null;
  invoiceAmount?: number | null;
  invoiceTerms?: string | null;
  source?: string;
  /** Extra contact tags beyond the standard order tags. */
  extraTags?: string[];
  /**
   * 'placement' (default; order/reorder): stamps last-order
   * contact fields + last_order_at, clears dormant.
   * 'admin_transition': opportunity + status tag only — never
   * re-stamps last-order fields or clears dormant, and null
   * final-total/tracking/invoice fields are explicit clears.
   */
  kind?: 'placement' | 'admin_transition';
};

function opportunityCustomFields(
  input: GoHighLevelOrderSyncInput
): { key: string; field_value: string | number | boolean }[] {
  // On an admin transition the fulfillment fields mirror the
  // saved order exactly: a null final total / carrier / tracking
  // / invoice field means the admin cleared it, so send an
  // explicit '' clear (omitting it would leave the stale CRM
  // value). At placement those fields simply don't exist yet,
  // so nulls are omitted as before.
  const clearable = input.kind === 'admin_transition';
  return [
    ...cleanCustomFields(
      [
        { key: GHL_OPPORTUNITY_FIELDS.orderNumber, value: input.orderNumber },
        { key: GHL_OPPORTUNITY_FIELDS.poNumber, value: input.poNumber },
        { key: GHL_OPPORTUNITY_FIELDS.orderStatus, value: input.status },
        { key: GHL_OPPORTUNITY_FIELDS.estimateTotal, value: input.estimateTotal },
        { key: GHL_OPPORTUNITY_FIELDS.organizationName, value: input.companyName },
      ],
      null
    ),
    ...cleanCustomFields(
      [
        { key: GHL_OPPORTUNITY_FIELDS.finalTotal, value: input.finalTotal },
        { key: GHL_OPPORTUNITY_FIELDS.carrier, value: input.carrier },
        { key: GHL_OPPORTUNITY_FIELDS.trackingNumber, value: input.trackingNumber },
        { key: GHL_OPPORTUNITY_FIELDS.invoiceNumber, value: input.invoiceNumber },
        { key: GHL_OPPORTUNITY_FIELDS.invoiceAmount, value: input.invoiceAmount },
        { key: GHL_OPPORTUNITY_FIELDS.invoiceTerms, value: input.invoiceTerms },
      ],
      null,
      { keepEmptyAsClear: clearable }
    ),
  ];
}

type ExistingOpportunity = { id: string };

function matchOpportunity(
  data: Record<string, unknown> | null,
  orderNumber: string
): ExistingOpportunity | null {
  const list = data?.opportunities;
  if (!Array.isArray(list)) return null;
  const expectedName = goHighLevelOpportunityName(orderNumber);
  for (const entry of list) {
    if (!entry || typeof entry !== 'object') continue;
    const opp = entry as Record<string, unknown>;
    if (typeof opp.id !== 'string' || !opp.id) continue;
    if (opp.name === expectedName) return { id: opp.id };
    const fields = opp.customFields;
    if (Array.isArray(fields)) {
      const hit = fields.some((field) => {
        if (!field || typeof field !== 'object') return false;
        const record = field as Record<string, unknown>;
        const value = record.field_value ?? record.fieldValue ?? record.value;
        if (String(value ?? '') !== orderNumber) return false;
        // Only the order-number field itself may match — never a
        // value-only hit on some other field (e.g. a PO number
        // that happens to equal the order number). Some API
        // shapes return id-only fields with no key; those match
        // only when the field name also identifies it.
        if (record.key === GHL_OPPORTUNITY_FIELDS.orderNumber) return true;
        const keyAbsent =
          record.key === undefined || record.key === null || record.key === '';
        if (!keyAbsent) return false;
        const fieldName =
          typeof record.name === 'string'
            ? record.name.trim().toLowerCase().replace(/[\s-]+/g, '_')
            : '';
        return fieldName === GHL_OPPORTUNITY_FIELDS.orderNumber;
      });
      if (hit) return { id: opp.id };
    }
  }
  return null;
}

/**
 * Create-or-update the pipeline opportunity for one order.
 * Requires a contactId (from the contact upsert) and a configured
 * pipeline; both missing cases are reported, not thrown.
 */
export async function syncOrderOpportunityToGoHighLevel(
  input: GoHighLevelOrderSyncInput & { contactId?: string }
): Promise<GoHighLevelSyncResult> {
  const config = getConfig();
  if (!config) return { synced: false, reason: 'GoHighLevel is not configured' };
  if (!config.pipelineId) {
    return {
      synced: true,
      contactId: input.contactId,
      skipped: 'pipeline_not_configured',
    };
  }
  if (!input.contactId) {
    return {
      synced: false,
      reason: 'GoHighLevel opportunity sync skipped: no contact id',
    };
  }

  const name = goHighLevelOpportunityName(input.orderNumber);
  const stageId = goHighLevelStageIdForStatus(input.status);
  if (!stageId) {
    logger.warn('ghl.opportunity_stage_not_configured', {
      orderNumber: input.orderNumber,
      status: input.status,
    });
  }
  // Cleared final total falls back to the estimate so
  // monetaryValue never keeps a stale final amount; with neither
  // total known, an admin sync sends 0 to clear it explicitly.
  const monetaryValue =
    input.finalTotal ??
    input.estimateTotal ??
    (input.kind === 'admin_transition' ? 0 : null);
  const customFields = opportunityCustomFields(input);

  // Idempotency search first. A failed search must NOT fall
  // through to create — that is how duplicates happen on retry.
  // List the contact's opportunities in this pipeline (limit 100)
  // and match locally; a free-text `q` filter can miss records
  // and cause duplicate creates. (GET /opportunities/search is
  // deprecated in newer API versions — see header note.)
  const searchParams = new URLSearchParams({
    location_id: config.locationId,
    pipeline_id: config.pipelineId,
    contact_id: input.contactId,
    status: 'all',
    limit: '100',
  });
  const search = await ghlRequest(
    config,
    'GET',
    `/opportunities/search?${searchParams.toString()}`
  );
  if (!search.ok) {
    logger.error('ghl.opportunity_search_failed', {
      orderNumber: input.orderNumber,
      status: search.status,
      error: search.errorText,
    });
    return { synced: false, reason: search.errorText, contactId: input.contactId };
  }

  const existing = matchOpportunity(search.data, input.orderNumber);
  const sharedBody: Record<string, unknown> = {
    pipelineId: config.pipelineId,
    name,
    status: goHighLevelOpportunityStatus(input.status),
    contactId: input.contactId,
    ...(stageId ? { pipelineStageId: stageId } : {}),
    ...(monetaryValue !== null ? { monetaryValue } : {}),
    ...(customFields.length ? { customFields } : {}),
  };

  const sendOpportunity = (body: Record<string, unknown>) =>
    existing
      ? ghlRequest(
          config,
          'PUT',
          `/opportunities/${encodeURIComponent(existing.id)}`,
          body
        )
      : ghlRequest(
          config,
          'POST',
          '/opportunities/',
          {
            ...body,
            locationId: config.locationId,
            source: input.source ?? 'GCore',
          },
          // Create is not idempotent: never blind-retry an
          // ambiguous 5xx/network/timeout (it may have created
          // the record); only 429 retries. The next sync's
          // search finds and updates whatever landed.
          { retryAmbiguous: false }
        );

  let response = await sendOpportunity(sharedBody);
  const clearFields = customFields.filter((f) => f.field_value === '');
  if (
    !response.ok &&
    clearFields.length &&
    (response.status === 400 || response.status === 422)
  ) {
    // The API rejected the explicit '' clears (400/422 means
    // nothing was written, so this retry cannot duplicate).
    // Resend without them so the stage/status still move; the
    // cleared values may linger in CRM until manually removed.
    logger.warn('ghl.opportunity_clear_fields_rejected', {
      orderNumber: input.orderNumber,
      status: response.status,
      fields: clearFields.map((f) => f.key),
    });
    response = await sendOpportunity({
      ...sharedBody,
      customFields: customFields.filter((f) => f.field_value !== ''),
    });
  }

  if (!response.ok) {
    logger.error('ghl.opportunity_sync_failed', {
      orderNumber: input.orderNumber,
      status: response.status,
      error: response.errorText,
      existing: Boolean(existing),
    });
    return { synced: false, reason: response.errorText, contactId: input.contactId };
  }

  const opportunity = response.data?.opportunity;
  const opportunityId =
    opportunity && typeof opportunity === 'object'
      ? ((opportunity as Record<string, unknown>).id as string | undefined)
      : existing?.id;
  logger.info('ghl.opportunity_synced', {
    orderNumber: input.orderNumber,
    orderStatus: input.status,
    created: !existing,
    stageConfigured: Boolean(stageId),
  });
  return {
    synced: true,
    contactId: input.contactId,
    ...(typeof opportunityId === 'string' && opportunityId
      ? { opportunityId }
      : {}),
    ...(stageId ? {} : { skipped: 'stage_not_configured' }),
  };
}

/**
 * Full order sync: contact upsert then the pipeline opportunity.
 *
 * Placement/reorder (kind 'placement', the default): order +
 * customer + status tags, dormant cleared, last-order custom
 * fields stamped (last_order_at is date-only, YYYY-MM-DD, for a
 * GHL date field).
 *
 * Admin fulfillment transition (kind 'admin_transition'):
 * opportunity + per-status tag only. It must NOT re-stamp
 * last_order_at, clear dormant, or overwrite last-order fields —
 * the order being worked may not be the customer's latest, and
 * fulfillment activity is not a new order. (last_order_status
 * is skipped for the same reason.)
 */
export async function syncOrderToGoHighLevel(
  input: GoHighLevelOrderSyncInput
): Promise<GoHighLevelSyncResult> {
  const config = getConfig();
  if (!config) return { synced: false, reason: 'GoHighLevel is not configured' };

  const isAdminTransition = input.kind === 'admin_transition';
  const staleStatusTags = (
    ['pending', 'confirmed', 'fulfilled', 'shipped', 'invoiced', 'delivered', 'cancelled'] as OrderStatus[]
  )
    .filter((status) => status !== input.status)
    .map((status) => `GCore Order: ${status}`);

  const contact = await syncContactToGoHighLevel({
    email: input.email,
    name: input.name,
    phone: input.phone,
    companyName: input.companyName,
    tags: isAdminTransition
      ? [`GCore Order: ${input.status}`]
      : [
          GHL_TAGS.order,
          GHL_TAGS.customer,
          `GCore Order: ${input.status}`,
          ...(input.extraTags ?? []),
        ],
    // Placement clears dormant; both clear stale per-status tags
    // so exactly one `GCore Order: <status>` tag remains.
    removeTags: isAdminTransition
      ? staleStatusTags
      : [GHL_TAGS.dormant, ...staleStatusTags],
    customFields: isAdminTransition
      ? []
      : [
          { key: GHL_CONTACT_FIELDS.companyName, value: input.companyName },
          { key: GHL_CONTACT_FIELDS.lastOrderNumber, value: input.orderNumber },
          { key: GHL_CONTACT_FIELDS.lastOrderStatus, value: input.status },
          { key: GHL_CONTACT_FIELDS.lastOrderEstimateTotal, value: input.estimateTotal },
          { key: GHL_CONTACT_FIELDS.lastOrderFinalTotal, value: input.finalTotal },
          {
            key: GHL_CONTACT_FIELDS.lastOrderAt,
            // Date-only (UTC) to match a GHL date custom field;
            // see TODO-admin-env.md. Do not send a timestamp.
            value: new Date().toISOString().slice(0, 10),
          },
        ],
    source: input.source ?? 'GCore Order',
  });
  if (!contact.synced && !contact.contactId) return contact;
  // A tag add/remove failure still leaves us a known contactId:
  // don't let it block the opportunity sync.
  const tagFailure = !contact.synced;

  const opportunity = await syncOrderOpportunityToGoHighLevel({
    ...input,
    contactId: contact.contactId,
  });
  if (tagFailure && opportunity.synced && !opportunity.skipped) {
    return { ...opportunity, skipped: 'contact_tags_failed' };
  }
  return opportunity;
}

export type GoHighLevelAccountSyncInput = {
  email: string;
  name?: string | null;
  phone?: string | null;
  companyName?: string | null;
};

/** New signup: pending-approval tag + approval_status custom field. */
export async function syncSignupToGoHighLevel(
  input: GoHighLevelAccountSyncInput
): Promise<GoHighLevelSyncResult> {
  return syncContactToGoHighLevel({
    email: input.email,
    name: input.name,
    phone: input.phone,
    companyName: input.companyName,
    tags: [GHL_TAGS.signup, GHL_TAGS.pendingApproval],
    customFields: [
      { key: GHL_CONTACT_FIELDS.approvalStatus, value: 'pending' },
      { key: GHL_CONTACT_FIELDS.companyName, value: input.companyName },
    ],
    source: 'GCore Signup',
  });
}

/**
 * Admin approval decision: exactly one of pending/approved/disabled
 * tags remains, approval_status custom field mirrors the profile.
 */
export async function syncApprovalStatusToGoHighLevel(
  input: GoHighLevelAccountSyncInput & { approvalStatus: ApprovalStatus }
): Promise<GoHighLevelSyncResult> {
  const tagByStatus: Record<ApprovalStatus, string> = {
    pending: GHL_TAGS.pendingApproval,
    approved: GHL_TAGS.approved,
    disabled: GHL_TAGS.disabled,
  };
  const activeTag = tagByStatus[input.approvalStatus];
  return syncContactToGoHighLevel({
    email: input.email,
    name: input.name,
    phone: input.phone,
    companyName: input.companyName,
    tags: [activeTag],
    removeTags: Object.values(tagByStatus).filter((tag) => tag !== activeTag),
    customFields: [
      { key: GHL_CONTACT_FIELDS.approvalStatus, value: input.approvalStatus },
      { key: GHL_CONTACT_FIELDS.companyName, value: input.companyName },
    ],
    source: 'GCore Account Approval',
  });
}
