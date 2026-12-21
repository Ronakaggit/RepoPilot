# RepoPilot

[![Diagnostics](https://github.com/Ronakaggit/RepoPilot/actions/workflows/test.yml/badge.svg)](https://github.com/Ronakaggit/RepoPilot/actions/workflows/test.yml) · [Download ZIP](https://github.com/Ronakaggit/RepoPilot/archive/refs/heads/main.zip) · [Changes](CHANGELOG.md) · [Contribute](CONTRIBUTING.md) · [Security](SECURITY.md)

Check a Node.js or Python project before you try to run it. RepoPilot reads local setup metadata, explains common problems and suggests next steps. It needs no API key, server or third-party packages.

## Try it in a minute

1. Extract the ZIP. Keep the files together.
2. Open **RepoPilot.html** in desktop Chrome or Edge.
3. Click **Try demo** for a sample with conflicting lockfiles and missing dependencies.
4. Click **Choose folder** and select the project root. Grant read access. **Only issues** hides passing and informational rows. Text and JSON exports include every finding.

### A quick test with a real project

Select the extracted RepoPilot folder itself. You should see **Root declarations match**. The project has no dependencies, so an absent node_modules folder is expected. Try another project you maintain and [report any incorrect suggestion](https://github.com/Ronakaggit/RepoPilot/issues/new).

If the browser blocks folder access, use the CLI. The browser cannot detect your installed Node.js version.

## Command line

Use Node.js 20 or newer. No install step is needed. From this folder run

```sh
node cli.js .
node cli.js "../my project" --json
node --test test.js
```

Exit codes are 0 for a completed check with no errors (warnings allowed), 1 for detected errors and 2 for a failed scan.

## What the results mean

| Finding | First step |
| --- | --- |
| No supported manifest | Check the selected folder, especially in a monorepo. |
| Conflicting package managers | Compare the packageManager field, lockfiles and CI. Keep lockfiles until you know which is authoritative. |
| Dependency declarations differ | Review the npm lock root against package.json. A changed version range can indicate a stale lock. Check the intended dependency change before updating either file. |
| Multiple Python lockfiles | Check which environment manager CI uses. Some projects intentionally support several. |
| Missing dependency folders | Check for workspace hoisting or production-only installs first. |
| Missing Electron marker | Review install logs and custom binary settings. |
| Node version mismatch | Use the CLI with the intended runtime. Complex ranges require manual review. |
| Python manifest | Check for a local virtual environment. External interpreters and installed libraries are outside this check. |

## Scope and privacy

The scanner reads package.json and, for unambiguous npm projects, npm-shrinkwrap.json or package-lock.json (up to 2 MiB each). It compares direct version declarations only. The rest of the checks use file or directory presence. No project scripts run during scans. The scanner makes no network requests and does not read .env values. Reports still reveal some project characteristics. Review before sharing.

Only the first 300 direct dependency entries are sampled. Linked folders, workspace installs, nonstandard layouts and package manager settings can produce warnings. The CLI skips symbolic links within the selected folder. A clear report does not establish that an application runs or is safe. Inspect any project before following install advice. For example, npm ci replaces node_modules and can run scripts.

## Contribute

Run the tests above and include a minimal synthetic fixture with any new check. For bug reports include your OS, browser or Node.js version, expected result and redacted output. Keep real credentials and private repositories out of issues.

MIT license. See LICENSE.
