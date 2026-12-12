# Contributing

Thanks for helping improve `opencode-explorer`. Bug reports, feature ideas, and
pull requests are all welcome.

## Requirements

- [Bun](https://bun.sh) (the repo is developed against 1.4.x)
- OpenCode `>=2.4.0 <3` if you want to run the plugin in the TUI

## Development setup

```sh
bun install
bun run check   # typecheck + unit tests with coverage threshold
bun run build   # compiles src/tui.tsx -> dist/tui.js (Solid transform)
```

To try your checkout in a real TUI, point `~/.config/opencode/cli.json` at the
local directory instead of the published package:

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

## Tests

`bun test` runs everything under `test/`:

| File | Covers |
| --- | --- |
| `parse.test.ts` | Path/rev safety, porcelain/numstat/log parsing, tree building, diff stats, find helpers |
| `commands.test.ts` | Git command construction (quoting, scopes, reverse diffs, truncation) with a fake runner |
| `workbench.test.ts` | Scope labels, compare-direction normalization, list stepping, on-disk conflict classification |
| `options.test.ts` | Plugin option parsing and invalid-value tolerance |
| `fsTree.test.ts` | Real directory listing against a temp dir (`.git` skip, symlinks, traversal rejection) |
| `tokenize.test.ts` | Editor syntax tokenizer edge cases |

The TUI itself (Solid components, rendering) is smoke-tested manually in a real
terminal; keymap decisions are kept in pure helpers (`escapeTarget`,
`stepIndex`, …) so the state machine is unit tested. Keep new decision logic in
`src/lib/` instead of burying it inside a component.

`bun run check` runs tests with `--coverage`; `bunfig.toml` enforces an 85%
line/function threshold, so CI and the publish workflow fail if coverage drops.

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

Releases are automated with [release-please](https://github.com/googleapis/release-please)
and the [`Publish`](.github/workflows/publish.yml) workflow:

1. Merge changes to `main` using
   [Conventional Commits](https://www.conventionalcommits.org/) (`feat:`,
   `fix:`, `chore:`, `feat!:` for breaking changes).
2. Release Please opens (and keeps updating) a release PR with the version bump
   and `CHANGELOG.md` entry.
3. Merge the release PR. It creates the `vX.Y.Z` tag and a GitHub release.
4. The release triggers `Publish`, which re-runs typecheck/tests and publishes
   to npm with provenance.

Notes:

- Set the `RELEASE_PLEASE_TOKEN` repository secret (fine-grained PAT with
  contents + pull requests write access) so release PRs trigger CI. With the
  default `GITHUB_TOKEN`, GitHub does not run other workflows on PRs created by
  the action, and the release PR must be merged with an admin bypass.
- npm authentication uses [trusted publishing](https://docs.npmjs.com/trusted-publishers)
  (OIDC), not a stored token. Configure it once on npmjs.com: package settings →
  Trusted Publisher → GitHub Actions, repository `rhiacodr/opencode-explorer`,
  workflow `publish.yml`. If trusted publishing is unavailable, set the
  repository variable `NPM_USE_TOKEN=true` to fall back to the `NPM_TOKEN`
  secret.
- You can re-run `Publish` manually from the Actions tab, but the version in
  `package.json` must not already exist on npm.
