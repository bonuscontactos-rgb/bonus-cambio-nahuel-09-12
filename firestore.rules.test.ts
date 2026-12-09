/**
 * Security Rules Verification Suite (Dirty Dozen Payloads)
 * Covers all 12+ adversarial cases defined in security_spec.md for shared team workspace access.
 */

export const DIRTY_DOZEN_CASES = [
  { id: 1, name: 'Unauthenticated read/write', path: '/workspaces/bonus_ticket_shared/companies/c1', expected: 'PERMISSION_DENIED' },
  { id: 2, name: 'Unverified email write', path: '/workspaces/bonus_ticket_shared/companies/c2', expected: 'PERMISSION_DENIED' },
  { id: 3, name: 'Unauthorized outsider PII read', path: '/workspaces/bonus_ticket_shared/companies/c1', expected: 'PERMISSION_DENIED' },
  { id: 4, name: 'Unauthorized outsider list scrape', path: '/workspaces/bonus_ticket_shared/companies', expected: 'PERMISSION_DENIED' },
  { id: 5, name: 'Non-admin squatting on bonus_ticket_shared', path: '/workspaces/bonus_ticket_shared', expected: 'PERMISSION_DENIED' },
  { id: 6, name: 'Non-admin modifying allowedEmails privilege escalation', path: '/workspaces/bonus_ticket_shared', expected: 'PERMISSION_DENIED' },
  { id: 7, name: 'Identity spoofing on ownerId during create', path: '/workspaces/bonus_ticket_shared/companies/c3', expected: 'PERMISSION_DENIED' },
  { id: 8, name: 'Shadow field injection on create', path: '/workspaces/bonus_ticket_shared/tasks/t1', expected: 'PERMISSION_DENIED' },
  { id: 9, name: 'Shadow field injection on update', path: '/workspaces/bonus_ticket_shared/payments/p1', expected: 'PERMISSION_DENIED' },
  { id: 10, name: 'ID poisoning with oversized/invalid ID', path: '/workspaces/bonus_ticket_shared/companies/invalid$id', expected: 'PERMISSION_DENIED' },
  { id: 11, name: 'Resource exhaustion oversized nombre or >25 allowedEmails', path: '/workspaces/bonus_ticket_shared/companies/c4', expected: 'PERMISSION_DENIED' },
  { id: 12, name: 'Forged client timestamp or orphaned subcollection write', path: '/workspaces/missing_ws/metaReports/r1', expected: 'PERMISSION_DENIED' },
  { id: 13, name: 'Value poisoning invalid enum estado', path: '/workspaces/bonus_ticket_shared/companies/c1', expected: 'PERMISSION_DENIED' },
  { id: 14, name: 'Unsafe URL protocol on marketingReelsSorteos', path: '/workspaces/bonus_ticket_shared/marketingReelsSorteos/r1', expected: 'PERMISSION_DENIED' },
] as const;
