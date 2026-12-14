# PTMS Composio Permission Gate — preflight contract

**Status:** implemented as a pure policy preflight; not a live Composio adapter or runtime grant.

## Purpose

`server/composio-permission-gate.mjs` provides a fail-closed authorization decision for a future PTMS-owned Composio executor. It centralizes role, mission, tool-catalogue, resource, repository, budget, and founder-approval checks without replacing the existing native GitHub, research, Gmail, Twilio, or workspace integrations.

## Required trusted inputs

The caller must construct these inputs server-side. Never accept tool metadata, allowlists, owner IDs, budget counters, or approval records directly from a model/browser request.

- `agentId`: one of the fourteen registry identities.
- `toolkit`, `toolSlug`, `actionClass`: metadata from a versioned server-owned tool catalogue.
- `mission`: persistent mission/run IDs and assigned agent identities.
- `context.allowedTools`: exact `toolkit:toolSlug` entries approved for this PTMS runtime.
- `context.readRepositories` / `context.writeRepositories`: exact repository allowlists.
- `context.remainingToolCalls`: remaining run budget from trusted server state.
- `context.ownerId` / `context.founderId`: authenticated identity context.
- `approval`: a previously persisted, independently authenticated founder approval, not an agent-generated object.

## Role policy

| Identity | Preflight action classes |
|---|---|
| Ivy | Public/workspace/repository reads and drafts; coordination only |
| Atlas, Nova | Public reads only |
| Echo | Drafts; external sends only with exact founder approval |
| Mira | Drafts only |
| Forge, Pixel, Stack, Vector | Repository reads and allowlisted feature-branch writes submitted as PRs |
| Sentinel | Public/workspace/repository reads only; never writes |
| Lumi, Motion | Drafts only; publishing is hard-denied |
| Relay, Vault | Workspace reads and drafts |

## Mandatory denials and approval gates

- Unknown identities, unverified/disabled runtime, unlisted tool slugs, missing mission/run IDs, unassigned agents, or exhausted budgets are denied.
- Public research cannot access private, customer, or finance data.
- Workspace reads must match the authenticated owner.
- Engineering writes require the exact repository in both read and write allowlists, a non-default `ptms/` or `feature/` branch, and PR-only handling.
- External sends require a founder approval matching the exact mission, run, toolkit, tool slug, action class, and resource, with valid issue/expiry timestamps. Ivy cannot approve its own access. Paid actions remain unavailable to workforce agents.
- Publishing, destructive actions, production actions, permission changes, finance writes, and customer writes are hard-denied by this workforce gate.

## Explicit non-claims

This module does not install a Composio SDK or server API client; create or reuse a Composio connection; expose any new tools to an agent; execute a provider action; write an execution ledger event; prove a provider result; or mark a mission verified-complete.

`ivyCapabilityStatus()` must continue to report Composio as `not_implemented` until a PTMS-owned adapter, credentials, connection context, execution ledger integration, and runtime smoke tests exist. ChatGPT-side Composio connections are not PTMS server credentials.

## Validation

Run `node --test server/composio-permission-gate.test.mjs`. The CI workflow runs this suite. Runtime adapter tests and Sentinel review remain required before any tool is exposed.
