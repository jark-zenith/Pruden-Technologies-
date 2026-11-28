import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import {
  createIvyWorkforceDelegationTool,
  validateIvyWorkforceDelegationInput
} from "./ivy-delegation-policy.mjs";

const directory = {
  controls: { maxInputCharacters: 64 },
  departments: [
    { agents: [{ id: "atlas" }, { id: "nova" }] },
    { agents: [{ id: "echo" }, { id: "mira" }] },
    { agents: [{ id: "forge" }, { id: "pixel" }, { id: "stack" }, { id: "vector" }] },
    { agents: [{ id: "sentinel" }] },
    { agents: [{ id: "lumi" }, { id: "motion" }] },
    { agents: [{ id: "relay" }, { id: "vault" }] }
  ]
};

const expectedDelegates = [
  "atlas", "nova", "echo", "mira", "forge", "pixel",
  "stack", "vector", "lumi", "motion", "relay", "vault"
];

test("Ivy's model-visible delegation schema contains only the 12 executable specialists", () => {
  const tool = createIvyWorkforceDelegationTool(directory);
  assert.equal(tool.name, "workforce_run_agent");
  assert.deepEqual(tool.input_schema.properties.agentId.enum, expectedDelegates);
  assert.equal(tool.input_schema.additionalProperties, false);
  assert.equal(tool.input_schema.properties.task.maxLength, 64);
  assert.match(tool.description, /Sentinel is reserved for independent read-only review/);
  assert.match(tool.description, /missionStatus not_created/);
  assert.match(tool.description, /verificationStatus not_performed/);
});

test("server-side validation accepts a registered specialist and normalizes task text", () => {
  assert.deepEqual(
    validateIvyWorkforceDelegationInput({ agentId: " atlas ", task: "  inspect the approved repository  " }, directory),
    { agentId: "atlas", task: "inspect the approved repository" }
  );
});

test("server-side validation rejects Ivy, Sentinel, and unknown targets", () => {
  for (const agentId of ["ivy", "sentinel", "unregistered"]) {
    assert.throws(
      () => validateIvyWorkforceDelegationInput({ agentId, task: "review" }, directory),
      /registered specialists other than Ivy and Sentinel/
    );
  }
});

test("server-side validation rejects empty, oversized, malformed, and extended inputs", () => {
  assert.throws(() => validateIvyWorkforceDelegationInput(null, directory), /must be an object/);
  assert.throws(() => validateIvyWorkforceDelegationInput({ agentId: "atlas", task: " " }, directory), /non-empty/);
  assert.throws(() => validateIvyWorkforceDelegationInput({ agentId: "atlas", task: "x".repeat(65) }, directory), /input limit/);
  assert.throws(() => validateIvyWorkforceDelegationInput({ agentId: "atlas", task: "review", tool: "github_write" }, directory), /unsupported fields/);
});

test("an empty or malformed registry cannot produce a delegation tool", () => {
  assert.throws(() => createIvyWorkforceDelegationTool({ departments: [] }), /No eligible specialist/);
  assert.throws(() => createIvyWorkforceDelegationTool({}), /departments/);
});

test("the Ivy chat route exposes and validates the same delegation policy", async () => {
  const source = await readFile(new URL("../server.mjs", import.meta.url), "utf8");
  assert.match(source, /createIvyWorkforceDelegationTool\(getAIWorkforceDirectory\(\)\)/);
  assert.match(source, /validateIvyWorkforceDelegationInput\(call\.input, getAIWorkforceDirectory\(\)\)/);
});
