import { createMissionRecord, appendMissionEvent } from "./mission-contract.mjs";

const ALLOWED_INPUT_KEYS = new Set([
  "objective",
  "deadlineAt",
  "assignedAgentIds",
  "acceptanceCriteria",
  "dependencies",
  "subtasks"
]);

function bearerToken(req) {
  const value = typeof req.headers?.authorization === "string" ? req.headers.authorization : "";
  const match = /^Bearer\s+(\S+)$/i.exec(value);
  return match?.[1] || "";
}

function registeredSpecialists(directory) {
  if (!directory || !Array.isArray(directory.departments)) {
    throw new TypeError("A valid workforce directory is required.");
  }
  return new Set(directory.departments.flatMap(department =>
    Array.isArray(department?.agents) ? department.agents.map(agent => agent?.id) : []
  ).filter(id => typeof id === "string" && id.trim()));
}

function validateInput(body, allowedAgentIds) {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    throw new TypeError("Mission input must be an object.");
  }
  if (Object.keys(body).some(key => !ALLOWED_INPUT_KEYS.has(key))) {
    throw new TypeError("Mission input contains unsupported fields.");
  }
  if (!Array.isArray(body.assignedAgentIds) || body.assignedAgentIds.length < 1) {
    throw new TypeError("At least one registered specialist must be assigned.");
  }
  if (body.assignedAgentIds.some(id => !allowedAgentIds.has(id))) {
    throw new TypeError("Only registered specialists may be assigned.");
  }
  if (body.assignedAgentIds.every(id => id === "sentinel")) {
    throw new TypeError("At least one execution specialist must be assigned; Sentinel may only serve as the independent verifier.");
  }
  return body;
}

/**
 * Registers the founder mission-intake boundary.
 * The surrounding /api middleware enforces the PTMS unlock cookie; this route
 * additionally requires a valid Supabase user bearer token for owner scoping.
 * It only creates a queued record. It does not dispatch agents or mark work complete.
 */
export function registerMissionRoutes(app, {
  directory,
  createRepository = async () => { throw new Error("Mission persistence is unavailable."); },
  createRecord = createMissionRecord,
  appendEvent = appendMissionEvent
} = {}) {
  const allowedAgentIds = registeredSpecialists(directory);

  app.post("/api/missions", async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    const accessToken = bearerToken(req);
    if (!accessToken) {
      return res.status(401).json({ error: "A signed-in founder session is required for mission persistence." });
    }

    try {
      const input = validateInput(req.body, allowedAgentIds);
      const repository = await createRepository(accessToken);
      const record = createRecord({
        requesterId: repository.ownerId,
        ownerId: repository.ownerId,
        objective: input.objective,
        deadlineAt: input.deadlineAt ?? null,
        assignedAgentIds: input.assignedAgentIds,
        executorAgentIds: [],
        acceptanceCriteria: input.acceptanceCriteria,
        dependencies: input.dependencies ?? [],
        subtasks: input.subtasks ?? []
      });
      const queued = appendEvent(record, {
        type: "mission_queued",
        actorId: repository.ownerId,
        outcome: "queued",
        summary: "Mission accepted and queued for authorized execution."
      });
      const persisted = await repository.createMission(queued);

      return res.status(201).json({
        missionId: persisted.mission.mission_id,
        runId: persisted.run.run_id,
        status: "queued",
        createdAt: queued.createdAt
      });
    } catch (error) {
      const message = typeof error?.message === "string" ? error.message : "";
      if (/session could not be verified|signed-in session is required/i.test(message)) {
        return res.status(401).json({ error: "The signed-in founder session could not be verified." });
      }
      if (error instanceof TypeError || /must be|cannot be|reserved for independent verification|unsupported fields|references an unknown|acyclic graph/i.test(message)) {
        return res.status(400).json({ error: message.slice(0, 300) || "Invalid mission input." });
      }
      return res.status(503).json({ error: "Mission persistence is unavailable. No mission was accepted." });
    }
  });
}
