# RepoPilot privacy notice

## What happens on your device

RepoPilot checks the folder you select. It reads project metadata such as package manifests, lockfiles and local dependency and environment information. Leave detailed package names and environment comparison off unless needed. If you enable key comparison, the app reads .env and .env.example locally. Reports can disclose key names and dependency details even when values are omitted.

The optional CLI port check briefly listens on the selected port on 127.0.0.1. The scan does not need a remote analysis service. Approved repairs may write project files and leave backups. Review proposed changes, keep backups private and check your Git changes before committing. Text and JSON exports remain wherever you save them.

## Hosting and sharing

Opening a GitHub Pages demo or downloading a release makes requests to GitHub. GitHub handles request metadata under its [privacy statement](https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement). For sensitive work, choose an offline copy and a private folder outside cloud sync. Browser extensions, operating system backups and third-party clients have separate access and retention settings.

No application analytics or automatic upload of project contents was identified in the reviewed source. This does not cover modified builds or third-party services. Files you save can remain until removed. Deleting a local file does not remove copies you shared.

## Contact and reporting

For a privacy concern, use the [repository security page](https://github.com/Ronakaggit/RepoPilot/security) if private reporting is enabled. Otherwise ask for a private contact channel without posting the details. Use a synthetic example. Do not post private files, logs or credentials. If you shared a secret, revoke it immediately.
