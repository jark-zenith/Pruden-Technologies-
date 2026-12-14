import test from "node:test";
import assert from "node:assert/strict";
import { authorizeComposioToolRequest, composioPolicyAgentIds } from "./composio-permission-gate.mjs";

const mission = { missionId: "mission-1", runId: "run-1", assignedAgentIds: ["atlas", "sentinel", "forge", "echo", "lumi"] };
const baseContext = {
  enabled: true,
  catalogueVerified: true,
  allowedTools: ["web:search", "github:read_file", "github:create_branch", "mail:send", "design:publish"],
  readRepositories: ["jark-zenith/Pruden-Technologies-"],
  writeRepositories: ["jark-zenith/Pruden-Technologies-"],
  remainingToolCalls: 3,
  ownerId: "founder-1",
  founderId: "founder-1"
};

function request(overrides = {}) {
  return authorizeComposioToolRequest({
    agentId: "atlas",
    toolkit: "web",
    toolSlug: "search",
    actionClass: "public_read",
    resource: { reference: "https://example.org", visibility: "public" },
    mission,
    context: baseContext,
    ...overrides
  });
}

test("the policy covers Ivy plus all thirteen registered specialists", () => {
  assert.equal(composioPolicyAgentIds().length, 14);
  assert.deepEqual(new Set(composioPolicyAgentIds()), new Set([
    "ivy", "atlas", "nova", "echo", "mira", "forge", "pixel", "stack",
    "vector", "sentinel", "lumi", "motion", "relay", "vault"
  ]));
});

test("unknown identities, unverified runtime, and unlisted tool slugs fail closed", () => {
  assert.equal(request({ agentId: "unknown" }).code, "unknown_agent");
  assert.equal(request({ context: { ...baseContext, enabled: false } }).code, "runtime_not_ready");
  assert.equal(request({ context: { ...baseContext, catalogueVerified: false } }).code, "runtime_not_ready");
  assert.equal(request({ context: { ...baseContext, allowedTools: [] } }).code, "tool_not_allowlisted");
});

test("every call requires a persistent mission/run and an assigned agent", () => {
  assert.equal(request({ mission: null }).code, "mission_context_required");
  assert.equal(request({ mission: { missionId: "mission-1", assignedAgentIds: ["atlas"] } }).code, "mission_context_required");
  assert.equal(request({ agentId: "nova" }).code, "agent_not_assigned");
  assert.equal(request({ context: { ...baseContext, remainingToolCalls: 0 } }).code, "tool_budget_exhausted");
});

test("Atlas and Nova can read public sources only", () => {
  assert.equal(request().allowed, true);
  assert.equal(request({ resource: { reference: "https://example.org", visibility: "private" } }).code, "public_read_scope_required");
  assert.equal(request({ resource: { reference: "https://example.org", visibility: "public", containsCustomerData: true } }).code, "public_read_scope_required");
  assert.equal(request({ resource: { reference: "https://example.org", visibility: "public", containsFinanceData: true } }).code, "public_read_scope_required");
});

test("Sentinel remains an independent read-only reviewer", () => {
  const read = request({
    agentId: "sentinel",
    toolkit: "github",
    toolSlug: "read_file",
    actionClass: "repository_read",
    resource: { repository: "jark-zenith/Pruden-Technologies-" }
  });
  const write = request({
    agentId: "sentinel",
    toolkit: "github",
    toolSlug: "create_branch",
    actionClass: "feature_branch_write",
    resource: { repository: "jark-zenith/Pruden-Technologies-", branch: "ptms/review", defaultBranch: "main", pullRequestOnly: true }
  });
  assert.equal(read.allowed, true);
  assert.equal(write.code, "role_policy_denied");
});

test("engineering writes require exact repository allowlists, a feature branch, and a pull request", () => {
  const valid = request({
    agentId: "forge",
    toolkit: "github",
    toolSlug: "create_branch",
    actionClass: "feature_branch_write",
    resource: { repository: "jark-zenith/Pruden-Technologies-", branch: "ptms/gateway", defaultBranch: "main", pullRequestOnly: true }
  });
  assert.equal(valid.allowed, true);
  assert.equal(request({
    agentId: "forge",
    toolkit: "github",
    toolSlug: "create_branch",
    actionClass: "feature_branch_write",
    resource: { repository: "other/repo", branch: "ptms/gateway", defaultBranch: "main", pullRequestOnly: true }
  }).code, "repository_not_allowlisted");
  assert.equal(request({
    agentId: "forge",
    toolkit: "github",
    toolSlug: "create_branch",
    actionClass: "feature_branch_write",
    resource: { repository: "jark-zenith/Pruden-Technologies-", branch: "main", defaultBranch: "main", pullRequestOnly: true }
  }).code, "feature_branch_required");
  assert.equal(request({
    agentId: "forge",
    toolkit: "github",
    toolSlug: "create_branch",
    actionClass: "feature_branch_write",
    resource: { repository: "jark-zenith/Pruden-Technologies-", branch: "feature/no-pr", defaultBranch: "main", pullRequestOnly: false }
  }).code, "pull_request_required");
  assert.equal(request({
    agentId: "forge",
    toolkit: "github",
    toolSlug: "create_branch",
    actionClass: "feature_branch_write",
    resource: { repository: "jark-zenith/Pruden-Technologies-", branch: "ptms/../../main", defaultBranch: "main", pullRequestOnly: true }
  }).code, "feature_branch_required");
});

test("draft-capable agents may draft but external sends and publishing require founder approval", () => {
  const draft = request({
    agentId: "echo",
    toolkit: "mail",
    toolSlug: "send",
    actionClass: "draft",
    resource: null
  });
  assert.equal(draft.allowed, true);
  const send = request({
    agentId: "echo",
    toolkit: "mail",
    toolSlug: "send",
    actionClass: "external_send",
    resource: { reference: "recipient:prospect-1" }
  });
  assert.equal(send.code, "founder_approval_required");
  assert.equal(send.requiresApproval, true);
  assert.equal(request({
    agentId: "echo",
    toolkit: "mail",
    toolSlug: "send",
    actionClass: "external_send",
    resource: null
  }).code, "approval_resource_required");
  const approved = request({
    agentId: "echo",
    toolkit: "mail",
    toolSlug: "send",
    actionClass: "external_send",
    resource: { reference: "recipient:prospect-1" },
    approval: {
      status: "approved",
      approvedBy: "founder-1",
      missionId: "mission-1",
      runId: "run-1",
      toolkit: "mail",
      toolSlug: "send",
      actionClass: "external_send",
      resourceRef: "recipient:prospect-1",
      approvedAt: "2026-12-14T17:00:00.000Z",
      expiresAt: "2026-12-14T19:00:00.000Z"
    },
    now: new Date("2026-12-14T18:00:00.000Z")
  });
  assert.equal(approved.allowed, true);
});

test("Ivy cannot approve its own access and approval scope cannot be reused", () => {
  const approval = {
    status: "approved",
    approvedBy: "ivy",
    missionId: "mission-1",
    runId: "run-1",
    toolkit: "mail",
    toolSlug: "send",
    actionClass: "external_send",
    resourceRef: "recipient:prospect-1",
    approvedAt: "2026-12-14T17:00:00.000Z",
    expiresAt: "2026-12-14T19:00:00.000Z"
  };
  const result = request({
    agentId: "echo",
    toolkit: "mail",
    toolSlug: "send",
    actionClass: "external_send",
    resource: { reference: "recipient:prospect-1" },
    approval,
    now: new Date("2026-12-14T18:00:00.000Z")
  });
  assert.equal(result.code, "founder_approval_required");
  assert.equal(request({
    agentId: "echo",
    toolkit: "mail",
    toolSlug: "send",
    actionClass: "external_send",
    resource: { reference: "recipient:other" },
    approval: { ...approval, approvedBy: "founder-1" },
    now: new Date("2026-12-14T18:00:00.000Z")
  }).code, "founder_approval_required");
});

test("publishing, destructive, production, permission, finance, and customer writes are hard denied", () => {
  for (const actionClass of ["publish", "destructive", "production", "permission_change", "finance_write", "customer_write"]) {
    assert.equal(request({ actionClass }).code, "hard_denied_action", actionClass);
  }
  assert.equal(request({ agentId: "lumi", actionClass: "publish", toolkit: "design", toolSlug: "publish" }).code, "hard_denied_action");
});

test("approval timestamps must be valid, current, and scoped to the exact mission and run", () => {
  const approval = {
    status: "approved",
    approvedBy: "founder-1",
    missionId: "mission-1",
    runId: "run-1",
    toolkit: "mail",
    toolSlug: "send",
    actionClass: "external_send",
    resourceRef: "recipient:prospect-1",
    approvedAt: "2026-12-14T17:00:00.000Z",
    expiresAt: "2026-12-14T19:00:00.000Z"
  };
  const base = {
    agentId: "echo",
    toolkit: "mail",
    toolSlug: "send",
    actionClass: "external_send",
    resource: { reference: "recipient:prospect-1" },
    context: baseContext,
    mission,
    approval
  };
  assert.equal(request({ ...base, now: new Date("2026-12-14T19:00:00.000Z") }).code, "founder_approval_required");
  assert.equal(request({ ...base, approval: { ...approval, runId: "other-run" }, now: new Date("2026-12-14T18:00:00.000Z") }).code, "founder_approval_required");
});

test("the gate never executes a provider tool or treats authorization as execution evidence", () => {
  const result = request();
  assert.equal(result.allowed, true);
  assert.equal(Object.hasOwn(result, "output"), false);
  assert.equal(Object.hasOwn(result, "verified"), false);
});
