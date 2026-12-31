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
test("remote actions, Docker tags and reusable workflows need immutable refs", () => {
  const results = scan("on: push\njobs:\n  shared:\n    uses: org/repo/.github/workflows/test.yml@main\n  check:\n    runs-on: ubuntu-latest\n    timeout-minutes: 5\n    steps:\n      - uses: ./local\n      - uses: docker://example:latest\n      - uses: actions/checkout@v4");
  assert.deepEqual(results.map(r => [r.id, r.line]), [["FG04",4],["FG04",10],["FG04",11]]);
});
test("literal credentials are flagged without echoing values", () => {
  const input = "on: push\nenv:\n  API_KEY: synthetic-demo-value\n  PASSWORD: ${{ secrets.PASSWORD }}\njobs:\n  test:\n    uses: ./.github/workflows/test.yml";
  const results = scan(input);
  assert.deepEqual(results.map(r => r.id), ["FG05"]);
  assert.ok(!JSON.stringify(results).includes("synthetic-demo-value"));
});
test("review workflow writes and job contents writes", () => {
  const input = "on: push\npermissions: {issues: write}\njobs:\n  test:\n    permissions: {contents: write}\n    uses: ./.github/workflows/test.yml";
  assert.deepEqual(scan(input).map(r => r.id), ["FG06","FG06"]);
  assert.deepEqual(scan(input.replaceAll("write","read")), []);
});

function checkoutFixture(event, ref, action = "actions/checkout@v4") {
  return [
    "on: " + event,
    "jobs:",
    "  review:",
    "    runs-on: ubuntu-latest",
    "    timeout-minutes: 10",
    "    steps:",
    "      - uses: " + action,
    "        with:",
    "          ref: " + ref,
  ].join("\n");
}
const fg07 = source => scan(source).filter(r => r.id === "FG07");
const headRef = "${{ github.event.pull_request.head.sha }}";

test("FG07 links the exact trigger and ref without proposing a rewrite", () => {
  const source = checkoutFixture("\n  pull_request_target:\n    types: [opened]", headRef);
  const [issue] = fg07(source);
  assert.equal(issue.line, 11);
  assert.equal(issue.triggerLine, 2);
  assert.equal(issue.severity, "High");
  assert.equal(issue.scope, "review");
  assert.equal(issue.fixed, undefined);
});
test("FG07 handles scalar, mixed and list triggers with explicit head references", () => {
  for (const event of ["pull_request_target", "[push, pull_request_target]", "{pull_request_target: null}"])
    for (const ref of [headRef, "${{github.head_ref}}", "${{ github.event.pull_request.head.ref }}", "refs/pull/123/head"])
      assert.equal(fg07(checkoutFixture(event, ref, "actions/checkout@" + "a".repeat(40))).length, 1);
});
test("FG07 skips base code, unrelated actions, and other events", () => {
  for (const event of ["pull_request", "push", "[push, pull_request]"])
    assert.deepEqual(fg07(checkoutFixture(event, headRef)), []);
  for (const ref of ["main", "${{ github.event.pull_request.base.sha }}", "github.head_ref", "refs/pull/123/merge"])
    assert.deepEqual(fg07(checkoutFixture("pull_request_target", ref)), []);
  assert.deepEqual(fg07(checkoutFixture("pull_request_target", headRef, "org/other@v1")), []);
  assert.deepEqual(fg07(example.replace("pull_request", "pull_request_target")), []);
});
test("FG07 reports each checkout once across jobs sharing a trigger", () => {
  const source = checkoutFixture("pull_request_target", headRef);
  const second = source.slice(source.indexOf("  review:")).replace("review:", "other:");
  assert.deepEqual(fg07(source + "\n" + second).map(r => [r.scope, r.triggerLine, r.line]),
    [["review", 1, 9], ["other", 1, 16]]);
});
