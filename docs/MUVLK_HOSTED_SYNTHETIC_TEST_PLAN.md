# Bounded Supabase workflow rehearsal - approval manifest

Plan ID: `muvlk-staging-workflows-v1-20261101`.
**Prepared and rehearsed against new local synthetic files only. NOT approved
for execution against Supabase and NOT executed there.**

This plan uses the existing `muvlk_state` schema in disposable project
`ifbmwewzkqfcgyjhrwpr`. It does not reinitialize or replace the schema. Source
base is `69f08d3123d59dd7d372b4ec9f41e34fb4f2a7aa`.

## Preconditions and bounds

1. Correct the operator/test host UTC clock under separate authorization. Then
   require independently verified HTTPS/NTP time and the database epoch to agree
   with that host within two seconds, accounting for measured round-trip bounds.
   Do not patch Date.now, change database timezones or rewrite stored timestamps.
2. Explicitly approve this workflow plan, including the four successful-run
   cleanup updates below. Initialization approval does not approve these writes.
3. Authenticate the preserved baseline and post-init backups. Require the nine
   exact baseline envelopes, all revision 1, the unchanged checkpoint source
   digest and no other fixture records. Any drift stops the run before writes.
4. Use the project-pinned, TLS-verified runtime login only. No owner/admin role,
   schema change, GRANT, table INSERT/DELETE/TRUNCATE or provider setting change.
5. Maximum two live runtime connections, one per worker; close the parent pool
   before two-worker races. Separate workers, not merely concurrent promises,
   are required for hosted OTP/approval/quota/outbox race certification.
6. One attempt, at most 350 seconds, at most 80 workflow transaction attempts,
   at most **43 workflow row UPDATEs + 4 cleanup UPDATEs = 47**. Read-only
   verification queries are separate. Use existing 15-second statement,
   5-second lock, 30-second idle-transaction and 20-second client query limits.
   Stop issuing new operations on a deadline/failure; do not kill provider
   sessions or assume a timeout rolled back a COMMIT.
7. All bot/payment settings are new process-local synthetic fixtures. An isolated
   empty settings file prevents fallback to the actual WhatsApp bot settings.
   No bot process, HTTP webhook, real provider payment, dispatch function,
   messaging client or external send is invoked. Network targets are the pinned
   database and explicitly read-only time references only.

## Identities and secrets

Customer A=`12025550101`, customer B=`12025550102`, reviewer=`12025550103`,
placeholder bot number=`12025550104` (reserved fictional North American numbers).
Names are `Synthetic staging A/B`; emails follow existing
`accountEmail(phone)` (`<phone>@whatsapp.muvlk.io`). These values are not contacted.
Payment method=`staging_test`, instructions=`No payment or external delivery.`;
public URL=`https://staging-fixture.invalid` is text only.

Use the existing developer monthly plan: USD 19, 30-day subscription, five active
API keys. References are exactly `STG20261101V1-A` and `STG20261101V1-B`.
Application-generated order IDs, UUIDs, API keys, OTPs and encrypted session
tokens remain random; capture outputs privately for subsequent calls, never
print them. Retain only sanitized counts/digests and a protected encrypted
run journal for reconciliation. API keys persist only as hashes/prefixes;
OTP verifiers are HMACs and session revocations are token hashes.

## Exact intended workflow writes

The existing adapter emits this SQL for each dirty document at transaction
commit, with parameters and validated names:

```sql
UPDATE muvlk_state.records
SET envelope = $1, revision = revision + 1, updated_at = now()
WHERE name = $2 AND revision = $3;
```

Each operation also uses BEGIN, transaction-local deadlines, checkpoint
`FOR SHARE`, sorted document `FOR UPDATE` locks and COMMIT/ROLLBACK. A lock or
read alone does not write the checkpoint. Only the four allowed record names
below may appear as UPDATE targets. Intercept/count actual successful UPDATEs
and refuse an unexpected statement, name or budget increase.

The operation order is the local dry run's 34 steps. References below such as
`orderA`, `key0`, `otp.code`, `token` and `expiry` denote securely captured return
values, not hardcoded credentials. Rejected operations may still write attempt
budgets or reseal unchanged data; those updates are explicitly included.

| Step / existing function call | Expected durable plaintext change | Row UPDATEs |
| --- | --- | --- |
| `issueKey` for unpaid A | Denied; no key | 0 |
| `createWhatsAppOTP(A)` | One verifier with 10-minute expiry; one issuance timestamp | otp +1 |
| Immediate repeat `createWhatsAppOTP(A)` | Throttled; unchanged | 0 |
| `verifyWhatsAppOTP(code, B, stg-20261101-wrong)` | Wrong owner denied; client/global attempt counters persist; verifier retained | otp +1 |
| Two workers call `verifyWhatsAppOTP(code, A, stg-20261101-valid)` | Exactly one success; verifier consumed once; both attempts counted | otp +2 |
| Replay consumed code with `stg-20261101-replay` | Denied; attempt budget persists | otp +1 |
| Eleven `verifyWhatsAppOTP('00000000', A, stg-20261101-budget)` calls | First ten invalid; eleventh rate-limited; all attempts persist | otp +11 |
| `createManualOrder(A, developer, month, staging_test)` | Order A PENDING, amount 19; seven-day order expiry | billing +1 |
| Repeat identical order creation | Same order ID, no extra order; still reseals document | billing +1 |
| B submits proof for order A | Ownership rejection | 0 |
| A submits reference A | A SUBMITTED; one synthetic reviewer outbox entry | billing +1 |
| Repeat same A/reference submission | No additional notification/order; still reseals | billing +1 |
| Non-admin B attempts review | Rejected before transaction | 0 |
| Two reviewer workers approve A | A PAID once; exactly one active 30-day A subscription, one approval audit, one activation outbox entry; duplicate does not extend expiry | billing +2 |
| `createManualOrder(B, developer, month, staging_test)` | Order B PENDING | billing +1 |
| B submits already-used reference A | Reference uniqueness rejection | 0 |
| B submits reference B | B SUBMITTED; one reviewer outbox entry | billing +1 |
| Reviewer rejects B with `Synthetic rejection` | B REJECTED, one rejection audit; no B subscription or activation notification | billing +1 |
| Four sequential A `issueKey` calls | Four active hashed keys | api_keys +4 |
| Two workers compete for A's fifth key slot | Exactly one new key; other quota rejection; total five active | api_keys +1 |
| First `verifyKey(key0.raw)` | Updates that key's lastUsedAt | api_keys +1 |
| Immediate repeat verification, within 60 seconds | Valid; cached timestamp causes no update | 0 |
| Explicit `updateStore('billing', ...)` on A subscription only | Set expiresAt to `new Date(Date.now()-1000).toISOString()`; retain original expiry privately | billing +1 |
| Read expiry, verify key, attempt another issue | Expired subscription returned, key access/issuance denied | 0 |
| Explicit `updateStore('billing', ...)` on A subscription only | Restore exact captured original expiry | billing +1 |
| `revokeKey(key0.id, B.email)` | Returns false; existing implementation still reseals unchanged document | api_keys +1 |
| `revokeKey(key0.id, A.email)` | Key becomes inactive | api_keys +1 |
| `verifyKey` on revoked key | Rejected | 0 |
| Issue replacement A key | Six records total: five active, one revoked | api_keys +1 |
| Sign/verify A session; `revokeSession(token)`; verify and repeat revoke | One token-hash/expiry entry; fresh-process verification rejects; repeat adds no entry | revoked_sessions +1 |
| Two workers call `claimWhatsAppNotifications()` | Exactly three unique notifications claimed once, lease +300 seconds, attempts=1; losing empty claim still reseals | billing +2 |
| ACK all three with `STG20261101V1-ACK-1/2/3` | Three deliveredAt/messageId tombstones; these ACKs are simulated, not evidence of actual delivery | billing +3 |
| Repeat identical first ACK | No additional event; still reseals | billing +1 |
| Conflicting first ACK with `STG20261101V1-ACK-CONFLICT` | Denied; zero pending notifications on final read | 0 |

Before cleanup: two orders (A PAID, B REJECTED), one active A subscription,
two audit entries, six API-key records (five active/one revoked), one revocation,
zero live OTP verifiers, one issuance entry, four client attempt buckets plus
the global bucket (global count 15), three simulated delivered notifications.

| Record | Workflow UPDATEs | Expected revision before cleanup | Cleanup UPDATEs | Final revision |
| --- | ---: | ---: | ---: | ---: |
| billing | 17 | 18 | 1 | 19 |
| api_keys | 9 | 10 | 1 | 11 |
| otp | 16 | 17 | 1 | 18 |
| revoked_sessions | 1 | 2 | 1 | 3 |
| rooms, room_limits, bot_events, bot_sessions, bot_orders | 0 | 1 each | 0 | 1 each |

Source inspection and a real local-file dry run confirmed these 43 update
events. Local dry-run evidence:
`artifacts/final-staging-validation-20261101/plan-dryrun-kHvGde/result.json`.
It used the actual application functions and counted encrypted store writes;
it did **not** connect to a database, certify PostgreSQL races or send messages.

## Successful-run cleanup boundary

Cleanup is a separately identified part of this proposed approval, not an
existing authorization. It must run only after every workflow assertion passes:

1. Stop/drain these test workers and preserve a new encrypted after-workflows
   snapshot/journal under protected local ACLs. Keep both existing backups intact.
2. Begin one transaction; lock the checkpoint and the four affected records in
   deterministic name order. Verify the exact expected end-state digest,
   revision counters and run-owned identifiers. Abort if any content is not
   explained by the 34-step run. Never erase an unexplained record.
3. Apply exactly four instances of the parameterized UPDATE above, using the
   **original encrypted envelope** for each of billing, api_keys, otp and
   revoked_sessions from the authenticated pre-init backup. Increment the
   current revision; do not rewind it to 1. updated_at takes database now().
4. Commit once; verify all nine original encrypted envelopes match the backup,
   five untouched rows remain identical including revision/timestamp, affected
   revisions match the table, and every checkpoint column is unchanged.
5. Export/verify a new protected final-state backup. Do not overwrite the
   original baseline or post-initialization backups.

The nine row identities and original encrypted contents are thus preserved;
the four used records necessarily acquire newer revisions/timestamps. This
explicit metadata difference is part of the requested approval. If preserving
their revision-1/timestamps byte-for-byte is required, do not run this plan on
these rows; approve a separate disposable target instead.

`verify-restored-db` against the original revision-1 baseline will intentionally
fail after these workflow revisions. Final verification must compare original
envelopes plus the expected new revisions, then use the new final-state backup
as the exact future restoration source. The checkpoint source_digest remains
the original initialization provenance, not a live digest of subsequent state.

## Failure, ambiguity and rollback

- An ordinary failed transaction rolls back that operation only. Earlier
  successful commits remain. Do not rerun the entire workflow or auto-clean them.
- On any unexpected mutation, revision, missing record, identity mismatch,
  deadline or lost COMMIT acknowledgement, stop new operations, close only owned
  clients normally, preserve the target, and obtain a fresh read-only snapshot.
  Reconcile against the protected operation journal before requesting the next
  mutation decision. Counts alone are insufficient.
- No automatic cleanup after a failed/uncertain run. It would remove evidence
  and could overwrite unrecognized data. A new explicit recovery decision is
  required after reviewing the concrete partial state.
- No DELETE/TRUNCATE/DROP, schema restore over existing objects, checkpoint
  timestamp rewriting, clock manipulation, provider restart or session termination is
  included. No payment provider or WhatsApp send is called.

The minimum first action is approval to synchronize the operator clock. After
clock alignment, separately approve this exact 47-update maximum and cleanup
boundary before any hosted workflow write. No hosted workflow was executed by
preparing or locally checking this plan.
