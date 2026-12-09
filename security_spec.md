# Security Specification — Bonus Ticket Shared Team Firestore Rules

## 1. Data Invariants
1. All operational data for Bonus Ticket lives in a single shared team workspace `/workspaces/bonus_ticket_shared` (and all 20 subcollections: `companies`, `tasks`, `planTasks`, `payments`, `metaReports`, `marketingLogs`, `marketingEspeciales`, `marketingReelsSorteos`, `fidelizaciones`, `companyActivities`, `cobranzaEvents`, `cobranzaResets`, `calendarLinks`, `recurringAlerts`, `commercialRecords`, `commercialInteractions`, `commercialConfig`, `reintegrosRequests`, `reintegrosConsolidated`, `reintegrosConfig`).
2. Access to `/workspaces/{workspaceId}` and every subcollection is gated by verified authentication (`request.auth != null && request.auth.token.email_verified == true`) AND membership in the parent workspace (`isWorkspaceMember(workspaceId)`: bootstrapped admin `claudio91soto@gmail.com` / `bonusticket2025@gmail.com`, workspace owner, or verified email in the strictly bounded `allowedEmails` list `<= 25`).
3. Only bootstrapped admins may create `workspaces/bonus_ticket_shared` (preventing workspace squatting), and only admins or the workspace owner may modify `allowedEmails` (tiered update permissions).
4. Subcollection documents MUST match parent `{workspaceId}` in `workspaceId` on every read, list, create, update, and delete; `allow list` strictly evaluates `resource.data.workspaceId == workspaceId && isWorkspaceMember(workspaceId)`.
5. `ownerId` MUST equal `request.auth.uid` on `create` (anti-spoofing), and `ownerId`, `workspaceId`, and `createdAt` are strictly immutable on `update` (allowing authorized teammates to collaboratively update records created by other teammates without violating identity integrity).
6. All string fields enforce explicit `.size()` bounds matching `firebase-blueprint.json`; all IDs enforce `^[a-zA-Z0-9_\-]+$` (`<= 128`); `createdAt == request.time` on create and `updatedAt == request.time` on update.
7. No shadow/unknown fields may be written on create (`hasOnly`) or update (`affectedKeys().hasOnly(...)`).
8. Terminal lock on `tasks` and `planTasks`: once `estado == 'Listo'` / `'Completado'`, non-admin updates are restricted to explicit reopen or admin override.

## 2. Dirty Dozen Adversarial Payloads (Must Return PERMISSION_DENIED)
1. **Unauthenticated read/write** on `/workspaces/bonus_ticket_shared/companies/c1`.
2. **Unverified email write** (`email_verified: false`) attempting to create a company.
3. **Unauthorized outsider read** (`email: "outsider@gmail.com"` not in `allowedEmails`) reading `/workspaces/bonus_ticket_shared/companies/c1`.
4. **Unauthorized outsider list scrape** (`email: "outsider@gmail.com"`) listing `/workspaces/bonus_ticket_shared/companies`.
5. **Workspace squatting** non-admin creating `/workspaces/bonus_ticket_shared`.
6. **Privilege escalation** non-admin team member modifying `allowedEmails` on `/workspaces/bonus_ticket_shared`.
7. **Identity spoofing** creating a company with `ownerId: "victim_uid"` while authenticated as `"attacker_uid"`.
8. **Shadow field injection** on create (`isAdmin: true` or `ghostField: 123`) on `marketingEspeciales`.
9. **Shadow field injection** on update (`affectedKeys` includes `ownerId` or `extraFlag`) on `marketingReelsSorteos`.
10. **ID poisoning** creating `/workspaces/bonus_ticket_shared/companies/../../evil` or 200-char ID.
11. **Resource exhaustion / oversized string** setting `nombre` to 5000 characters or `allowedEmails` array to 30 elements.
12. **Forged client timestamp / orphaned write** creating a document with forged `createdAt` or inside `/workspaces/nonexistent_ws/companies/c1`.
