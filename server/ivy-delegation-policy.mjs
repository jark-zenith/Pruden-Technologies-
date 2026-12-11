const NON_DELEGATABLE_AGENT_IDS = new Set(["ivy", "sentinel"]);
const ALLOWED_INPUT_KEYS = new Set(["agentId", "task"]);

function registeredDelegatableAgentIds(directory) {
  if (!directory || !Array.isArray(directory.departments)) {
    throw new TypeError("A workforce directory with departments is required.");
  }
  const ids = directory.departments.flatMap(department =>
    Array.isArray(department?.agents) ? department.agents.map(agent => agent?.id) : []
  );
  return [...new Set(ids.filter(id =>
    typeof id === "string" && id.trim() && !NON_DELEGATABLE_AGENT_IDS.has(id.trim())
  ))];
}

function maxTaskCharacters(directory) {
  const configured = directory?.controls?.maxInputCharacters;
  return Number.isSafeInteger(configured) && configured > 0 ? configured : 12000;
}

export function createIvyWorkforceDelegationTool(directory) {
  const agentIds = registeredDelegatableAgentIds(directory);
  if (agentIds.length === 0) throw new Error("No eligible specialist agents are registered for Ivy delegation.");
  const maxLength = maxTaskCharacters(directory);
  return {
    name: "workforce_run_agent",
    description: "Delegate one bounded text-only task to a registered specialist. Only registered specialists other than Ivy and Sentinel are valid targets. Sentinel is reserved for independent read-only review and must not be invoked as an executor through this tool. A specialist response is not mission completion: it returns missionStatus not_created and verificationStatus not_performed until a persistent mission record and independent evidence verification are connected. Ivy may delegate at most three specialist runs per request.",
    input_schema: {
      type: "object",
      additionalProperties: false,
      properties: {
        agentId: { type: "string", enum: agentIds },
        task: { type: "string", minLength: 1, maxLength }
      },
      required: ["agentId", "task"]
    }
  };
}

export function validateIvyWorkforceDelegationInput(input, directory) {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw new TypeError("Delegation input must be an object.");
  }
  if (Object.keys(input).some(key => !ALLOWED_INPUT_KEYS.has(key))) {
    throw new TypeError("Delegation input contains unsupported fields.");
  }
  const allowedIds = new Set(registeredDelegatableAgentIds(directory));
  const agentId = typeof input.agentId === "string" ? input.agentId.trim() : "";
  if (!allowedIds.has(agentId)) {
    throw new Error("Ivy may delegate only to registered specialists other than Ivy and Sentinel. Sentinel is reserved for independent read-only review.");
  }
  const task = typeof input.task === "string" ? input.task.trim() : "";
  if (!task) throw new TypeError("A non-empty specialist task is required.");
  if (task.length > maxTaskCharacters(directory)) {
    throw new TypeError("The specialist task exceeds the configured workforce input limit.");
  }
  return { agentId, task };
}
