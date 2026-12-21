# Template · Personal Data

<!--
GENERATOR NOTES — delete this block in the emitted file.

Owns: personal data as a category — its inventory, the purpose and the legal
basis of each use, retention and deletion, the rights of the person (access,
erasure, portability), consent, pseudonymisation, and data outside production.

Does not own: access control and encryption mechanisms (`security.md`), what a
log line contains (`security.md` §Logging), schema changes
(`database-migrations.md`). It references them. This file states engineering
rules; it is not legal advice, and the owner confirms the legal basis.

Detection: the project stores or processes data about people: user or customer
entities, fields such as email, phone, address, birth date, IP address or
location, an authentication system, an analytics or tracking library.

Standard, verified December 2026 (GDPR, Regulation (EU) 2016/679, read on
gdpr-info.eu): Art. 5 principles — lawfulness, fairness and transparency;
purpose limitation; data minimisation; accuracy; storage limitation; integrity
and confidentiality; accountability. Art. 17 right to erasure; Art. 20 right to
data portability; Art. 25 data protection by design and by default; Art. 32
names pseudonymisation and encryption; Art. 33 breach notification within 72
hours where feasible. A project outside the EU keeps the rules and names its own
law in §Scope.
-->

## Scope

{{The law that applies: GDPR | UK GDPR | CCPA/CPRA | LGPD | …}}, decided by
{{owner}} (decision: …). The rules below apply to every field the inventory
marks as personal.

## Definition of Done

A change that touches personal data is done when **ALL** of:

1. A new personal field is in the inventory (§Inventory) with its purpose and
   retention, in the same PR.
2. It collects only what the purpose needs (data minimisation).
3. Deletion and export (§Rights of the Person) still cover the new field.
4. No personal value reaches a log, an analytics event, a prompt or a test
   fixture copied from production.

## Inventory

- **`{{inventory file}}` lists every personal field**: where it is stored, why it
  is collected, its legal basis, who can read it, and how long it is kept.
- **Special categories** (health, biometric, political or religious opinion,
  sexual orientation, ethnic origin) are not collected without a decision
  recorded by the owner.

## Retention and Deletion

- **Each field has a retention period**, and a scheduled job
  (`{{job}}`) deletes or anonymises what has expired. "Kept forever" is a
  decision, not a default.
- **Deletion reaches every copy**: replicas, search indexes, caches, files,
  third-party processors and, within their rotation period, backups.

## Rights of the Person

- **Erasure (Art. 17) is one operation** (`{{service / command}}`) that removes or
  anonymises the person across every store in the inventory, and is tested.
- **Export (Art. 20) returns the person's data** in a structured,
  machine-readable format (JSON), produced by `{{service / command}}`.
- **A consent the person withdrew stops the processing it allowed**, at once,
  and the withdrawal is recorded with its date.

## By Design and by Default

- **The default is the most private setting** (Art. 25): optional sharing,
  tracking and marketing are off until the person turns them on.
- **Personal data is pseudonymised where the identity is not needed**:
  analytics and logs carry an internal id, never an email or a name.
- **Non-production environments never hold production personal data**; they
  use generated data or an anonymised copy (`{{tool}}`).

## Breaches

- **A suspected leak of personal data is reported to {{owner / DPO}} at once**:
  the authority must hear within 72 hours where feasible (Art. 33), and the
  clock starts when the team becomes aware.

## Banned Patterns

- An email, a phone number or a name in a log, a URL or an analytics event.
- A production database dump on a laptop or in a test fixture.
- A new third-party SDK that receives personal data without an entry in the
  inventory.
- Soft delete as the only answer to an erasure request.

## When Blocked

- **The legal basis or the retention period is unknown** → ask the owner; the
  field is not collected until it is decided.
- **A third party's data handling is unclear** → record it in
  `external-system-contracts.md` and ask the owner before sending data to it.
