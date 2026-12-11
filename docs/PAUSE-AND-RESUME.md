# PTMS Pause and Resume Runbook

**Status:** Paused on 2026-11-28  
**Purpose:** Temporarily preserve the Pruden Technologies Management System (PTMS) while development and funding are deferred in favour of Venus Digital Solutions.

## Render services

The PTMS deployment uses two Render services in the connected account:

| Service | Type | Render service ID | Role |
|---|---|---|---|
| `pruden-command-secure` | Web service | `srv-db9t1v3bc2fs73d4hpqg` | Node.js application/API |
| `pruden-technologies` | Static site | `srv-db9pb0tg1s2s739i8rj0` | PTMS web frontend |

Both services are intended to be suspended during the pause. Suspension is reversible; it is not deletion. The frontend will be unavailable while suspended, and the API will not process requests.

## Anthropic API usage

Suspending the PTMS backend stops Anthropic API requests made by that running PTMS service. This does **not** revoke, rotate, or disable the Anthropic API key itself. If the same key is configured in another running service or local environment, that other application can still use it. Keep the key private and do not commit it to this repository.

No Anthropic key was revoked or deleted as part of this pause.

## Data and infrastructure preservation

- Do not delete the Render services, GitHub repository, Supabase project, database, storage buckets, or credentials as part of this pause.
- Keep Supabase and any required data services intact. Confirm backups and retention before changing database plans or removing resources.
- Avoid routine deployments or feature work while the project is paused.
- The repository remains the source of truth for code and documentation.

## Resume checklist

When PTMS is ready to resume:

1. In Render, resume `pruden-command-secure` and `pruden-technologies` using their service IDs above.
2. Confirm the API health endpoint, frontend, authentication, and Supabase connectivity.
3. Confirm the Anthropic key is still valid and is configured only in the intended server-side environment.
4. Run the project build and smoke tests before inviting users back.
5. Review billing, logs, database backups, and the outstanding GitHub Actions inventory-sync token issue before resuming routine operations.

## Known outstanding issue at pause

The scheduled GitHub/Render inventory-sync workflow was failing because the repository's `GH_SYNC_TOKEN` secret returned GitHub API HTTP 401 (`Bad credentials`). Replace that secret with a valid token with the required repository read access when the workflow is needed again. Do not broaden the repository inventory scope merely to bypass the authentication failure.

## Related work

The repository setup documentation and migration-reference correction are proposed in PR #116. Review that PR separately; this pause does not merge it.
