import { describe, it, expect } from 'vitest';
import {
  approvalGate,
  isValidPhone,
  parseProfile,
  sanitizeProfileSelfUpdate,
  validatePassword,
  validateSignupInput,
} from '@/lib/profile';

const VALID_SIGNUP = {
  fullName: '  Jane Smith ',
  companyName: ' Pine Valley Golf Club ',
  phone: '(555) 555-5555',
  email: ' Jane@Example.COM ',
  password: 'correct horse battery',
};

describe('validateSignupInput (Step 4)', () => {
  it('accepts and normalizes a complete signup', () => {
    const result = validateSignupInput(VALID_SIGNUP);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value).toEqual({
        fullName: 'Jane Smith',
        companyName: 'Pine Valley Golf Club',
        phone: '(555) 555-5555',
        email: 'jane@example.com',
        password: 'correct horse battery',
      });
    }
  });

  it('requires name, course/company, and phone', () => {
    const result = validateSignupInput({
      ...VALID_SIGNUP,
      fullName: ' ',
      companyName: '',
      phone: undefined,
    });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.errors.fullName).toBeTruthy();
      expect(result.errors.companyName).toBeTruthy();
      expect(result.errors.phone).toBeTruthy();
    }
  });

  it('rejects bad email, short password, and bad phone', () => {
    const result = validateSignupInput({
      ...VALID_SIGNUP,
      email: 'not-an-email',
      password: 'short',
      phone: 'call me maybe',
    });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.errors.email).toContain('valid email');
      expect(result.errors.password).toContain('at least 8');
      expect(result.errors.phone).toContain('valid phone');
    }
  });

  it('rejects overlong fields', () => {
    const result = validateSignupInput({
      ...VALID_SIGNUP,
      fullName: 'x'.repeat(121),
      companyName: 'y'.repeat(161),
    });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.errors.fullName).toContain('too long');
      expect(result.errors.companyName).toContain('too long');
    }
  });
});

describe('isValidPhone', () => {
  it('accepts common formats', () => {
    expect(isValidPhone('555-555-5555')).toBe(true);
    expect(isValidPhone('+1 (555) 555-5555')).toBe(true);
    expect(isValidPhone('5555555')).toBe(true);
  });

  it('rejects letters and implausible lengths', () => {
    expect(isValidPhone('555-CALL-NOW')).toBe(false);
    expect(isValidPhone('123')).toBe(false);
    expect(isValidPhone('1'.repeat(16))).toBe(false);
    expect(isValidPhone('')).toBe(false);
  });
});

describe('approvalGate (Step 4)', () => {
  it('approved accounts can scan, order, and browse', () => {
    const gate = approvalGate('approved', false);
    expect(gate).toMatchObject({
      state: 'approved',
      canScan: true,
      canOrder: true,
      canBrowseCatalog: true,
      message: null,
    });
  });

  it('pending accounts can browse but not scan or order', () => {
    const gate = approvalGate('pending', false);
    expect(gate.state).toBe('pending');
    expect(gate.canScan).toBe(false);
    expect(gate.canOrder).toBe(false);
    expect(gate.canBrowseCatalog).toBe(true);
    expect(gate.message).toContain('awaiting approval');
    expect(gate.message).toContain('browse the catalog');
  });

  it('disabled accounts can browse but not scan or order', () => {
    const gate = approvalGate('disabled', false);
    expect(gate.state).toBe('disabled');
    expect(gate.canScan).toBe(false);
    expect(gate.canOrder).toBe(false);
    expect(gate.message).toContain('disabled');
  });

  it('a missing profile is pending (fail closed)', () => {
    expect(approvalGate(null, false).state).toBe('pending');
    expect(approvalGate(undefined, false).canOrder).toBe(false);
  });

  it('admins are approved-equivalent regardless of profile status', () => {
    for (const status of ['pending', 'disabled', null] as const) {
      const gate = approvalGate(status, true);
      expect(gate.state).toBe('approved');
      expect(gate.canScan).toBe(true);
      expect(gate.canOrder).toBe(true);
    }
  });
});

describe('parseProfile', () => {
  it('normalizes a profiles row', () => {
    expect(
      parseProfile({
        user_id: 'user-1',
        email: 'jane@example.com',
        full_name: ' Jane Smith ',
        phone: '555-555-5555',
        company_name: 'Pine Valley',
        organization_id: 'org-1',
        approval_status: 'approved',
        created_at: '2026-12-13T00:00:00Z',
        updated_at: '2026-12-13T00:00:00Z',
      })
    ).toMatchObject({
      userId: 'user-1',
      fullName: 'Jane Smith',
      organizationId: 'org-1',
      approvalStatus: 'approved',
    });
  });

  it('treats unknown status as pending and rejects non-rows', () => {
    expect(
      parseProfile({ user_id: 'user-1', approval_status: 'superuser' })
        ?.approvalStatus
    ).toBe('pending');
    expect(parseProfile(null)).toBeNull();
    expect(parseProfile({})).toBeNull();
    expect(parseProfile('user-1')).toBeNull();
  });
});

describe('sanitizeProfileSelfUpdate (profile guard)', () => {
  it('keeps only name/phone/company', () => {
    const result = sanitizeProfileSelfUpdate({
      fullName: ' Jane Smith ',
      company_name: 'Pine Valley',
      phone: '555-555-5555',
    });
    expect(result).toEqual({
      ok: true,
      value: {
        full_name: 'Jane Smith',
        company_name: 'Pine Valley',
        phone: '555-555-5555',
      },
    });
  });

  it('strips protected fields a tampered client might send', () => {
    const result = sanitizeProfileSelfUpdate({
      full_name: 'Jane Smith',
      approval_status: 'approved',
      organization_id: 'org-1',
      user_id: 'someone-else',
      email: 'attacker@example.com',
    });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value).toEqual({ full_name: 'Jane Smith' });
      expect(result.value).not.toHaveProperty('approval_status');
      expect(result.value).not.toHaveProperty('organization_id');
    }
  });

  it('rejects an update with only protected fields', () => {
    const result = sanitizeProfileSelfUpdate({
      approval_status: 'approved',
    });
    expect(result.ok).toBe(false);
  });

  it('validates values like signup does', () => {
    expect(sanitizeProfileSelfUpdate({ full_name: ' ' }).ok).toBe(false);
    expect(sanitizeProfileSelfUpdate({ phone: 'nope' }).ok).toBe(false);
    expect(
      sanitizeProfileSelfUpdate({ company_name: 'x'.repeat(161) }).ok
    ).toBe(false);
  });
});

describe('validatePassword', () => {
  it('enforces the minimum length for reset', () => {
    expect(validatePassword('')).toBeTruthy();
    expect(validatePassword('short')).toContain('at least 8');
    expect(validatePassword('long-enough')).toBeNull();
    expect(validatePassword(undefined)).toBeTruthy();
  });
});
