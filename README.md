# FlowGuard

[Try FlowGuard in your browser](https://vinodkumar1306.github.io/FlowGuard/) · No sign-in required. The hosted version scans workflows in your browser without uploading them.

Run `npm ci` and `npm run build` to generate the static site in `dist/`. GitHub Actions tests and publishes this directory to GitHub Pages on pushes to main.

Review GitHub Actions workflows before you merge. Find broad token access, overlapping PR checks and jobs without an explicit time limit. Preview a change, apply it locally and check the result in CI.

[Watch the 52-second walkthrough](walkthrough.mp4) · [Try the sample](example.yml) · [MIT licence](LICENSE)

![FlowGuard reviewing the sample workflow](preview.png)

Open **Info** for a review flowchart, live severity breakdown, data paths and fix decisions. **Try security example** loads a synthetic workflow covering FG04–FG06. Use **Undo** to return to the previous workflow before typing edits.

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

Severity indicates review priority in FlowGuard. **High** flags broad write access (FG01), **Medium** flags missing job limits (FG03), and **Low** flags potentially redundant runs (FG02). These are fixed policy labels, independent of CVSS scores or actual repository permissions.

| ID | Trigger | Suggested change | Review first |
| --- | --- | --- | --- |
| FG01 | Explicit `permissions: write-all` at workflow or job level | Allow `contents: read` | Publishing, PR comments and other writes may need scoped permissions. |
| FG02 | Only `pull_request` triggers the workflow and workflow concurrency is absent | Group by workflow and ref and cancel older runs | Check for job-level concurrency, shared workflow names and steps that must finish. |
| FG03 | A runner job omits `timeout-minutes` | Set a 30-minute limit | Choose a limit above expected runtime. Reusable workflow calls are skipped. |

These are project policies. A passing review does not certify a workflow or validate every GitHub Actions field. See [GitHub's workflow syntax reference](https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-syntax) for execution semantics.

| FG04 | Medium · Remote action or reusable workflow without a full commit SHA, or Docker image without a SHA-256 digest | Verify and pin upstream | Local references are skipped. |
| FG05 | High · Literal credential-like fields, selected GitHub token patterns or private key headers | Rotate real credentials and use secret references | Heuristic only. Use synthetic examples. |
| FG06 | High · Workflow-level write grants, job contents write or multiple job writes | Narrow grants per job | Legitimate publishing jobs may require write access. |

FG04–06 require manual review. Findings omit matched credential values. The editor, exported files and undo snapshots still contain the original YAML. This is not a repository history scan or a guarantee that credentials are absent.

## Run the same checks in CI

```sh
npm test
node cli.js example.yml
node cli.js .github/workflows/check.yml
```

The example intentionally exits with 1 and reports FG01, FG02 and FG03. The included [CI workflow](.github/workflows/check.yml) runs the tests and checks itself. Pass multiple file paths to review several workflows. Exit 0 means no findings, 1 means findings and 2 means usage, file or parsing errors. The CLI never edits files.

## Architecture and limits

- `engine.js` parses YAML into a document tree, locates findings by source offset and clones the document for each proposed edit. Serialization can normalize formatting. Review the entire exported diff.
- `server.js` binds to IPv4 loopback, serves a fixed asset list and accepts same-origin YAML requests. `app.js` keeps edits in memory and discards stale scan responses. No workflow commands are executed.
- Single documents up to 100,000 bytes and 64 job definitions are supported. Use explicit mappings. Aliases, inherited settings, expressions, matrix expansion and referenced workflows are not resolved. The scanner cannot infer actual permissions, costs or run times.

## Contribute

Add a small failing case in `engine.test.js`, update the shared scanner and run `npm test`. Include the expected line number, an example that should pass, and a test for the proposed edit. Explain any change in workflow behavior in the pull request.
