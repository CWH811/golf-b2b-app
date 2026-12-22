import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  EMPTY_FULFILLMENT,
  allowedNextStatuses,
  isAllowedTransition,
  isMissingFulfillmentSchemaError,
  legacyAllowedNextStatuses,
  parseFulfillment,
  shouldEmailStatusUpdate,
  trackingUrl,
  validateFulfillmentUpdate,
  validateLegacyFulfillmentUpdate,
  type FulfillmentFields,
} from '@/lib/fulfillment';
import { ESTIMATE_PRICING_NOTE } from '@/lib/pricing';
import {
  buildNewOrderNotifications,
  buildStatusNotification,
  type OrderNotificationContext,
} from '@/lib/notifications';

const EMPTY: FulfillmentFields = {
  finalTotal: null,
  carrier: null,
  trackingNumber: null,
  invoiceNumber: null,
  invoiceAmount: null,
  invoiceTerms: null,
};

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
  contactName: 'Sam Rivera',
  orgName: 'Granite Falls',
  poNumber: 'PO-42',
};

describe('fulfillment transitions', () => {
  it('allows the forward flow and skips', () => {
    expect(isAllowedTransition('pending', 'confirmed')).toBe(true);
    expect(isAllowedTransition('pending', 'shipped')).toBe(true);
    expect(isAllowedTransition('confirmed', 'shipped')).toBe(true);
    expect(isAllowedTransition('shipped', 'invoiced')).toBe(true);
    expect(isAllowedTransition('invoiced', 'delivered')).toBe(true);
    expect(isAllowedTransition('fulfilled', 'shipped')).toBe(true);
  });

  it('rejects backward and terminal moves', () => {
    expect(isAllowedTransition('shipped', 'confirmed')).toBe(false);
    expect(isAllowedTransition('delivered', 'shipped')).toBe(false);
    expect(isAllowedTransition('cancelled', 'pending')).toBe(false);
    expect(isAllowedTransition('shipped', 'cancelled')).toBe(false);
    expect(isAllowedTransition('pending', 'fulfilled')).toBe(false);
  });

  it('allows cancel only before shipping and same-status edits', () => {
    expect(allowedNextStatuses('pending')).toContain('cancelled');
    expect(allowedNextStatuses('confirmed')).toContain('cancelled');
    expect(allowedNextStatuses('shipped')).not.toContain('cancelled');
    expect(isAllowedTransition('shipped', 'shipped')).toBe(true);
    expect(allowedNextStatuses('delivered')).toEqual(['delivered']);
  });
});

describe('validateFulfillmentUpdate', () => {
  it('requires final total to confirm', () => {
    const missing = validateFulfillmentUpdate(
      { status: 'confirmed' },
      'pending',
      EMPTY
    );
    expect(missing.ok).toBe(false);
    const ok = validateFulfillmentUpdate(
      { status: 'confirmed', final_total: '55.50' },
      'pending',
      EMPTY
    );
    expect(ok).toMatchObject({ ok: true, fields: { finalTotal: 55.5 } });
  });

  it('requires carrier + tracking to ship, invoice fields to invoice', () => {
    const confirmed: FulfillmentFields = { ...EMPTY, finalTotal: 55.5 };
    expect(
      validateFulfillmentUpdate({ status: 'shipped' }, 'confirmed', confirmed).ok
    ).toBe(false);
    const shipped = validateFulfillmentUpdate(
      { status: 'shipped', carrier: 'UPS', tracking_number: '1Z999' },
      'confirmed',
      confirmed
    );
    expect(shipped).toMatchObject({
      ok: true,
      fields: { finalTotal: 55.5, carrier: 'UPS', trackingNumber: '1Z999' },
    });
    if (!shipped.ok) throw new Error('expected ok');
    expect(
      validateFulfillmentUpdate({ status: 'invoiced' }, 'shipped', shipped.fields)
        .ok
    ).toBe(false);
    const invoiced = validateFulfillmentUpdate(
      {
        status: 'invoiced',
        invoice_number: 'INV-1',
        invoice_amount: 55.5,
        invoice_terms: 'Net 30',
      },
      'shipped',
      shipped.fields
    );
    expect(invoiced).toMatchObject({
      ok: true,
      fields: { invoiceNumber: 'INV-1', invoiceAmount: 55.5, invoiceTerms: 'Net 30' },
    });
  });

  it('rejects invalid amounts, overlong text, and backward moves', () => {
    expect(
      validateFulfillmentUpdate(
        { status: 'confirmed', final_total: -1 },
        'pending',
        EMPTY
      ).ok
    ).toBe(false);
    expect(
      validateFulfillmentUpdate(
        { status: 'confirmed', final_total: 'abc' },
        'pending',
        EMPTY
      ).ok
    ).toBe(false);
    expect(
      validateFulfillmentUpdate(
        { status: 'pending' },
        'shipped',
        { ...EMPTY, finalTotal: 10, carrier: 'UPS', trackingNumber: '1Z' }
      ).ok
    ).toBe(false);
    expect(
      validateFulfillmentUpdate({ status: 'bogus' }, 'pending', EMPTY).ok
    ).toBe(false);
  });

  it('same-status save keeps stored fields (no resend trigger)', () => {
    const stored: FulfillmentFields = {
      ...EMPTY,
      finalTotal: 55.5,
      carrier: 'UPS',
      trackingNumber: '1Z999',
    };
    const result = validateFulfillmentUpdate({ status: 'shipped' }, 'shipped', stored);
    expect(result).toMatchObject({ ok: true, status: 'shipped', fields: stored });
  });
});

describe('legacy (pre-migration) fulfillment updates', () => {
  it('allows shipped/fulfilled with no fulfillment fields', () => {
    // Deploy-before-migration: the columns do not exist yet, so
    // these must not demand final total / carrier / tracking.
    expect(
      validateLegacyFulfillmentUpdate({ status: 'shipped' }, 'pending')
    ).toMatchObject({ ok: true, status: 'shipped', resendEmail: false });
    expect(
      validateLegacyFulfillmentUpdate({ status: 'fulfilled' }, 'pending')
    ).toMatchObject({ ok: true, status: 'fulfilled' });
    expect(
      validateLegacyFulfillmentUpdate({ status: 'shipped' }, 'fulfilled').ok
    ).toBe(true);
    expect(
      validateLegacyFulfillmentUpdate({ status: 'cancelled' }, 'pending').ok
    ).toBe(true);
    expect(legacyAllowedNextStatuses('pending')).toEqual([
      'pending',
      'fulfilled',
      'shipped',
      'cancelled',
    ]);
  });

  it('accepts the explicit nulls the admin form sends for blank inputs', () => {
    expect(
      validateLegacyFulfillmentUpdate(
        {
          status: 'shipped',
          final_total: null,
          carrier: null,
          tracking_number: '',
          invoice_number: null,
          invoice_amount: null,
          invoice_terms: null,
        },
        'pending'
      ).ok
    ).toBe(true);
  });

  it('answers migrationRequired for post-migration statuses or fields', () => {
    // Never silently drop a final total/tracking that cannot be stored.
    for (const body of [
      { status: 'confirmed', final_total: 55.5 },
      { status: 'invoiced' },
      { status: 'delivered' },
      { status: 'shipped', carrier: 'UPS', tracking_number: '1Z999' },
      { status: 'fulfilled', final_total: 55.5 },
    ]) {
      expect(validateLegacyFulfillmentUpdate(body, 'pending')).toMatchObject({
        ok: false,
        migrationRequired: true,
      });
    }
  });

  it('still rejects backward legacy moves as plain validation errors', () => {
    expect(
      validateLegacyFulfillmentUpdate({ status: 'cancelled' }, 'shipped')
    ).toMatchObject({ ok: false });
    expect(
      validateLegacyFulfillmentUpdate({ status: 'pending' }, 'fulfilled').ok
    ).toBe(false);
    expect(
      validateLegacyFulfillmentUpdate({ status: 'bogus' }, 'pending').ok
    ).toBe(false);
  });
});

describe('explicit resend / email-customer action', () => {
  const stored: FulfillmentFields = {
    ...EMPTY,
    finalTotal: 55.5,
    carrier: 'UPS',
    trackingNumber: '1Z999',
  };

  it('defaults same-status saves to no email', () => {
    const result = validateFulfillmentUpdate(
      { status: 'shipped', tracking_number: '1ZCORRECTED' },
      'shipped',
      stored
    );
    expect(result).toMatchObject({ ok: true, resendEmail: false });
    expect(shouldEmailStatusUpdate('shipped', 'shipped', false)).toBe(false);
  });

  it('resend_email on a same-status save emails with corrected fields', () => {
    const result = validateFulfillmentUpdate(
      { status: 'shipped', tracking_number: '1ZCORRECTED', resend_email: true },
      'shipped',
      stored
    );
    expect(result).toMatchObject({
      ok: true,
      resendEmail: true,
      fields: { trackingNumber: '1ZCORRECTED', finalTotal: 55.5 },
    });
    expect(shouldEmailStatusUpdate('shipped', 'shipped', true)).toBe(true);
    // Aliases parse the same way.
    expect(
      validateFulfillmentUpdate(
        { status: 'shipped', email_customer: true },
        'shipped',
        stored
      )
    ).toMatchObject({ ok: true, resendEmail: true });
    // Legacy same-status resend works pre-migration too.
    expect(
      validateLegacyFulfillmentUpdate(
        { status: 'shipped', resend_email: true },
        'shipped'
      )
    ).toMatchObject({ ok: true, resendEmail: true });
  });

  it('status changes email regardless of the flag', () => {
    expect(shouldEmailStatusUpdate('confirmed', 'shipped', false)).toBe(true);
    expect(shouldEmailStatusUpdate('pending', 'cancelled', false)).toBe(true);
  });

  it('rejects a non-boolean flag and resend while still Received', () => {
    expect(
      validateFulfillmentUpdate(
        { status: 'shipped', resend_email: 'yes' },
        'shipped',
        stored
      ).ok
    ).toBe(false);
    expect(
      validateFulfillmentUpdate(
        { status: 'pending', resend_email: true },
        'pending',
        EMPTY
      ).ok
    ).toBe(false);
  });
});

describe('trackingUrl', () => {
  it('derives carrier URLs and encodes the number', () => {
    expect(trackingUrl('UPS', '1Z 999')).toContain('ups.com/track?tracknum=1Z%20999');
    expect(trackingUrl('FedEx Ground', '123')).toContain('fedex.com');
    expect(trackingUrl('USPS', '9400')).toContain('tools.usps.com');
    expect(trackingUrl('DHL Express', 'JD1')).toContain('dhl.com');
  });

  it('returns null for unknown carriers or missing numbers', () => {
    expect(trackingUrl('Local courier', 'ABC')).toBeNull();
    expect(trackingUrl('UPS', null)).toBeNull();
    expect(trackingUrl(null, 'ABC')).toBeNull();
  });
});

describe('fulfillment emails', () => {
  it('personalizes the received confirmation with estimate labeling', () => {
    const [, customer] = buildNewOrderNotifications(CONTEXT, {});
    expect(customer.subject).toContain('received');
    expect(customer.text).toContain('Hi Sam and the Granite Falls team,');
    expect(customer.text).toContain('Estimated total: $59.98');
    expect(customer.text).toContain('confirm the final price');
  });

  it('confirmed email carries the final total', () => {
    const email = buildStatusNotification({
      ...CONTEXT,
      status: 'confirmed',
      fulfillment: { ...EMPTY, finalTotal: 55.5 },
    });
    expect(email?.subject).toContain('confirmed');
    expect(email?.subject).toContain('$55.50');
    expect(email?.text).toContain('Hi Sam and the Granite Falls team,');
    expect(email?.text).toContain('Final total: $55.50');
  });

  it('shipped email carries carrier, tracking number, and link', () => {
    const email = buildStatusNotification({
      ...CONTEXT,
      status: 'shipped',
      fulfillment: {
        ...EMPTY,
        finalTotal: 55.5,
        carrier: 'UPS',
        trackingNumber: '1Z999AA10123456784',
      },
    });
    expect(email?.subject).toContain('shipped via UPS');
    expect(email?.text).toContain('Tracking number: 1Z999AA10123456784');
    expect(email?.text).toContain(
      'https://www.ups.com/track?tracknum=1Z999AA10123456784'
    );
  });

  it('invoiced email carries number, amount, terms, and PO', () => {
    const email = buildStatusNotification({
      ...CONTEXT,
      status: 'invoiced',
      fulfillment: {
        ...EMPTY,
        finalTotal: 55.5,
        carrier: 'UPS',
        trackingNumber: '1Z999',
        invoiceNumber: 'INV-2026-001',
        invoiceAmount: 55.5,
        invoiceTerms: 'Net 30',
      },
    });
    expect(email?.subject).toContain('INV-2026-001');
    expect(email?.text).toContain('Invoice amount: $55.50');
    expect(email?.text).toContain('Terms: Net 30');
    expect(email?.text).toContain('PO number: PO-42');
  });

  it('unknown carrier ships without a tracking link', () => {
    const email = buildStatusNotification({
      ...CONTEXT,
      status: 'shipped',
      fulfillment: {
        ...EMPTY,
        finalTotal: 55.5,
        carrier: 'Local courier',
        trackingNumber: 'ABC123',
      },
    });
    expect(email?.text).toContain('Tracking number: ABC123');
    expect(email?.text).not.toContain('Track your shipment:');
  });

  it('confirmed/invoiced/shipped/delivered demote the estimate, drop the note', () => {
    const fulfillment: FulfillmentFields = {
      finalTotal: 55.5,
      carrier: 'UPS',
      trackingNumber: '1Z999',
      invoiceNumber: 'INV-1',
      invoiceAmount: 55.5,
      invoiceTerms: 'Net 30',
    };
    for (const status of ['confirmed', 'shipped', 'invoiced', 'delivered']) {
      const email = buildStatusNotification({ ...CONTEXT, status, fulfillment });
      expect(email?.text).toContain('Original estimate: $59.98');
      expect(email?.text).not.toContain('Estimated total:');
      expect(email?.text).not.toContain(ESTIMATE_PRICING_NOTE);
      expect(email?.text).not.toContain(
        'Prices shown are distributor list prices'
      );
    }
    // The authoritative amounts still lead each email.
    expect(
      buildStatusNotification({ ...CONTEXT, status: 'confirmed', fulfillment })
        ?.text
    ).toContain('Final total: $55.50');
    expect(
      buildStatusNotification({ ...CONTEXT, status: 'invoiced', fulfillment })
        ?.text
    ).toContain('Invoice amount: $55.50');
    expect(
      buildStatusNotification({ ...CONTEXT, status: 'delivered', fulfillment })
        ?.text
    ).toContain('Final total: $55.50');
  });

  it('cancelled carries no estimate block; pre-confirmation keeps it', () => {
    const cancelled = buildStatusNotification({
      ...CONTEXT,
      status: 'cancelled',
      fulfillment: { ...EMPTY, finalTotal: 55.5 },
    });
    expect(cancelled?.text).not.toContain('Estimated total:');
    expect(cancelled?.text).not.toContain('Original estimate:');
    expect(cancelled?.text).not.toContain(ESTIMATE_PRICING_NOTE);

    // Legacy fulfilled without a final total: nothing confirmed yet,
    // so the full estimate label stays.
    const fulfilled = buildStatusNotification({
      ...CONTEXT,
      status: 'fulfilled',
      fulfillment: EMPTY,
    });
    expect(fulfilled?.text).toContain('Estimated total: $59.98');
    expect(fulfilled?.text).toContain(ESTIMATE_PRICING_NOTE);
  });
});

describe('schema tolerance helpers', () => {
  it('detects missing-column/function errors by code only', () => {
    for (const code of ['42703', '42883', 'PGRST202', 'PGRST204']) {
      expect(isMissingFulfillmentSchemaError({ code })).toBe(true);
    }
    // RPC validation errors mention field names; matching the
    // message would misreport them as a missing migration (503
    // instead of the real 400). Code gates the check.
    expect(
      isMissingFulfillmentSchemaError({
        code: 'P0001',
        message:
          'Enter the carrier and tracking number before marking this order shipped.',
      })
    ).toBe(false);
    expect(
      isMissingFulfillmentSchemaError({
        message: 'column orders.final_total does not exist',
      })
    ).toBe(false);
    expect(isMissingFulfillmentSchemaError({ code: '42501', message: 'denied' })).toBe(false);
    expect(isMissingFulfillmentSchemaError(null)).toBe(false);
  });

  it('parses fulfillment rows and legacy rows', () => {
    expect(parseFulfillment({})).toEqual(EMPTY_FULFILLMENT);
    expect(
      parseFulfillment({ final_total: '55.50', carrier: 'UPS', shipped_at: '2026-12-22T00:00:00Z' })
    ).toMatchObject({ finalTotal: 55.5, carrier: 'UPS' });
  });
});

/**
 * Structural balance check for PL/pgSQL bodies. String-contains
 * tests cannot catch an extra/missing `end if;` (the 2026-12-22
 * fulfillment migration shipped one and would have aborted in
 * Postgres), so tokenize every $$...$$ body with comments and
 * string literals stripped and stack-check the block keywords:
 * if/end if, loop/end loop, case/end, begin/end, with elsif/else
 * only inside an if or case. Returns an error string, or null.
 */
function plpgsqlBalanceError(sql: string): string | null {
  let stripped = '';
  for (let i = 0; i < sql.length; i++) {
    if (sql.startsWith('--', i)) {
      const newline = sql.indexOf('\n', i);
      i = newline === -1 ? sql.length : newline;
      stripped += '\n';
    } else if (sql[i] === "'") {
      i++;
      while (i < sql.length) {
        if (sql[i] === "'" && sql[i + 1] === "'") i += 2;
        else if (sql[i] === "'") break;
        else i++;
      }
      stripped += "''";
    } else {
      stripped += sql[i];
    }
  }
  const bodies = [...stripped.matchAll(/\$\$([\s\S]*?)\$\$/g)].map((m) => m[1]);
  if (bodies.length === 0) return 'no $$...$$ PL/pgSQL bodies found';
  for (const [index, body] of bodies.entries()) {
    // Keep ; and , as tokens so `end; if ...` is not read as `end if`.
    const tokens = body.toLowerCase().match(/[a-z_]+|[;,]/g) ?? [];
    const stack: string[] = [];
    for (let i = 0; i < tokens.length; i++) {
      const token = tokens[i];
      if (token === 'end') {
        const next = tokens[i + 1];
        const expected =
          next === 'if' || next === 'loop' || next === 'case' ? next : null;
        if (expected) i++;
        const top = stack.pop();
        const ok = expected
          ? top === expected
          : top === 'begin' || top === 'case';
        if (!ok) {
          return `body ${index}: 'end${expected ? ` ${expected}` : ''}' closes '${top ?? 'nothing'}' (stack: ${stack.join(' > ') || 'empty'})`;
        }
      } else if (
        token === 'if' ||
        token === 'loop' ||
        token === 'case' ||
        token === 'begin'
      ) {
        stack.push(token);
      } else if (token === 'elsif' || token === 'else') {
        const top = stack[stack.length - 1];
        if (top !== 'if' && top !== 'case') {
          return `body ${index}: '${token}' outside if/case (stack: ${stack.join(' > ') || 'empty'})`;
        }
      }
    }
    if (stack.length > 0) {
      return `body ${index}: unclosed ${stack.join(' > ')}`;
    }
  }
  return null;
}

describe('fulfillment migration', () => {
  const migration = readFileSync(
    join(process.cwd(), 'supabase/migrations/20261222010000_fulfillment.sql'),
    'utf8'
  );
  const paste = readFileSync(
    join(process.cwd(), 'supabase/manual/20261222_fulfillment_paste.sql'),
    'utf8'
  );

  it('adds columns, status check, and admin-only RPC', () => {
    for (const column of [
      'final_total', 'confirmed_at', 'carrier', 'tracking_number',
      'shipped_at', 'invoice_number', 'invoice_amount', 'invoice_terms',
      'invoiced_at', 'delivered_at',
    ]) {
      expect(migration).toContain(column);
    }
    expect(migration).toContain("'pending', 'confirmed', 'shipped', 'invoiced', 'delivered'");
    expect(migration).toContain('admin_update_order_fulfillment');
    expect(migration).toContain('public.is_admin()');
    expect(migration).toMatch(
      /revoke all on function public\.admin_update_order_fulfillment\([^)]*\) from anon/
    );
  });

  it('removes the org-pricing override from create_order but keeps org stamp', () => {
    expect(migration).not.toContain('from public.org_pricing');
    expect(migration).not.toContain('v_org_price');
    expect(migration).toContain('org_id');
    expect(migration).toContain('sell_price');
  });

  it('every PL/pgSQL body is structurally balanced (migration + paste)', () => {
    // 2 do-blocks + admin RPC + create_order; paste adds its backup do-block.
    expect(plpgsqlBalanceError(migration)).toBeNull();
    expect(plpgsqlBalanceError(paste)).toBeNull();
  });

  it('paste backs up first with RLS on every backup table', () => {
    for (const table of [
      'orders_backup_20261222_fulfillment',
      'order_items_backup_20261222_fulfillment',
      'profiles_backup_20261222_fulfillment',
      'organizations_backup_20261222_fulfillment',
      'orders_backup_20261222',
      'order_items_backup_20261222',
    ]) {
      expect(paste).toContain(table);
    }
    expect(paste).toContain('enable row level security');
    expect(paste.indexOf('create table if not exists public.orders_backup'))
      .toBeLessThan(paste.indexOf('begin;'));
  });
});
