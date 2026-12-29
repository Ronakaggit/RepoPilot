# RepoPilot

[Try the live demo](https://ronakaggit.github.io/RepoPilot/) · [Releases](https://github.com/Ronakaggit/RepoPilot/releases)

## Try a sample without sharing your files

[Open the demo](https://ronakaggit.github.io/RepoPilot/). Select **Try demo**. The sample contains both `package-lock.json` and `yarn.lock`. Look for **Conflicting package managers**. In your own project, check the README and CI commands before changing a lockfile.

If the result differs, [report a bug](https://github.com/Ronakaggit/RepoPilot/issues/new?template=bug_report.md) with a fictional example. Keep real logs, credentials and private paths out of public issues. For security concerns, follow [SECURITY.md](SECURITY.md).

## Advanced diagnostics

In the browser, expand **Advanced scan options** before choosing a folder. In VS Code, run **RepoPilot: Scan Project** and select **Advanced scan** after the first report. From the source folder, run `node cli.js "../my project" --details --env --port 3000`. All three flags are optional.

- **Node.js** checks the shape of dependency, engine and script sections and flags missing or unreadable installed manifests. `--details` lists up to 12 package names per finding and shows supported version mismatches. Check for hoisted dependencies or a production-only install before reinstalling.
- **Python** compares local `.venv` or `venv` metadata with a simple single-line `[project]` requires-python declaration. Checks up to 300 plain requirements against standard Windows or POSIX site-packages distribution folders (3,000 directory entries maximum). Supports numeric release comparisons with up to three components and comma-separated constraints. Extras, markers, URLs, editable installs and complex constraints need manual review. Shared environments may explain missing packages.
- **Environment** comparison (`--env`) reads both files locally, checks simple single-line assignments for duplicate keys and lists up to 12 template names absent from `.env`. It does not validate values or inspect shell settings. Values are never included in results. Review key and package names before sharing.
- **Port** (CLI only) briefly binds the one requested TCP port on 127.0.0.1 and releases it immediately. It cannot predict later availability or check IPv6. No process is stopped.


## Desktop options

Run `./build.ps1` in PowerShell on Windows with the .NET Framework 4.x compiler to create the two packages in an empty dist directory. The unsigned Windows launcher extracts the bundled interface to a fresh temporary folder and opens it in your default browser. Chrome and Edge support folder selection. Remove the temporary RepoPilot folder after closing the page if desired.

In VS Code choose **Extensions: Install from VSIX**, select the VSIX and open a trusted local folder. Run **RepoPilot: Scan Project** from the command palette. Findings appear in Output. Press Escape to skip repairs.

## Optional repairs

On a real folder, the browser and VS Code offer to create a missing .gitignore when .env, node_modules or .venv is present, or .nvmrc for an exact Node pin without a local version file. Review the proposed content before confirming. Keep the folder stable while writing. Browser permission failures may leave an empty file. Undo by removing only the newly created file if unchanged. No installs run. The command line stays read-only.

Rust, Go, Maven and Gradle checks detect manifests and related files only. Installed Node version comparisons support numeric ranges, full caret and tilde ranges and alternatives. Unsupported versions are skipped.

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
node cli.js . --env --details --port 3000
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
| Python manifest | Check for a local virtual environment. Check local versions against supported requirements. External interpreters are outside this check. |

## Scope and privacy

The scanner can read package.json, modern npm lockfiles and installed package manifests among the first 60 direct dependencies (2 MiB per file). No project scripts run during scans. Scans do not upload data. Only the explicit environment comparison reads .env. The optional port check briefly binds a local socket. Python checks read local environment and dependency metadata. Reports still reveal some project characteristics. Review before sharing.

Only the first 300 direct dependency entries are sampled. Linked folders, workspace installs, nonstandard layouts and package manager settings can produce warnings. The CLI skips symbolic links within the selected folder. A clear report does not establish that an application runs or is safe. Inspect any project before following install advice. For example, npm ci replaces node_modules and can run scripts.

## Contribute

Run the tests above and include a minimal synthetic fixture with any new check. For bug reports include your OS, browser or Node.js version, expected result and redacted output. Keep real credentials and private repositories out of issues.

MIT license. See LICENSE.
