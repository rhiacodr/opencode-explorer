# opencode-explorer

[![npm](https://img.shields.io/npm/v/opencode-explorer)](https://www.npmjs.com/package/opencode-explorer)
[![CI](https://github.com/rhiacodr/opencode-explorer/actions/workflows/ci.yml/badge.svg)](https://github.com/rhiacodr/opencode-explorer/actions/workflows/ci.yml)
[![license](https://img.shields.io/badge/license-MIT-blue)](LICENSE)

A VS Code-style **Explorer + Changes** plugin for the OpenCode v2 TUI: browse the
project tree, see every changed file, preview files, and compare any file across
git revisions — without leaving your session or the prompt box.

Editing is explicit and user-driven (`e` in the panel, `ctrl+s` to save): the agent-facing flows stay read-only, and the plugin never stages, unstages, discards, or commits.

> Community plugin, not affiliated with the OpenCode project.

## Preview

![Explorer panel](docs/explorer.svg)
![Changes and diff](docs/changes.svg)
![Find with detail focus](docs/find.svg)

The images are rendered previews of the panel layout, not live captures.

## Demo

![opencode-explorer demo](docs/demo.gif)

## Features

- **Explorer view** — lazy filesystem tree of *all* files and folders (dirs
  first, empty folders included, works outside git repos too), expand/collapse,
  `/` filter, git-ignored entries shown dimmed (`[!!]`, hidden by default and
  toggleable), hidden dotfiles shown (toggleable; `.git/` always excluded),
  deleted tracked files as ghost rows, and status decorations (staged files get
  bracketed badges like `[M]`; `S` cycles Default→Full→Off, `G` toggles
  changed-only). `ctrl+n` creates a new file and opens it in the editor.
- **Changes view** — staged / unstaged / untracked groups with per-file
  `+additions −deletions`, rename origins (`old → new`), collapsible groups,
  a path filter, and a scope picker (working tree vs HEAD, unstaged vs index,
  staged vs HEAD, branch vs base) plus base-branch picker. `p` previews the
  selected file without leaving the view.
- **File preview & edit** — syntax-highlighted (theme-aware) or plain
  line-numbered preview; press `e` to edit the file in-panel (`ctrl+s` saves,
  `ctrl+r` reloads from disk, `esc` cancels with a dirty-confirm). Saving warns
  when the file changed on disk while you were editing. Binary and oversized
  (over 256 KiB) files show a placeholder and cannot be edited here.
- **Keyboard-first detail pane** — list/detail focus (`ctrl+o`), page scrolling
  (`pgup`/`pgdn`, `ctrl+u`/`ctrl+d`), find-in-file (`ctrl+f`, `n`/`N`) with
  match highlighting, hunk navigation (`]`/`[`) with a hunk counter, unified
  or split diff, and a `?` help overlay that documents every binding.
- **Cross-view flow** — `Tab` keeps the two views on the same file, `C` jumps
  from Explorer to the file's diff, and `x` reveals a changed file in the
  Explorer. `y`/`Y` copy the path or the open detail.
- **Revision compare** — `c` on any file compares it between working tree, the
  index, `HEAD`, branches, tags, or recent commits (searchable picker, custom
  revisions, either direction), in unified or split view with hunk navigation
  (`]` / `[`).
- **Session panel + sidebar** — opens in the native `session.panel` slot beside
  your transcript (prompt box stays pinned below); the sidebar shows a slim
  Explorer/Changes summary with totals and `+N more`. Refreshes automatically
  when a turn finishes or files change on disk. The sidebar can be disabled
  with the `sidebar` option.

## Install

```sh
opencode plugin add opencode-explorer
```

This is a TUI-only plugin, so it is registered in `~/.config/opencode/cli.json`
and stays active when the TUI connects to a remote server. Restart the TUI
after installing, then press `ctrl+g` or run `/explorer-changes`.

Update / remove:

```sh
opencode plugin check
opencode plugin update opencode-explorer
opencode plugin remove opencode-explorer
```

### Local development install

Point `cli.json` at a checkout instead of the published package:

```jsonc
{
  "plugins": [
    { "package": "/absolute/path/to/opencode-explorer", "options": { "keybind": "ctrl+g" } }
  ]
}
```

A local directory is loaded through the root `tui.ts`, which OpenCode compiles
on the fly, so source edits reload without a build step. Fully quit and reopen
the TUI after changing local plugin code.

## Options

| Option           | Type    | Default     | Description |
| ---------------- | ------- | ----------- | ----------- |
| `keybind`        | string  | `"ctrl+g"`  | Keybind that toggles the panel. The default avoids the `<leader>` namespace (`<leader>e` is `prompt.editor`, `<leader>r` is `session.redo`). |
| `sidebar`        | boolean | `true`      | `false` hides the Explorer/Changes summary from the host sidebar. |
| `view`           | string  | `"explorer"`| Initial view: `"explorer"` or `"changes"`. |
| `showIgnored`    | boolean | `false`     | Show git-ignored entries (dimmed, `[!!]`). |
| `showHidden`     | boolean | `true`      | Show dotfiles in the Explorer tree. |
| `changedOnly`    | boolean | `false`     | Show only changed files in the Explorer tree. |
| `syntax`         | boolean | `true`      | Syntax highlighting in previews and diffs. |
| `wrap`           | boolean | `true`      | Line wrapping in previews, diffs, and the editor. |
| `decorationMode` | string  | `"default"` | Status decoration mode: `"default"`, `"full"`, or `"off"`. |

Options are applied on startup; the panel's toggles still update and persist the same settings while you work.

## Usage

The panel owns input while open. Press `?` inside the panel for the same list
as an overlay.

**Panel**

| Key | Action |
| --- | ------ |
| `ctrl+g` | Toggle the panel (configurable with `keybind`) |
| `Tab` | Switch Explorer ⇄ Changes |
| `ctrl+o` | Move `j`/`k` between the list and the detail pane |
| `Esc` | Peel back: filter → find → detail focus → close the panel |
| `q` | Close the panel |
| `f` | Toggle panel fullscreen |
| `r` | Refresh git status and the file tree |
| `?` | Help overlay |

**Explorer**

| Key | Action |
| --- | ------ |
| `j`/`k`, `↑`/`↓` | Move selection |
| `Enter` / `→` | Preview the file; expand or collapse a folder |
| `←` | Collapse the selected folder |
| `ctrl+n` | Create a new file and open it in the editor |
| `/` | Filter the tree by path |
| `C` | Open the selected changed file in Changes |
| `y` | Copy the selected path |
| `G` | Toggle changed-only Explorer |
| `S` | Cycle status decorations: Default → Full (`✓` clean) → Off |

**Changes**

| Key | Action |
| --- | ------ |
| `j`/`k`, `↑`/`↓` | Move between changed files |
| `Enter` / `→` | Open the selected diff |
| `p` | Preview the selected file (toggles back to its diff) |
| `d` / `b` | Changes scope / base-branch picker |
| `z` | Collapse or expand the selected file's group (headers are clickable too) |
| `/` | Filter changed files by path |
| `x` | Reveal the selected file in the Explorer |

**Preview / diff**

| Key | Action |
| --- | ------ |
| `pgup`/`pgdn`, `ctrl+u`/`ctrl+d` | Scroll the detail pane |
| `]` / `[` | Next / previous diff hunk (a `hunk n/m` counter is shown) |
| `v` | Toggle unified ⇄ split diff (wide panels only) |
| `ctrl+f` | Find in the open file or diff |
| `n` / `N` | Next / previous find match |
| `c` | Compare the selected file across revisions |
| `e` | Edit the selected file in-panel |
| `s` / `w` | Toggle syntax highlighting / line wrap (persisted) |
| `y` / `Y` | Copy the file path / the detail contents |

**Editing**

| Key | Action |
| --- | ------ |
| `ctrl+s` | Save the file (warns if the file changed on disk) |
| `ctrl+r` | Reload the file from disk |
| `ctrl+-` / `ctrl+.` | Undo / redo |
| `Esc` | Cancel (confirms when there are unsaved changes) |
| click / drag | Place the cursor / select text (cursor position is shown as `Ln:Col`) |

Outside the panel: `ctrl+g` (or `/explorer-changes`, or the Command Palette)
toggles the panel. Mouse clicks on sidebar rows open the panel at that file.

## Requirements

- OpenCode `>=2.4.0 <3` (V2 TUI plugin API)
- A git repository as the session directory is recommended: the Changes view,
  revision compare, and git decorations need it. The Explorer also works
  outside git (plain filesystem tree, no change tracking).

## How it works

- Fast paths use the server client (`client.vcs.status/diff/branch`, theme tokens).
- Everything else runs read-only git through queued `client.shell` sessions
  (`status --porcelain=v1 -z`, `diff`, `diff --numstat -z`, `log`, `ls-files`,
  `show`, plus byte-capped `head`/`cat` previews). Revisions are validated and
  paths shell-quoted; no shell string is ever built from unvalidated input.
- Diff/preview rendering caps rows (4,000 diff rows, 2,000 preview lines,
  256 KiB) to keep the TUI responsive on huge changes.

## Limitations (v1)

- No staging, unstaging, discarding, or committing from the panel. Editing
  writes through the TUI process, so it requires a locally accessible
  workspace (the file must exist on this machine).
- The Explorer can create files but not rename or delete them.
- The editor is a plain textarea: no line-number gutter, no LSP, and no
  handoff to an external `$EDITOR` (the TUI plugin API has no terminal
  suspend/resume). Cursor placement is mouse-driven; `ctrl+r` reloads the
  buffer from disk.
- Settings are global, not per project. The view, filters, and explorer
  toggles persist across repositories; plugin options can pin defaults
  instead. Per-project memory is a future improvement.
- `Esc` in preview/diff closes the panel rather than stepping back to the
  list (the list stays visible beside the detail pane).
- Find scrolls to the matching source row; with word wrap enabled the landing
  position is approximate.
- Symlinks are listed as files and never expanded as folders; saving through
  a symlink is refused. The `/` filter searches the git file list (tracked +
  untracked) in git repositories; outside git it searches already-loaded
  directories.
- The lazy filesystem tree needs a locally accessible workspace; if listing
  fails (e.g. remote-only files), Explorer falls back to a `git ls-files` tree
  and the `/` filter keeps working there.
- Split compare requires a panel at least ~110 columns wide; narrower panels
  fall back to unified. In side-panel mode the prompt box stays pinned below
  the panel; fullscreen presentation covers it (host behavior).
- Multi-location TUIs use the plugin's own location; per-session location
  switching is a future improvement.

## Troubleshooting

- **The keybind does nothing, or shadows another command.** `ctrl+g` is the
  default; set `keybind` in the plugin options to any OpenCode binding
  sequence, or use `/explorer-changes` from the prompt. The Command Palette
  always has “Explorer Changes: Toggle Panel”.
- **Changes is empty or says “no git”.** Open the session inside a git
  repository. The Explorer still works outside git; Changes, compare, and
  decorations need one.
- **I changed local plugin code and nothing happened.** Fully quit and reopen
  the TUI; a local directory plugin is compiled on startup.
- **Ignored files are missing from the tree.** They are hidden by default;
  press the `[Ignored]` chip (or set `showIgnored: true`).
- **The panel is cramped.** Below ~76 columns the list stacks above the detail
  pane; press `f` for fullscreen. Split diff needs ~110 columns.
- **Where did my file filter go?** `/` filters the active list. In the detail
  pane, `ctrl+f` is find-in-file (`n`/`N` to step matches).
- **Save warns that the file changed.** An agent or another tool edited it
  while you had it open. Cancel and press `ctrl+r` to reload, or confirm to
  overwrite.

## Development

```sh
bun install
bun run check   # typecheck + unit tests with coverage threshold
bun run build   # compiles src/tui.tsx -> dist/tui.js (Solid transform)
bun pm pack     # smoke-test the packed tarball, not just the working tree
```

Record the demo GIF with [vhs](https://github.com/charmbracelet/vhs)
(`brew install vhs && vhs docs/demo.tape`) and save it as `docs/demo.gif`.

The published package ships the pre-compiled `dist/tui.js` because OpenCode does
not compile JSX inside `node_modules`; the build script fails if the JSX runtime
ends up in the bundle instead of the Solid transform.

## License

MIT
