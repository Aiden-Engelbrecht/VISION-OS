# VISION‑OS Verification Hub MVP

## Document purpose

This document defines the product, workflow, role boundaries, MVP scope,
delivery phases and acceptance criteria for the VISION‑OS Verification Hub.

It is the shared implementation contract for:

- **Person A:** Aiden Engelbrecht
- **Person B:** Taytum Von Buchenroder

No database, API or UI work should begin until this document is reviewed and
agreed by both contributors.

---

# 1. Product vision

VISION‑OS is a hosted SME compliance and operations platform.

The Compliance module helps a business assess its requirements, track
evidence and manage corrective actions. However, a business should not simply
tick boxes and declare itself externally compliant.

The Verification Hub adds a controlled external-assurance process.

> VISION‑OS helps a business become ready for verification.  
> A simulated external reviewer gives the verification outcome.

VISION‑OS does **not** replace a regulator, government department or
independent auditor. It must never claim a real integration, real government
approval or legal compliance outcome in the MVP.

Every successful outcome must use the label:

> **Verified — simulated**

---

# 2. The central product distinction

The platform must clearly distinguish between the business preparing itself and
an external party reviewing it.

| Status | Meaning |
|---|---|
| **Self-assessed ready** | The business has completed its required controls, evidence and internal corrective actions. |
| **Verified — simulated** | A simulated external reviewer reviewed the submitted evidence and recorded a positive outcome. |

A business can become self-assessed ready through VISION‑OS. It cannot grant
itself an externally verified outcome.

---

# 3. Terminology

| Term | Meaning |
|---|---|
| **Framework / obligation** | The compliance area the business must meet. |
| **Verification scheme** | The method used to assess or validate an obligation. |
| **Authority / reviewer** | The external body or independent reviewer associated with the scheme. |
| **Submission** | The verification package sent for review. |
| **Submission version** | A frozen snapshot created for every submission and resubmission. |
| **Evidence snapshot** | The requirement and evidence references included in a specific submission version. |
| **Finding** | A reviewer issue that must be resolved. |
| **Corrective action** | Existing VISION‑OS action created to resolve a finding. |
| **Outcome** | The final reviewer decision. |

## Examples

| Concept | Example |
|---|---|
| Framework / obligation | Employer tax, POPIA, King IV, COIDA |
| Authority / reviewer | SARS simulation, Compensation Fund simulation, independent reviewer |
| Outcome | Verified, returned for action, not verified, acknowledged |

Not every framework has an approving authority. VISION‑OS must not treat every
framework as if it receives a regulatory approval.

---

# 4. MVP scenario

The first Verification Hub implementation will support one polished end-to-end
scenario.

## Scheme

```text
Name: SARS Employer Tax Review — Simulation
Framework: Employer Tax Compliance
Authority label: SARS Review Simulation
Verification mode: External review simulation

## Owner journey

1. Owner opens Verification Hub.
2. Owner sees SARS Employer Tax Review — Simulation.
3. VISION‑OS calculates whether the framework is ready to submit.
4. Owner reviews generated submission package.
5. Owner confirms an owner declaration.
6. Owner submits the request.
7. Owner sees submission status and timeline.
8. Reviewer returns a finding.
9. VISION‑OS creates a linked corrective action.
10. Owner resolves or delegates internal work.
11. Owner reviews updated evidence.
12. Owner resubmits.
13. Reviewer verifies the submission.
14. Owner sees a simulated verification reference and validity period.