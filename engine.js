const { parseDocument, isMap, isSeq, LineCounter } = require("yaml");
const severityByRule = { FG01: "High", FG02: "Low", FG03: "Medium" };
function scan(source) {
  if (typeof source !== "string" || new TextEncoder().encode(source).length > 100000)
    throw Error("Provide a YAML file up to 100 KB.");
  const lines = new LineCounter();
  const doc = parseDocument(source, { lineCounter: lines });
  if (doc.errors.length || doc.warnings.length)
    throw Error("Invalid or unsupported YAML near line " +
      ([...doc.errors, ...doc.warnings][0].linePos?.[0]?.line || 1));
  const jobs = doc.get("jobs", true);
  if (!isMap(jobs) || !jobs.items.length || !doc.has("on"))
    throw Error("Expected a GitHub workflow with on and jobs.");
  const issues = [];
  function flag(id, title, why, path, value, anchor, scope) {
    const line = lines.linePos(anchor.range[0]).line;
    const next = doc.clone();
    next.setIn(path, value);
    const fixed = String(next);
    const preview = require("yaml").stringify({ [path.at(-1)]: value });
    issues.push({ id, severity: severityByRule[id], title, why, line, scope, fixed, preview });
  }
  function permissions(map, path, scope) {
    if (map.get("permissions") === "write-all")
      flag(
        "FG01",
        "Token has write-all access",
        "Restrict the token to reading repository contents. Check for publishing or commenting steps that need extra scopes.",
        [...path, "permissions"],
        { contents: "read" },
        map.get("permissions", true),
        scope,
      );
  }
  permissions(doc, [], "Workflow");
  const event = doc.get("on", true);
  if (
    !doc.has("concurrency") &&
    (doc.get("on") === "pull_request" ||
      (isMap(event) && event.has("pull_request") && event.items.length === 1) ||
      (isSeq(event) &&
        event.items.length === 1 &&
        event.get(0) === "pull_request"))
  )
    flag(
      "FG02",
      "Older runs can overlap",
      "Cancel superseded runs on the same pull request. Use only for interruptible checks with a unique workflow name.",
      ["concurrency"],
      {
        group: "${{ github.workflow }}-${{ github.ref }}",
        "cancel-in-progress": true,
      },
      event,
      "Workflow",
    );
  if (jobs.items.length > 64)
    throw Error("Review up to 64 job definitions at once.");
  for (const { key, value: job } of jobs.items) {
    const name = key.value;
    if (!isMap(job) || typeof name !== "string")
      throw Error("Each job needs a named mapping.");
    const path = ["jobs", name];
    permissions(job, path, name);
    if (job.has("uses")) continue;
    if (!isSeq(job.get("steps", true)) || !job.has("runs-on"))
      throw Error("Expected runs-on and steps in " + name);
    if (!job.has("timeout-minutes"))
      flag(
        "FG03",
        "No explicit job timeout",
        "Stop stalled runners after 30 minutes. Adjust this limit if your regular builds take longer.",
        [...path, "timeout-minutes"],
        30,
        key,
        name,
      );
  }
  require("./security").securityChecks(doc, (id, severity, node, scope, title, why, trigger) => {
    const issue = { id, severity, line: lines.linePos(node.range[0]).line, scope, title, why };
    if (trigger) issue.triggerLine = lines.linePos(trigger.range[0]).line;
    issues.push(issue);
  });
  return issues;
}
module.exports = { scan };
