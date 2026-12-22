# Changelog

## 0.4.2

Restrict browser resources and project metadata paths. Use owner-only permissions for new CLI repair files on POSIX. Pin CI actions and add browser privacy tests.

## 0.4.1

Keep result cards readable in light and dark mode, improve narrow layouts and retain the previous report when folder selection is cancelled or blocked.

## 0.4.0

Add optional named dependency findings, manifest validation, local Python version and package checks, opt-in environment key comparisons and an explicit CLI loopback port check.

## 0.3.0

Adds a Windows browser launcher, VS Code command, optional setup files, installed Node package comparisons and basic Rust, Go, Maven and Gradle detection.

## 0.2.0

- Compare direct dependency declarations in package.json with modern npm lockfiles. Withhold the npm ci suggestion if the comparison fails or finds differences.
- Identify competing Python lockfiles and prioritize errors and warnings.
- Filter the browser view, export JSON and follow the system color theme.
- Add CLI and browser regression checks and contribution guidance.

## 0.1.0

Initial offline browser and CLI checks for Node.js and Python projects.
