# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added

- `?` help overlay that documents every panel binding and marker.
- Page scrolling in the detail pane (`pgup`/`pgdn`, `ctrl+u`/`ctrl+d`) and
  find-in-file (`ctrl+f`, `n`/`N`).
- Hunk counter during diff navigation.
- New-file creation from the Explorer (`ctrl+n`).
- Reload the editor from disk (`ctrl+r`), plus an on-disk conflict warning
  before saving over a file that changed externally.
- Changes-view file preview (`p`), path filter (`/`), collapsible groups
  (`z` or click a header), rename origins (`old → new`), and an
  “unstaged vs index” scope.
- Compare picker search, tags, custom revisions, and reversed comparisons
  (`git diff -R`).
- Plugin options for `view`, `showIgnored`, `showHidden`, `changedOnly`,
  `syntax`, `wrap`, `decorationMode`, and `sidebar`.

### Changed

- Default keybind is now `ctrl+g` instead of `<leader>r`, which shadowed
  `session.redo`.
- Git-ignored entries are hidden by default.
- The sidebar shows `+N more` and can be disabled.
- The Explorer/Changes list width is responsive instead of a fixed 36 columns.

### Fixed

- Toggling the panel while editing now asks before discarding unsaved edits.
- The diff truncation message reports the real row cap.
- Line wrap now applies to the syntax-highlighted preview.
- Empty repositories say “No files found.” instead of “No files match.”
- The Changes tab is labeled `Changes (no git)` outside a repository instead
  of rendering as an empty clickable box.
- Refresh preserves the nearest selection instead of jumping to the top.
- Pressing `j`/`k` in the Changes list no longer queues one git diff per row
  (debounced).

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
