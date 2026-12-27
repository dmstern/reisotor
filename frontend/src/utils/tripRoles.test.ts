import { describe, it, expect } from 'vitest';
import {
  getTripRoleBadgeVariant,
  getTripRoleLabel,
  isTripAdmin,
  sanitizeRedirectPath,
  sortTripMembers,
} from './tripRoles';

describe('tripRoles utilities', () => {
  it('determines admin status from my_role with safe default', () => {
    expect(isTripAdmin({ my_role: 'admin' })).toBe(true);
    expect(isTripAdmin({ my_role: 'member' })).toBe(false);
    expect(isTripAdmin({ my_role: 'guest' })).toBe(false);
    expect(isTripAdmin({})).toBe(true);
    expect(isTripAdmin(null)).toBe(false);
    expect(isTripAdmin(undefined)).toBe(false);
  });

  it('returns labels and badge variants for all roles', () => {
    expect(getTripRoleLabel('admin')).toBe('Trip-Admin');
    expect(getTripRoleLabel('member')).toBe('Mitreisende:r');
    expect(getTripRoleLabel('guest')).toBe('Gast');

    expect(getTripRoleBadgeVariant('admin')).toBe('accent-secondary');
    expect(getTripRoleBadgeVariant('member')).toBe('primary');
    expect(getTripRoleBadgeVariant('guest')).toBe('default');
  });

  it('sorts members by role (admin -> member -> guest) then username', () => {
    const sorted = sortTripMembers([
      { role: 'guest' as const, username: 'Anna' },
      { role: 'member' as const, username: 'Zoe' },
      { role: 'admin' as const, username: 'Ben' },
      { role: 'member' as const, username: 'Chris' },
      { role: 'admin' as const, username: 'Alex' },
    ]);

    expect(sorted.map((member) => `${member.role}:${member.username}`)).toEqual([
      'admin:Alex',
      'admin:Ben',
      'member:Chris',
      'member:Zoe',
      'guest:Anna',
    ]);
  });

  it('sanitizes redirect paths against open redirects', () => {
    expect(sanitizeRedirectPath('/invite/abc123')).toBe('/invite/abc123');
    expect(sanitizeRedirectPath('/trip/5?tab=packing')).toBe('/trip/5?tab=packing');
    expect(sanitizeRedirectPath('https://evil.example/phish')).toBeNull();
    expect(sanitizeRedirectPath('//evil.example/phish')).toBeNull();
    expect(sanitizeRedirectPath('/login')).toBeNull();
    expect(sanitizeRedirectPath('/login?redirect=/invite/abc')).toBeNull();
    expect(sanitizeRedirectPath('')).toBeNull();
    expect(sanitizeRedirectPath(undefined)).toBeNull();
  });
});
