# Contributing to RepoPilot

Try a project you maintain. Compare the first finding with your documented setup. If the advice is wrong, a small reproduction is more useful than a full repository.

## Report a problem

[Open a setup report](https://github.com/Ronakaggit/RepoPilot/issues/new?template=ISSUE_TEMPLATE.md). Include your OS, browser or Node version, expected behavior and actual result. Replace real dependency names with sample names. Never attach a private project or raw environment file.

## Change a check

1. Fork the repository and create a branch from main.
2. Run `node --test test.js` on Node 22 or 24. No package install is needed.
3. Add a failing example to test.js using synthetic data. Include a case where the warning should stay silent.
4. Keep shared checks in checks.js and I/O in the adapters. Avoid new dependencies, network access, shell commands or writes to the selected folder.
5. Run the tests again and try the browser demo. Open a pull request explaining the user-visible change and remaining limits.

## Maintainer checklist

Reproduce reports before changing code. Review false positives and privacy risks. Run the Linux and Windows workflow, update CHANGELOG.md and version fields, then tag a release only after the checks pass.
