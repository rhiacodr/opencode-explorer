# Security Policy

## Supported versions

Only the latest published version of `opencode-explorer` receives fixes.

| Version | Supported |
| --- | --- |
| 0.x (latest) | ✅ |

## Reporting a vulnerability

Please report vulnerabilities **privately** using GitHub's private vulnerability
reporting:

👉 https://github.com/rhiacodr/opencode-explorer/security/advisories/new

Do not open a public issue, and do not include exploit details in a public PR.

Please include the affected version, your OpenCode version and OS, and a
minimal reproduction if you can.

## In scope

- Shell injection through revision tokens, branch names, or file paths
- Reading or writing files outside the session workspace
- Writing files without explicit user action (the plugin only writes on `ctrl+s`)
- Leaking file contents or repository data anywhere except the local TUI

## Out of scope

- Vulnerabilities in OpenCode, the terminal emulator, or git itself (report
  those upstream)
- Social engineering or issues that require an already-compromised machine

Reports are handled on a best-effort basis. Once a fix is released, you are
credited in the release notes unless you ask otherwise.
