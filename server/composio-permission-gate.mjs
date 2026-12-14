const AGENT_ACTIONS = Object.freeze({
  ivy: new Set(["public_read", "workspace_read", "repository_read", "draft"]),
  atlas: new Set(["public_read"]),
  nova: new Set(["public_read"]),
  echo: new Set(["draft", "external_send"]),
  mira: new Set(["draft"]),
  forge: new Set(["repository_read", "feature_branch_write"]),
  pixel: new Set(["repository_read", "feature_branch_write"]),
  stack: new Set(["repository_read", "feature_branch_write"]),
  vector: new Set(["repository_read", "feature_branch_write"]),
  sentinel: new Set(["public_read", "workspace_read", "repository_read"]),
  lumi: new Set(["draft", "publish"]),
  motion: new Set(["draft", "publish"]),
  relay: new Set(["workspace_read", "draft"]),
  vault: new Set(["workspace_read", "draft"])
});

const HARD_DENY = new Set([
  "destructive",
  "production",
  "permission_change",
  "finance_write",
  "customer_write"
]);

const APPROVAL_GATED = new Set(["external_send", "publish", "paid"]);
const VALID_ACTIONS = new Set([
  "public_read",
  "workspace_read",
  "repository_read",
  "draft",
  "feature_branch_write",
  "external_send",
  "publish",
  "paid",
  ...HARD_DENY
]);

function deny(code, reason, requiresApproval = false) {
  return Object.freeze({ allowed: false, code, reason, requiresApproval });
}

function allow() {
  return Object.freeze({ allowed: true, code: "allowed", reason: "The request satisfies the server-side role, mission, resource, and approval policy.", requiresApproval: false });
}

function nonEmpty(value) {
  return typeof value === "string" && value.trim().length > 0;
}

function exactListHas(list, value) {
  return Array.isArray(list) && list.includes(value);
}

function validApproval(approval, { agentId, missionId, runId, toolkit, toolSlug, actionClass, resourceRef, founderId, now }) {
  if (!approval || approval.status !== "approved") return false;
  if (!nonEmpty(founderId) || approval.approvedBy !== founderId || approval.approvedBy === agentId || approval.approvedBy === "ivy") return false;
  if (approval.missionId !== missionId || approval.runId !== runId) return false;
  if (approval.toolkit !== toolkit || approval.toolSlug !== toolSlug || approval.actionClass !== actionClass) return false;
  if ((approval.resourceRef ?? null) !== (resourceRef ?? null)) return false;
  const approvedAt = Date.parse(approval.approvedAt);
  const expiresAt = Date.parse(approval.expiresAt);
  return Number.isFinite(approvedAt) && Number.isFinite(expiresAt) && approvedAt <= now.getTime() && expiresAt > now.getTime();
}

/**
 * Preflight policy for a future PTMS-owned Composio adapter.
 *
 * All inputs must be assembled by trusted server code: the tool catalogue and
 * allowlists must not come from a model or browser request. This function does
 * not execute tools, create approvals, or prove that Composio is connected.
 */
export function authorizeComposioToolRequest({
  agentId,
  toolkit,
  toolSlug,
  actionClass,
  resource = null,
  mission = null,
  context = {},
  approval = null,
  now = new Date()
} = {}) {
  if (!AGENT_ACTIONS[agentId]) return deny("unknown_agent", "The agent is not registered in the PTMS workforce policy.");
  if (!nonEmpty(toolkit) || !nonEmpty(toolSlug) || !VALID_ACTIONS.has(actionClass)) {
    return deny("invalid_tool_descriptor", "A trusted toolkit, tool slug, and recognized action class are required.");
  }
  if (context.enabled !== true || context.catalogueVerified !== true) {
    return deny("runtime_not_ready", "The PTMS Composio runtime and its server-owned tool catalogue are not verified and enabled.");
  }
  if (!exactListHas(context.allowedTools, toolkit + ":" + toolSlug)) {
    return deny("tool_not_allowlisted", "The exact toolkit and tool slug are not in the server-side allowlist.");
  }
  if (!mission || !nonEmpty(mission.missionId) || !nonEmpty(mission.runId)) {
    return deny("mission_context_required", "A persistent mission ID and run ID are required for every tool request.");
  }
  if (!Array.isArray(mission.assignedAgentIds) || !mission.assignedAgentIds.includes(agentId)) {
    return deny("agent_not_assigned", "The agent is not assigned to this mission.");
  }
  if (!Number.isSafeInteger(context.remainingToolCalls) || context.remainingToolCalls < 1) {
    return deny("tool_budget_exhausted", "The mission run has no remaining authorized tool calls.");
  }
  if (HARD_DENY.has(actionClass)) {
    return deny("hard_denied_action", "This action class is not executable by workforce agents through the Composio gateway.");
  }
  if (!AGENT_ACTIONS[agentId].has(actionClass)) {
    return deny("role_policy_denied", "The agent role does not permit this action class.");
  }

  const resourceRef = nonEmpty(resource?.reference) ? resource.reference : null;
  if (actionClass === "public_read" && (resource?.visibility !== "public" || resource?.containsCustomerData === true || resource?.containsFinanceData === true)) {
    return deny("public_read_scope_required", "Research reads must be limited to public resources without customer or finance data.");
  }
  if (actionClass === "workspace_read" && (!nonEmpty(context.ownerId) || resource?.ownerId !== context.ownerId)) {
    return deny("owner_scope_mismatch", "Workspace reads must match the authenticated founder's owner scope.");
  }
  if (actionClass === "repository_read" || actionClass === "feature_branch_write") {
    const repository = resource?.repository;
    if (!nonEmpty(repository) || !exactListHas(context.readRepositories, repository)) {
      return deny("repository_not_allowlisted", "The exact repository is not in the server-side repository read allowlist.");
    }
  }
  if (actionClass === "feature_branch_write") {
    const { branch, defaultBranch, pullRequestOnly } = resource || {};
    if (!exactListHas(context.writeRepositories, resource.repository)) {
      return deny("repository_write_not_allowlisted", "The repository is not in the server-side write allowlist.");
    }
    if (!nonEmpty(branch) || branch === defaultBranch || !/^(?:ptms|feature)\/[A-Za-z0-9][A-Za-z0-9_-]*(?:\/[A-Za-z0-9][A-Za-z0-9_-]*)*$/.test(branch)) {
      return deny("feature_branch_required", "Engineering writes are restricted to named ptms/ or feature/ branches, never the default branch.");
    }
    if (pullRequestOnly !== true) {
      return deny("pull_request_required", "Engineering writes must be submitted through a pull request.");
    }
  }
  if (APPROVAL_GATED.has(actionClass)) {
    if (!resourceRef) {
      return deny("approval_resource_required", "Approval-gated actions must identify the exact external resource or recipient.");
    }
    if (!validApproval(approval, {
      agentId,
      missionId: mission.missionId,
      runId: mission.runId,
      toolkit,
      toolSlug,
      actionClass,
      resourceRef,
      founderId: context.founderId,
      now
    })) {
      return deny("founder_approval_required", "A matching, unexpired approval from the authenticated founder is required; Ivy cannot approve its own access.", true);
    }
  }
  return allow();
}

export function composioPolicyAgentIds() {
  return Object.keys(AGENT_ACTIONS);
}
