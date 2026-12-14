// Step 4 onboarding: account profiles + approval gating (pure logic).
//
// Approval model (Colin approved Steps 3-5, 2026-12-13): signup
// captures name, course/company, and phone; the account starts
// 'pending' and cannot scan or order until an admin approves it.
// Pending accounts MAY browse the visible catalog meanwhile (prices
// are the public sell prices; org pricing only applies at order
// time, server-side). Disabled accounts lose scan/order too.
// The database enforces all of this (profiles RLS + guard trigger,
// assert_can_order in create_order, is_approved() in the scan
// route); this module is the shared client/API vocabulary so the
// UI, routes, and tests all agree on states and messages.

export type ApprovalStatus = 'pending' | 'approved' | 'disabled';

export const APPROVAL_STATUSES: ApprovalStatus[] = [
  'pending',
  'approved',
  'disabled',
];

export interface Profile {
  userId: string;
  email: string | null;
  fullName: string | null;
  phone: string | null;
  companyName: string | null;
  organizationId: string | null;
  approvalStatus: ApprovalStatus;
  createdAt: string | null;
  updatedAt: string | null;
}

export const ACCOUNT_PENDING_MESSAGE =
  'Your account is awaiting approval. You can browse the catalog meanwhile — scanning and ordering unlock once your account is approved.';

export const ACCOUNT_DISABLED_MESSAGE =
  'Your account has been disabled. Please contact GCore support if you believe this is a mistake.';

export const ACCOUNT_PENDING_ORDER_MESSAGE =
  'Account pending approval: ordering unlocks once your account is approved. You can browse the catalog meanwhile.';

export const ACCOUNT_DISABLED_ORDER_MESSAGE =
  'Account disabled: ordering is unavailable. Please contact GCore support.';

function asTrimmedString(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

export function isApprovalStatus(value: unknown): value is ApprovalStatus {
  return (
    value === 'pending' || value === 'approved' || value === 'disabled'
  );
}

/** Normalize a profiles row (snake_case) into a Profile, or null. */
export function parseProfile(row: unknown): Profile | null {
  if (!row || typeof row !== 'object' || Array.isArray(row)) return null;
  const record = row as Record<string, unknown>;
  const userId = asTrimmedString(record.user_id);
  if (!userId) return null;
  return {
    userId,
    email: asTrimmedString(record.email),
    fullName: asTrimmedString(record.full_name),
    phone: asTrimmedString(record.phone),
    companyName: asTrimmedString(record.company_name),
    organizationId: asTrimmedString(record.organization_id),
    // Unknown/missing status is treated as pending: fail closed.
    approvalStatus: isApprovalStatus(record.approval_status)
      ? record.approval_status
      : 'pending',
    createdAt: asTrimmedString(record.created_at),
    updatedAt: asTrimmedString(record.updated_at),
  };
}

export interface ApprovalGate {
  state: 'approved' | 'pending' | 'disabled';
  canScan: boolean;
  canOrder: boolean;
  /** Visible-catalog browse is allowed in every state (Step 4 default). */
  canBrowseCatalog: true;
  message: string | null;
}

/**
 * What an account may do. Admins are always approved-equivalent
 * (mirrors public.is_approved() in the Step 4 migration). A missing
 * profile is pending (fail closed) unless the user is an admin.
 */
export function approvalGate(
  status: ApprovalStatus | null | undefined,
  isAdmin: boolean
): ApprovalGate {
  if (isAdmin || status === 'approved') {
    return {
      state: 'approved',
      canScan: true,
      canOrder: true,
      canBrowseCatalog: true,
      message: null,
    };
  }
  if (status === 'disabled') {
    return {
      state: 'disabled',
      canScan: false,
      canOrder: false,
      canBrowseCatalog: true,
      message: ACCOUNT_DISABLED_MESSAGE,
    };
  }
  return {
    state: 'pending',
    canScan: false,
    canOrder: false,
    canBrowseCatalog: true,
    message: ACCOUNT_PENDING_MESSAGE,
  };
}

// ── Signup validation ──────────────────────────────────────────

export const MAX_NAME_LENGTH = 120;
export const MAX_COMPANY_LENGTH = 160;
export const MAX_PHONE_LENGTH = 32;
export const MIN_PASSWORD_LENGTH = 8;

export interface SignupInput {
  fullName: string;
  companyName: string;
  phone: string;
  email: string;
  password: string;
}

export type SignupValidation =
  | { ok: true; value: SignupInput }
  | { ok: false; errors: Partial<Record<keyof SignupInput, string>> };

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Digits (7-15, E.164-ish) after stripping +, spaces, (), -, dots. */
export function isValidPhone(value: string): boolean {
  if (!/^\+?[0-9\s().-]+$/.test(value.trim())) return false;
  const digits = value.replace(/\D/g, '');
  return digits.length >= 7 && digits.length <= 15;
}

export function validateSignupInput(input: {
  fullName?: unknown;
  companyName?: unknown;
  phone?: unknown;
  email?: unknown;
  password?: unknown;
}): SignupValidation {
  const errors: Partial<Record<keyof SignupInput, string>> = {};

  const fullName = asTrimmedString(input.fullName) ?? '';
  if (!fullName) errors.fullName = 'Please enter your name.';
  else if (fullName.length > MAX_NAME_LENGTH)
    errors.fullName = `Name is too long (max ${MAX_NAME_LENGTH} characters).`;

  const companyName = asTrimmedString(input.companyName) ?? '';
  if (!companyName)
    errors.companyName = 'Please enter your course or company name.';
  else if (companyName.length > MAX_COMPANY_LENGTH)
    errors.companyName = `Course/company is too long (max ${MAX_COMPANY_LENGTH} characters).`;

  const phone = asTrimmedString(input.phone) ?? '';
  if (!phone) errors.phone = 'Please enter a phone number.';
  else if (phone.length > MAX_PHONE_LENGTH || !isValidPhone(phone))
    errors.phone = 'Please enter a valid phone number.';

  const email = (asTrimmedString(input.email) ?? '').toLowerCase();
  if (!email) errors.email = 'Please enter your email.';
  else if (!EMAIL_PATTERN.test(email))
    errors.email = 'Please enter a valid email address.';

  const password = typeof input.password === 'string' ? input.password : '';
  if (!password) errors.password = 'Please choose a password.';
  else if (password.length < MIN_PASSWORD_LENGTH)
    errors.password = `Password must be at least ${MIN_PASSWORD_LENGTH} characters.`;

  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return {
    ok: true,
    value: { fullName, companyName, phone, email, password },
  };
}

export function validatePassword(password: unknown): string | null {
  if (typeof password !== 'string' || password.length === 0)
    return 'Please choose a password.';
  if (password.length < MIN_PASSWORD_LENGTH)
    return `Password must be at least ${MIN_PASSWORD_LENGTH} characters.`;
  return null;
}

// ── Profile self-update guard ──────────────────────────────────
// A customer may edit their own name/phone/company. approval_status,
// organization_id, user_id, and email are admin/system-controlled:
// the database guard trigger rejects changes to them, and this
// sanitizer keeps the client from ever sending them.

export interface ProfileSelfUpdate {
  full_name?: string | null;
  phone?: string | null;
  company_name?: string | null;
}

export type ProfileUpdateValidation =
  | { ok: true; value: ProfileSelfUpdate }
  | { ok: false; error: string };

export function sanitizeProfileSelfUpdate(
  input: Record<string, unknown>
): ProfileUpdateValidation {
  const update: ProfileSelfUpdate = {};

  if ('full_name' in input || 'fullName' in input) {
    const fullName = asTrimmedString(input.full_name ?? input.fullName);
    if (!fullName) return { ok: false, error: 'Please enter your name.' };
    if (fullName.length > MAX_NAME_LENGTH)
      return {
        ok: false,
        error: `Name is too long (max ${MAX_NAME_LENGTH} characters).`,
      };
    update.full_name = fullName;
  }
  if ('company_name' in input || 'companyName' in input) {
    const companyName = asTrimmedString(
      input.company_name ?? input.companyName
    );
    if (!companyName)
      return { ok: false, error: 'Please enter your course or company name.' };
    if (companyName.length > MAX_COMPANY_LENGTH)
      return {
        ok: false,
        error: `Course/company is too long (max ${MAX_COMPANY_LENGTH} characters).`,
      };
    update.company_name = companyName;
  }
  if ('phone' in input) {
    const phone = asTrimmedString(input.phone);
    if (!phone) return { ok: false, error: 'Please enter a phone number.' };
    if (phone.length > MAX_PHONE_LENGTH || !isValidPhone(phone))
      return { ok: false, error: 'Please enter a valid phone number.' };
    update.phone = phone;
  }

  if (Object.keys(update).length === 0)
    return { ok: false, error: 'Nothing to update.' };
  return { ok: true, value: update };
}
