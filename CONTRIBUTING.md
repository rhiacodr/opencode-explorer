# Contributing

Thanks for helping improve `opencode-explorer`. Bug reports, feature ideas, and
pull requests are all welcome.

## Requirements

- [Bun](https://bun.sh) (the repo is developed against 1.4.x)
- OpenCode `>=2.4.0 <3` if you want to run the plugin in the TUI

## Development setup

```sh
bun install
bun run check   # typecheck + unit tests
bun run build   # compiles src/tui.tsx -> dist/tui.js (Solid transform)
```

To try your checkout in a real TUI, point `~/.config/opencode/cli.json` at the
local directory instead of the published package:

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

## Where things live

| Path | Contents |
| --- | --- |
| `src/tui.tsx` | Plugin entry: slots, keymap layer, sidebar and panel registration |
| `src/components/` | Solid components (panel, sidebar, lists, preview/edit panes) |
| `src/state/actions.ts` | Shared reactive state and user actions |
| `src/git/` | Git command builders and the queued shell runner |
| `src/lib/` | Pure helpers: parsing, tokenizing, filesystem tree |
| `test/` | Unit tests for the pure helpers and git command builders |
| `scripts/build.ts` | Bundles the plugin for publishing |

## Guidelines

- **Keep agent-facing flows read-only.** The plugin previews and compares
  files; it must never stage, unstage, discard, or commit. Editing is explicit
  user input (`e`, then `ctrl+s`).
- **Never build shell strings from unvalidated input.** Revision tokens are
  validated and paths are shell-quoted (see `src/git/commands.ts`).
- **Cap what you render.** Diff rows, preview lines, and preview bytes are
  bounded to keep the TUI responsive on huge files.
- Add tests for new parsing, tokenizing, or git command-building logic.
- Run `bun run check` (and `bun run build` if you touched the bundle) before
  opening a pull request.

## Pull requests

1. Fork the repo and create a branch from `main`.
2. Make your change, with tests where it makes sense.
3. Describe the user-visible effect in the PR body; link any related issue.
4. CI must pass on Ubuntu and macOS.

For security issues, do **not** open a public issue — see [SECURITY.md](SECURITY.md).

## Releasing

Publishing to npm is automated by the [`Publish`](.github/workflows/publish.yml)
GitHub Action when a GitHub release is published:

1. Bump `version` in `package.json` and add a `CHANGELOG.md` entry.
2. Verify locally: `bun run check && bun run build`.
3. Commit, then tag and push:
   ```sh
   git tag vX.Y.Z
   git push origin vX.Y.Z
   ```
4. Draft a GitHub release for that tag and publish it. The action checks that
   the tag matches `package.json`, re-runs typecheck/tests, and runs
   `npm publish --provenance`.

It needs the `NPM_TOKEN` repository secret (a granular npm token with publish
access). If you later set up [npm trusted publishing](https://docs.npmjs.com/trusted-publishers)
(OIDC), the secret can be removed. You can also re-run the workflow manually
from the Actions tab.
