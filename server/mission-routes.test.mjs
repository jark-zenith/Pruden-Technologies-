import test from "node:test";
import assert from "node:assert/strict";
import { registerMissionRoutes } from "./mission-routes.mjs";

const OWNER_ID = "d1b4f93a-6c41-4b16-9a21-4f6d4a7a9b12";
const directory = {
  departments: [
    { agents: [{ id: "atlas" }, { id: "nova" }, { id: "forge" }, { id: "sentinel" }] }
  ]
};

function makeHarness(createRepository) {
  let handler;
  const app = { post(path, fn) { assert.equal(path, "/api/missions"); handler = fn; } };
  registerMissionRoutes(app, { directory, createRepository });
  const response = {
    headers: {},
    statusCode: 200,
    body: null,
    setHeader(name, value) { this.headers[name] = value; return this; },
    status(code) { this.statusCode = code; return this; },
    json(value) { this.body = value; return this; }
  };
  return { handler, response };
}

const validBody = {
  objective: "Prepare a source-backed, read-only market research brief.",
  assignedAgentIds: ["atlas", "sentinel"],
  acceptanceCriteria: ["Original source URLs are recorded."]
};

test("mission intake requires both PTMS unlock middleware context and a bearer session", async () => {
  const { handler, response } = makeHarness(async () => { throw new Error("must not run"); });
  await handler({ headers: {}, body: validBody }, response);
  assert.equal(response.statusCode, 401);
  assert.equal(response.headers["Cache-Control"], "no-store");
});

test("mission intake rejects unknown, reserved, and caller-controlled ownership fields", async () => {
  const { handler, response } = makeHarness(async () => ({ ownerId: OWNER_ID, createMission: async () => { throw new Error("must not run"); } }));
  await handler({ headers: { authorization: "Bearer " + "x".repeat(32) }, body: { ...validBody, ownerId: "attacker" } }, response);
  assert.equal(response.statusCode, 400);

  const second = makeHarness(async () => ({ ownerId: OWNER_ID, createMission: async () => { throw new Error("must not run"); } }));
  await second.handler({ headers: { authorization: "Bearer " + "x".repeat(32) }, body: { ...validBody, assignedAgentIds: ["not-registered"] } }, second.response);
  assert.equal(second.response.statusCode, 400);

  const third = makeHarness(async () => ({ ownerId: OWNER_ID, createMission: async () => { throw new Error("must not run"); } }));
  await third.handler({ headers: { authorization: "Bearer " + "x".repeat(32) }, body: { ...validBody, assignedAgentIds: ["sentinel"] } }, third.response);
  assert.equal(third.response.statusCode, 400);
});

test("mission intake persists exactly one queued record scoped to the verified user", async () => {
  let capturedToken;
  let capturedRecord;
  const { handler, response } = makeHarness(async token => {
    capturedToken = token;
    return {
      ownerId: OWNER_ID,
      async createMission(record) {
        capturedRecord = record;
        return {
          mission: { mission_id: record.missionId },
          run: { run_id: record.runId },
          event: { event_id: record.events[0].eventId }
        };
      }
    };
  });
  const token = "x".repeat(32);
  await handler({ headers: { authorization: "Bearer " + token }, body: validBody }, response);
  assert.equal(capturedToken, token);
  assert.equal(response.statusCode, 201);
  assert.equal(response.body.status, "queued");
  assert.equal(capturedRecord.ownerId, OWNER_ID);
  assert.equal(capturedRecord.requesterId, OWNER_ID);
  assert.equal(capturedRecord.events.length, 1);
  assert.equal(capturedRecord.events[0].type, "mission_queued");
  assert.deepEqual(capturedRecord.assignedAgentIds, ["atlas", "sentinel"]);
  assert.deepEqual(capturedRecord.executorAgentIds, []);
});

test("persistence failures are not reported as accepted missions", async () => {
  const { handler, response } = makeHarness(async () => {
    throw new Error("database connection refused");
  });
  await handler({ headers: { authorization: "Bearer " + "x".repeat(32) }, body: validBody }, response);
  assert.equal(response.statusCode, 503);
  assert.equal(response.body.error, "Mission persistence is unavailable. No mission was accepted.");
});
