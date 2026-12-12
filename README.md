# opencode-explorer

[![npm](https://img.shields.io/npm/v/opencode-explorer)](https://www.npmjs.com/package/opencode-explorer)
[![CI](https://github.com/rhiacodr/opencode-explorer/actions/workflows/ci.yml/badge.svg)](https://github.com/rhiacodr/opencode-explorer/actions/workflows/ci.yml)
[![license](https://img.shields.io/badge/license-MIT-blue)](LICENSE)

A VS Code-style **Explorer + Changes** plugin for the OpenCode v2 TUI: browse the
project tree, see every changed file, preview files, and compare any file across
git revisions — without leaving your session or the prompt box.

Editing is explicit and user-driven (`e` in the panel, `ctrl+s` to save): the agent-facing flows stay read-only, and the plugin never stages, unstages, discards, or commits.

> Community plugin, not affiliated with the OpenCode project.

## Demo

![opencode-explorer demo](docs/demo.gif)

## Features

- **Explorer view** — lazy filesystem tree of *all* files and folders (dirs
  first, empty folders included, works outside git repos too), expand/collapse,
  `/` filter, git-ignored entries shown dimmed (`[!!]`, toggleable), hidden
  dotfiles shown (toggleable; `.git/` always excluded), deleted tracked files
  as ghost rows, and status decorations (staged files get bracketed badges
  like `[M]`; `S` cycles Default→Full→Off, `G` toggles changed-only).
- **Changes view** — staged / unstaged / untracked groups with per-file `+additions
  −deletions`, scope picker (working tree vs HEAD, staged vs HEAD, branch vs base)
  and base-branch picker.
- **File preview & edit** — syntax-highlighted (theme-aware) or plain line-numbered
  preview; press `e` to edit the file in-panel (`ctrl+s` saves, `esc` cancels
  with a dirty-confirm). Binary and oversized (over 256 KiB) files show a
  placeholder and cannot be edited here.
- **Revision compare** — `c` on any file compares it between working tree, the
  index, `HEAD`, branches, or recent commits, in unified or split view with
  hunk navigation (`]` / `[`).
- **Session panel + sidebar** — opens in the native `session.panel` slot beside
  your transcript (prompt box stays pinned below); the sidebar shows a slim
  Explorer/Changes summary with totals. Refreshes automatically when a turn
  finishes or files change on disk.

## Install

```sh
opencode plugin add opencode-explorer
```

This is a TUI-only plugin, so it is registered in `~/.config/opencode/cli.json`
and stays active when the TUI connects to a remote server. Restart the TUI
after installing, then press `<leader>r` (default `ctrl+x` leader) or run
`/explorer-changes`.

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
    { "package": "/absolute/path/to/opencode-explorer", "options": { "keybind": "<leader>r" } }
  ]
}
```

A local directory is loaded through the root `tui.ts`, which OpenCode compiles
on the fly, so source edits reload without a build step. Fully quit and reopen
the TUI after changing local plugin code.

## Options

| Option     | Type   | Default       | Description                                                                 |
| ---------- | ------ | ------------- | --------------------------------------------------------------------------- |
| `keybind`  | string | `"<leader>r"` | Keybind that toggles the panel. `<leader>e` is `prompt.editor` and `<leader>r` is `session.redo`; the plugin layer takes priority, so the default shadows redo (still available from the command palette). Set a different sequence here to avoid that. |

## Usage

Panel keys (the panel owns input while open):

| Key        | Action                                                        |
| ---------- | ------------------------------------------------------------- |
| `j`/`k`, `↑`/`↓` | Move selection                                              |
| `Enter`    | Preview (Explorer) / open diff (Changes); toggles folders   |
| `Tab`      | Switch Explorer ⇄ Changes                                   |
| `c`        | Compare selected file across revisions (picker dialogs)     |
| `e`        | Edit selected file in-panel                                 |
| `ctrl+s`   | (while editing) save the file                             |
| `d` / `b`  | Changes scope / base-branch picker                          |
| `v`        | Toggle unified ⇄ split diff (wide panels only)             |
| `]` / `[`  | Next / previous diff hunk                                   |
| `s`        | Toggle syntax highlighting (persisted)                      |
| `w`        | Toggle line wrap (persisted)                                |
| `/`        | Filter the Explorer tree                                    |
| `S`        | Cycle status decorations: Default → Full (`✓` clean) → Off  |
| `G`        | Toggle changed-only Explorer                              |
| `r`        | Refresh                                                     |
| `f`        | Toggle panel fullscreen                                     |
| `Esc`      | Clear filter, else close panel (focus returns to prompt)    |

Outside the panel: `<leader>r` (or `/explorer-changes`, or the Command Palette)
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
- Symlinks are listed but never followed. The `/` filter searches the git
  file list (tracked + untracked) in git repositories; outside git it
  searches already-loaded directories.
- The lazy filesystem tree needs a locally accessible workspace; if listing
  fails (e.g. remote-only files), Explorer falls back to a `git ls-files` tree
  and the `/` filter keeps working there.
- Split compare requires a panel at least ~110 columns wide; narrower panels
  fall back to unified. In side-panel mode the prompt box stays pinned below
  the panel; fullscreen presentation covers it (host behavior).
- Multi-location TUIs use the plugin's own location; per-session location
  switching is a future improvement.

## Development

```sh
bun install
bun run check   # typecheck + unit tests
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
