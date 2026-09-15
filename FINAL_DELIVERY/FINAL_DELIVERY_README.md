# MUVLK Protocol V3 — Final Delivery Package

**Package date:** 2026-09-15
**Base commit:** `1964f28a7e38e1017a63eb967c55aff18fd3f905` (+ in-tree remediation)
**Release state:** `AUDIT_READY_EXTERNAL_AUDIT_PENDING`

This directory is the operational handover package for MUVLK Protocol V3. It is
usable up to the boundary of owner-controlled external inputs (independent audit,
live infrastructure, owner security contact), which are marked as blockers and
cannot be satisfied from the codebase.

> **Not a production-release authorization.** Every internal engineering gate is
> green, but this build must complete an independent external security audit and
> live-infrastructure verification before it may be represented as production-ready.
> No claim of external audit, certification, or FIPS 140-3 validation is made.

---

## Contents

| File | Purpose |
|------|---------|
| `FINAL_DELIVERY_README.md` | This index and reading order. |
| `PRODUCTION_ENVIRONMENT_CHECKLIST.md` | Pre-flight: DNS, TLS, secrets, env vars, firewall — verify **before** deploying. |
| `DEPLOYMENT_RUNBOOK.md` | Step-by-step deploy of frontend, signaling, and TURN; rollback; backup/DR. |
| `SECURITY_OPERATIONS_RUNBOOK.md` | Day-2 operations: secret rotation, cert renewal, log rotation, monitoring, incident response. |
| `EXTERNAL_AUDIT_HANDOFF.md` | Pointer to the authoritative 24-item audit scope at repo root. |
| `FINAL_ACCEPTANCE_REPORT.md` | What was verified locally, with evidence, and what remains blocked. |
| `RELEASE_MANIFEST.json` | Machine-readable manifest: versions, pinned hashes, gate states, blockers. |

---

## Reading order

1. **`FINAL_ACCEPTANCE_REPORT.md`** — understand exactly what is and is not verified.
2. **`PRODUCTION_ENVIRONMENT_CHECKLIST.md`** — gather owner inputs and provision infra.
3. **`DEPLOYMENT_RUNBOOK.md`** — deploy in order: TURN → signaling → frontend.
4. **`SECURITY_OPERATIONS_RUNBOOK.md`** — stand up day-2 operations before public traffic.
5. **`EXTERNAL_AUDIT_HANDOFF.md`** → `../MUVLK_EXTERNAL_AUDIT_HANDOFF.md` — engage the auditor.

Companion in-repo references:
[`../infra/signaling/DEPLOYMENT.md`](../infra/signaling/DEPLOYMENT.md),
[`../infra/coturn/DEPLOYMENT.md`](../infra/coturn/DEPLOYMENT.md),
[`../infra/coturn/FIREWALL.md`](../infra/coturn/FIREWALL.md),
[`../MUVLK_FINAL_RELEASE_GATE.md`](../MUVLK_FINAL_RELEASE_GATE.md),
[`../MUVLK_INCIDENT_RESPONSE_RUNBOOK.md`](../MUVLK_INCIDENT_RESPONSE_RUNBOOK.md).

---

## Remaining blockers (cannot be closed from the codebase)

| ID | Blocker | Category |
|----|---------|----------|
| G10 | Independent external security audit | `INDEPENDENT_AUDIT_REQUIRED` |
| G11 | Live WSS signaling + coturn TURN deployed & verified | `INFRA_ACCESS_REQUIRED` |
| G12 | Cross-ISP / real-NAT relay + Safari native WebRTC | `INFRA_ACCESS_REQUIRED` + `DEVICE_ACCESS_REQUIRED` |
| G13 | `security.txt` owner security contact | `OWNER_INPUT_REQUIRED` |
