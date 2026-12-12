# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.2.1](https://github.com/rhiacodr/opencode-explorer/compare/v0.2.0...v0.2.1) (2026-12-12)


### Bug Fixes

* **ci:** authenticate npm publish with the NPM_TOKEN secret ([#3](https://github.com/rhiacodr/opencode-explorer/issues/3)) ([dcab06f](https://github.com/rhiacodr/opencode-explorer/commit/dcab06fb056f1a53316627a26cb0b8d4b8f25c2a))

## [0.2.0](https://github.com/rhiacodr/opencode-explorer/compare/v0.1.0...v0.2.0) (2026-12-12)


### Features

* **tui:** usability improvements for the Explorer/Changes panel ([#1](https://github.com/rhiacodr/opencode-explorer/issues/1)) ([432bb52](https://github.com/rhiacodr/opencode-explorer/commit/432bb529e086a731fee7e30fdc815918328a3913))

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
- List/detail focus toggle (`ctrl+o`): `j`/`k` scroll the detail pane while it
  is focused.
- Find-in-file match highlighting, plus `Esc` peeling back through filter →
  find → detail focus → panel close.
- Cross-view actions: `C` opens the Explorer selection in Changes, `x` reveals
  a change in the Explorer, and `Tab` keeps both views on the same file.
- Copy actions (`y` path, `Y` detail contents), `q` to close, and a visible
  `Ln:Col` cursor position in the editor.
- Accurate `+N −M` diff header counts computed from the patch itself.

### Changed

- Default keybind is now `ctrl+g` instead of `<leader>r`, which shadowed
  `session.redo`.
- Git-ignored entries are hidden by default.
- The sidebar shows `+N more` and can be disabled.
- The Explorer/Changes list width is responsive instead of a fixed 36 columns.
- The scope selector is labeled `Diff:` so it is clear it does not filter the
  Changes list.
- The second compare picker excludes the revision already chosen as `from`.
- Reloading the editor from disk no longer asks for confirmation when the
  buffer is clean.
- Long lines can be scrolled horizontally when wrap is off.
- A monorepo with many top-level directories no longer auto-expands every one
  of them on first load.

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
- Untracked files are listed individually instead of as one opaque directory
  row (`--untracked-files=all`).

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
