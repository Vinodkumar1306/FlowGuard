# FlowGuard

Review GitHub Actions workflows before merging a pull request. FlowGuard helps maintainers trace broad permissions, suspicious credentials, unpinned dependencies and wasted runner time to specific lines in YAML. It never executes workflow steps.

**[Open the live app](https://vinodkumar1306.github.io/FlowGuard/)** · [Download the 1:34 captioned walkthrough](https://raw.githubusercontent.com/Vinodkumar1306/FlowGuard/main/walkthrough.mp4) · [MIT licence](LICENSE)

![Review screen showing three findings with matching rule IDs in the editor](preview.png)

## Follow the live demo

The [walkthrough](walkthrough.mp4) was recorded on the public GitHub Pages site. The hosted app runs in the browser without an account, repository connection or YAML upload.

| Time | Try it yourself | Expected result |
| --- | --- | --- |
| 0:00 | Click **Scan YAML** on the [built-in example](example.yml). | One High, one Medium and one Low finding. |
| 0:10 | Select the FG01 marker, then **Review fix**. | The write-all setting and its proposed replacement are linked visually. |
| 0:20 | Apply each proposed change in order. | The count falls from 3 to 2 to 1 to 0 after rescanning. |
| 0:40 | Use **Undo**, reapply the timeout and **Export YAML**. | Undo restores the finding. Export saves a separate reviewed file. |
| 0:50 | Open **Info** and choose **Try security example**. | A synthetic workflow triggers FG04, FG05 and FG06. |
| 1:00 | Select each finding’s line, then reopen **Info**. | The severity chart shows two High findings and one Medium. |

## How FlowGuard works

```mermaid
flowchart LR
  A[Workflow YAML] --> B[Parse document and map source lines]
  B --> C[Run seven policy checks]
  C --> D[Trace findings to YAML]
  D --> E[Preview suggested edit]
  D --> F[Verify and edit manually]
  E --> G[Rescan]
  F --> G
  G --> H[Export and test]
  C --> I[CLI report and exit code]
```

The **Info** tab shows the review process, a live chart of the current findings, data paths for each version and a decision tree for suggested edits versus manual review. Switching tabs preserves the editor. Loading the security example replaces the working copy, so export important edits first or use **Undo** before typing.

![Info tab with scan summary, data paths and remediation choices](guide.png)

## Run locally

Use Node.js 22 or newer and npm. From the project directory run

```sh
npm ci
npm start
```

Open [127.0.0.1:4173](http://127.0.0.1:4173). Set PORT before starting to change the port. After installation the app works offline. No account, API key or repository connection is required.

1. Start with the loaded example or use **Open YAML** to review one workflow. Opening or editing YAML scans it automatically. Click **Scan YAML** to rerun the checks immediately.
2. Click a colored rule ID beside a YAML line to highlight its finding. Select **Line** on the finding to jump back to the source. Missing settings point to the related job or trigger. **Review fix** displays the proposed setting.
3. Choose **Apply fix** to update the working copy and rescan. **Undo** restores the previous snapshot. Typing clears snapshot history, so use the editor's native undo for manual edits.
4. **Export YAML** downloads a separate file. Compare it with your original, adjust settings and test it before replacing the workflow. Refreshing discards the session.

## What the checks mean

Severity sets review priority. These labels are fixed policy choices, independent of actual repository settings or CVSS scores. The marker and finding share a rule ID and color. Multiple findings can have the same ID.

| Rule | Priority | What triggers it | How to respond |
| --- | --- | --- | --- |
| FG01 | High | Workflow or job explicitly requests `write-all`. | Preview `contents: read`. Verify publishing and comment permissions first. |
| FG02 | Low | A PR-only workflow has no workflow concurrency setting. | Preview cancellation grouped by workflow and ref. Only interrupt work that is safe to stop. |
| FG03 | Medium | A runner job omits `timeout-minutes`. | Preview a 30-minute limit and adjust for normal build time. Reusable workflow calls are skipped. |
| FG04 | Medium | Remote action or reusable workflow lacks a full 40-character commit SHA, or a Docker image lacks a SHA-256 digest. | Verify the upstream release before pinning. Local references are skipped. |
| FG05 | High | Credential-like fields contain literals, or selected GitHub token patterns or private key headers appear in scalar fields. | Rotate real credentials, remove literals and use secret references. Check history and logs separately. |
| FG06 | High | Workflow-level write grants, job-level contents write or multiple job-level writes. | Limit writes to the specific jobs and scopes that require them. |
| FG07 | High | A pull_request_target workflow explicitly checks out a PR head using actions/checkout. | Trace both lines and separate untrusted tests from privileged jobs. |

FG04–07 require manual review. Findings omit matched credential values. The editor, exported files and undo snapshots still contain the original YAML. This is not a repository history scan or a guarantee that credentials are absent.

### FG07 · Reading a two-line trace

Each matching checkout produces one **High** finding. **Checkout line** selects the explicit `with.ref` value and **Trigger line** selects the `pull_request_target` event. Both markers light up together. Click a shared trigger marker repeatedly to cycle through matching checkouts. The CLI reports the checkout location followed by the trigger line.

The rule recognizes scalar, list and mapping events, direct GitHub PR head SHA or branch expressions, and explicit pull request head refs in `actions/checkout`. Pinning the action version does not determine which code it checks out. The rule does not evaluate conditions, indirect variables, custom checkout commands, repository event policies or actual token access. It flags a combination for review, not proof that code ran.

Keep privileged automation on trusted base code. Isolate tests of untrusted changes from secrets and write access. See [GitHub’s guidance on pull_request_target](https://docs.github.com/en/actions/reference/security/securely-using-pull_request_target) and [issue #3](https://github.com/Vinodkumar1306/FlowGuard/issues/3). The recorded walkthrough predates FG07.

## Run the same checks in CI

```sh
npm test
node cli.js example.yml
node cli.js .github/workflows/check.yml
```

The example intentionally exits with 1 and reports FG01, FG02 and FG03. The included [CI workflow](.github/workflows/check.yml) runs the tests and checks itself. Pass multiple file paths to review several workflows. Exit 0 means no findings, 1 means findings and 2 means usage, file or parsing errors. The CLI never edits files.

## Build and deployment

Run `npm ci` followed by `npm run build` to generate the browser bundle in `dist/`. The [Pages workflow](.github/workflows/pages.yml) tests, builds and deploys pushes to main. The [security checks](https://github.com/Vinodkumar1306/FlowGuard/pull/1) and [interactive guide](https://github.com/Vinodkumar1306/FlowGuard/pull/2) were introduced in separate pull requests.

## Architecture and limits

- `security.js` checks external references, credential patterns and write grants. The browser bundle, local app and CLI share the same scanner.

- `engine.js` parses YAML into a document tree, locates findings by source offset and clones the document for each proposed edit. Serialization can normalize formatting. Review the entire exported diff.
- `server.js` binds to IPv4 loopback, serves a fixed asset list and accepts same-origin YAML requests. `app.js` keeps edits in memory and discards stale scan responses. No workflow commands are executed.
- Single documents up to 100,000 bytes and 64 job definitions are supported. Use explicit mappings. Aliases, inherited settings, expressions, matrix expansion and referenced workflows are not resolved. The scanner cannot infer actual permissions, costs or run times.

## Contribute

Add a small failing case in `engine.test.js`, update the shared scanner and run `npm test`. Include the expected line number, an example that should pass, and a test for the proposed edit. Explain any change in workflow behavior in the pull request.
