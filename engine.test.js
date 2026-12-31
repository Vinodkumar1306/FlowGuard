const test = require("node:test");
test("each rule reports its review priority", () => {
  assert.deepEqual(
    scan(example).map(({ id, severity }) => [id, severity]),
    [["FG01", "High"], ["FG02", "Low"], ["FG03", "Medium"]],
  );
});
const assert = require("node:assert/strict");
const { scan } = require("./engine");
const example = require("fs").readFileSync("example.yml", "utf8");
test("sample points to source lines", () =>
  assert.deepEqual(
    scan(example).map((i) => [i.id, i.line]),
    [
      ["FG01", 4],
      ["FG02", 2],
      ["FG03", 7],
    ],
  ));
test("repairs converge and retain comments and steps", () => {
  let source = "# keep this\n" + example;
  for (let n = 3; n > 0; n--) {
    const issues = scan(source);
    assert.equal(issues.length, n);
    source = issues[0].fixed;
  }
  assert.deepEqual(scan(source), []);
  assert.match(source, /# keep this/);
  assert.match(source, /npm test/);
});
test("mixed events never suggest automatic cancellation", () =>
  assert.equal(
    scan(example.replace("on: pull_request", "on: [push, pull_request]"))
      .length,
    2,
  ));
test("job-level permissions and reusable workflows", () => {
  const issues = scan(
    "on: push\njobs:\n  call:\n    uses: ./.github/workflows/check.yml\n    permissions: write-all",
  );
  assert.deepEqual(
    issues.map((i) => i.scope),
    ["call"],
  );
  assert.deepEqual(scan(issues[0].fixed), []);
});
test("invalid input fails explicitly", () => {
  for (const input of [
    "",
    "on: [",
    "on: push\njobs: {}",
    "a".repeat(100001),
    example + "\njobs: {}",
  ])
    assert.throws(() => scan(input));
});
test("explicit limits and concurrency are left alone", () => {
  assert.deepEqual(
    scan(
      example
        .replace("permissions: write-all", "concurrency: ci")
        .replace("    steps:", "    timeout-minutes: 90\n    steps:"),
    ),
    [],
  );
});
