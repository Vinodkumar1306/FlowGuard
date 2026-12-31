const { isMap, isScalar, isSeq, visit } = require("yaml");

function targetEvent(on) {
  const target = node => node?.value === "pull_request_target";
  if (isMap(on)) return on.items.find(pair => target(pair.key))?.key;
  if (isSeq(on)) return on.items.find(target);
  return target(on) ? on : undefined;
}

function headCheckout(step) {
  if (!/^actions\/checkout@/i.test(step.get("uses") || "")) return;
  const inputs = step.get("with", true);
  if (!isMap(inputs)) return;
  const ref = inputs.get("ref", true);
  if (typeof ref?.value !== "string") return;
  const head = /\bgithub\.(?:head_ref|event\.pull_request\.head\.(?:sha|ref))\b/i;
  for (const [, expression] of ref.value.matchAll(/\$\{\{([\s\S]*?)\}\}/g)) {
    if (head.test(expression.replace(/'(?:''|[^'])*'/g, ""))) return ref;
  }
  if (/^refs\/pull\/[^/]+\/head$/i.test(ref.value.trim())) return ref;
}

// Never include a matched value in a diagnostic.
function securityChecks(doc, report) {
  const credential = /(?:^|[_-])(?:token|password|passwd|secret|api[_-]?key|access[_-]?key|private[_-]?key|authorization)$/i;
  const token = /(?:gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{40,}|-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----)/;
  visit(doc, {
    Pair(_, pair) {
      const value = pair.value?.value;
      if (typeof value !== "string" && typeof value !== "number") return;
      const raw = String(value).trim();
      const literal = credential.test(String(pair.key?.value)) &&
        raw && !/^(?:Bearer\s+)?\$(?:\{\{[\s\S]+\}\}|\{\w+\}|\w+)$/i.test(raw);
      if (literal || token.test(raw))
        report("FG05", "High", pair.value, "Workflow", "Possible exposed secret",
          "Check this value privately. If genuine, revoke or rotate it, remove it from the file and reference a GitHub secret. Check prior commits and logs.");
    },
  });
  function reference(map, scope) {
    const node = map.get("uses", true);
    if (!isScalar(node) || typeof node.value !== "string") return;
    const ref = node.value;
    if (ref.startsWith("./")) return;
    const docker = ref.startsWith("docker://");
    if (docker ? /@sha256:[a-f0-9]{64}$/i.test(ref) : /@[a-f0-9]{40}$/i.test(ref)) return;
    report("FG04", "Medium", node, scope, "Unpinned action or workflow",
      docker ? "Verify the image and pin its SHA-256 digest." :
      "Verify the upstream release and replace the tag or branch with its full 40-character commit SHA.");
  }
  function permissions(map, scope, global) {
    const grants = map.get("permissions", true);
    if (!isMap(grants)) return;
    const writes = grants.items.filter(p => p.value?.value === "write");
    if (writes.length && (global || writes.length > 1 || writes.some(p => p.key.value === "contents")))
      report("FG06", "High", writes[0].key, scope, "Review token write permissions",
        "Check each write grant. Prefer read-only defaults and restrict necessary writes to the job that needs them.");
  }
  permissions(doc, "Workflow", true);
  const trigger = targetEvent(doc.get("on", true));
  for (const {key, value: job} of doc.get("jobs", true).items) {
    permissions(job, key.value, false);
    reference(job, key.value);
    for (const step of job.get("steps", true)?.items || []) {
      if (!isMap(step)) continue;
      reference(step, key.value);
      const ref = trigger && headCheckout(step);
      if (ref) report("FG07", "High", ref, key.value, "PR head checkout under pull_request_target",
        "Review both lines before running PR code. Keep privileged jobs on trusted base code. Run untrusted tests separately with minimal permissions and no secrets.", trigger);
    }
  }
}
module.exports = { securityChecks };
