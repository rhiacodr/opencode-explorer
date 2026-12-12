# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [0.1.0] - 2026-12-12

First public release.

### Added

- **Explorer view** — lazy filesystem tree of all files and folders (works
  outside git too), expand/collapse, `/` filter, git-ignored and hidden-dotfile
  toggles, deleted tracked files as ghost rows, and staged/unstaged status
  decorations.
- **Changes view** — staged / unstaged / untracked groups with per-file
  `+additions −deletions`, scope picker (working tree vs HEAD, staged vs HEAD,
  branch vs base), and base-branch picker.
- **File preview and in-panel editing** — syntax-highlighted or plain
  line-numbered preview; `e` to edit, `ctrl+s` to save, `esc` to cancel with a
  dirty-confirm.
- **Revision compare** — compare any file between working tree, index, `HEAD`,
  branches, or recent commits, in unified or split view with hunk navigation.
- **Session panel and sidebar** — opens in the native `session.panel` slot
  beside the transcript; the sidebar shows an Explorer/Changes summary with
  totals and refreshes when a turn finishes or files change on disk.
- TUI-only plugin registration, so it keeps working when the TUI connects to a
  remote server.

### Security

- Read-only git access through `client.shell`; revision tokens are validated
  and paths shell-quoted before use.
- Rendering caps (4,000 diff rows, 2,000 preview lines, 256 KiB per file) keep
  the TUI responsive on large changes.

[Unreleased]: https://github.com/rhiacodr/opencode-explorer/compare/v0.1.0...HEAD
[0.1.0]: https://github.com/rhiacodr/opencode-explorer/releases/tag/v0.1.0
