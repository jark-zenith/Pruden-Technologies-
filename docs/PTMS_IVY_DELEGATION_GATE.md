# PTMS v2.0 — Ivy Delegation Gate

## Scope

This increment exposes the existing workforce_run_agent handler to Ivy's model-visible tool list through a registry-derived schema and repeats the same validation on the server before dispatch. It does not replace the workforce runtime or change the dashboard.

## Delegation boundary

- Ivy may delegate to the 12 registered specialists other than Ivy and Sentinel.
- The allowed agent IDs are derived from ai-workforce/agents.json; they are not maintained in a second hard-coded roster.
- The server rejects unknown IDs, Ivy self-delegation, Sentinel-as-executor, empty or oversized tasks, and unexpected input fields.
- Existing limits remain in force: at most three specialist runs per Ivy request, four model calls and four tool calls per specialist run, and the shared 120-second request deadline.
- Existing role-based tool exposure remains credential- and policy-gated. This change does not grant a specialist a new connector or permission.

## Sentinel boundary

Sentinel is excluded from the general delegation executor tool. Its GitHub toolset remains read-only. A separate authenticated verification path must assign Sentinel as verifier, keep it out of the executor list, and validate evidence before a mission can become verified_complete. That verifier path is not implemented by this increment.

## Completion semantics

A specialist response remains a text response, not proof of a completed mission. The workforce response envelope continues to report:

- missionStatus: not_created
- verificationStatus: not_performed

No persistent mission/run record, tool execution ledger event, acceptance-criteria result, or independent verification is created by this increment. The open mission-ledger PR remains a separate persistence foundation and must be reviewed before wiring it into Ivy.

## Integrations and deployment

No PTMS-owned Composio adapter is added. ChatGPT/Composio connections remain separate from the Render server runtime. No Supabase query or migration, Render environment inspection/change, production deployment, production data write, external message, publication, or paid action is part of this change.
