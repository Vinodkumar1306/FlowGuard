#!/usr/bin/env node
const { scan } = require("./engine");
const files = process.argv.slice(2);
if (!files.length) {
  console.error("Usage: flowguard workflow.yml [...]");
  process.exitCode = 2;
}
for (const file of files) {
  try {
    const results = scan(require("node:fs").readFileSync(file, "utf8"));
    for (const r of results)
      console.log(file + ":" + r.line, r.id, "[" + r.severity + "]", r.title,
        "(" + r.scope + ")" + (r.triggerLine ? " · trigger line " + r.triggerLine : ""));
    if (results.length) process.exitCode = process.exitCode || 1;
    else console.log(file, "No findings");
  } catch (e) {
    console.error(file, e.message);
    process.exitCode = 2;
  }
}
