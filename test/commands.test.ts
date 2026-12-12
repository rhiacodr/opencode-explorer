import { describe, expect, test } from "bun:test"
import type { Context } from "@opencode/plugin/tui/context"
import {
  fetchBranches,
  fetchCommits,
  fetchFileContent,
  fetchIgnoredRoots,
  fetchRevDiff,
  fetchStatus,
  fetchTags,
  fetchTreeFiles,
  fetchVcsInfo,
  fetchWorkingDiff,
  resolveRoot,
} from "../src/git/commands"
import type { GitRunner, ShellResult } from "../src/git/runner"
import { MAX_PREVIEW_CHARS, REV_INDEX, REV_WORKING } from "../src/config"

function fakeRunner(
  outputs: (string | ShellResult)[] = [],
): { runner: GitRunner; args: string[]; commands: string[] } {
  const args: string[] = []
  const commands: string[] = []
  let call = 0
  const next = (): ShellResult => {
    const item = outputs[call++]
    if (item === undefined) return { exit: 0, output: "" }
    return typeof item === "string" ? { exit: 0, output: item } : item
  }
  const runner: GitRunner = {
    enqueue: async (op) => op(),
    run: async (command): Promise<ShellResult> => {
      commands.push(command)
      return next()
    },
    runGit: async (gitArgs): Promise<ShellResult> => {
      args.push(gitArgs)
      return next()
    },
  }
  return { runner, args, commands }
}

const ctx = {
  client: {
    vcs: {
      diff: async () => ({ location: {}, data: [] }),
    },
  },
} as unknown as Context

describe("fetchRevDiff", () => {
  test("rev vs rev diffs a validated, quoted pair", async () => {
    const { runner, args } = fakeRunner(["patch"])
    await fetchRevDiff(runner, "/repo", "src/a b.ts", "HEAD~2", "feature/x")
    expect(args[0]).toBe("diff -U3 'HEAD~2' 'feature/x' -- 'src/a b.ts'")
  })

  test("index vs rev uses --cached against the rev", async () => {
    const { runner, args } = fakeRunner(["patch"])
    await fetchRevDiff(runner, "/repo", "a.ts", REV_INDEX, "main")
    expect(args[0]).toBe("diff --cached -U3 'main' -- 'a.ts'")
  })

  test("rev vs working tree falls back to no-index for untracked files", async () => {
    const { runner, args } = fakeRunner(["", "new patch"])
    const patch = await fetchRevDiff(runner, "/repo", "new.ts", "HEAD", REV_WORKING)
    expect(patch).toBe("new patch")
    expect(args[1]).toContain("diff --no-index -U3 -- /dev/null 'new.ts'")
  })

  test("reverse adds -R and swaps the no-index fallback", async () => {
    const { runner, args } = fakeRunner(["", "reversed patch"])
    const patch = await fetchRevDiff(runner, "/repo", "new.ts", "HEAD", REV_WORKING, true)
    expect(patch).toBe("reversed patch")
    expect(args[0]).toBe("diff -R -U3 'HEAD' -- 'new.ts'")
    expect(args[1]).toBe("diff --no-index -U3 -- 'new.ts' /dev/null")
  })

  test("reverse also applies to index-vs-rev comparisons", async () => {
    const { runner, args } = fakeRunner(["patch"])
    await fetchRevDiff(runner, "/repo", "a.ts", REV_INDEX, "main", true)
    expect(args[0]).toBe("diff --cached -R -U3 'main' -- 'a.ts'")
  })

  test("rev vs index uses --cached", async () => {
    const { runner, args } = fakeRunner(["patch"])
    await fetchRevDiff(runner, "/repo", "a.ts", "HEAD", REV_INDEX)
    expect(args[0]).toBe("diff --cached -U3 'HEAD' -- 'a.ts'")
  })

  test("index vs working tree diffs the unstaged changes", async () => {
    const { runner, args } = fakeRunner(["patch"])
    await fetchRevDiff(runner, "/repo", "a.ts", REV_INDEX, REV_WORKING)
    expect(args[0]).toBe("diff -U3 -- 'a.ts'")
  })

  test("working tree as the source is not expressible", async () => {
    const { runner, args } = fakeRunner()
    expect(await fetchRevDiff(runner, "/repo", "a.ts", REV_WORKING, "HEAD")).toBe("")
    expect(args).toEqual([])
  })

  test("rejects invalid revisions before running anything", async () => {
    const { runner, args } = fakeRunner()
    await expect(fetchRevDiff(runner, "/repo", "a.ts", "main;rm -rf /", "HEAD")).rejects.toThrow(
      "Invalid revision",
    )
    expect(args).toEqual([])
  })

  test("rejects traversing paths", async () => {
    const { runner } = fakeRunner()
    await expect(fetchRevDiff(runner, "/repo", "../secret.ts", "HEAD", "main")).rejects.toThrow(
      "Invalid path",
    )
  })
})

describe("fetchBranches", () => {
  test("uses the client branch list when available", async () => {
    const branchCtx = {
      client: { vcs: { branch: { list: async () => ({ data: ["main", "dev"] }) } } },
    } as unknown as Context
    const { runner, args } = fakeRunner()
    expect(await fetchBranches(branchCtx, runner, { directory: "/repo" }, "/repo")).toEqual([
      "main",
      "dev",
    ])
    expect(args).toEqual([])
  })

  test("fallback lists local and remote refs, skipping origin/HEAD", async () => {
    const { runner, args } = fakeRunner(["main\norigin/main\norigin/HEAD\n"])
    const branches = await fetchBranches(ctx, runner, { directory: "/repo" }, "/repo")
    expect(args[0]).toBe("branch -a --format=%(refname:short)")
    expect(branches).toEqual(["main", "origin/main"])
  })

  test("a failing branch command yields an empty list", async () => {
    const { runner } = fakeRunner([{ exit: 128, output: "" }])
    expect(await fetchBranches(ctx, runner, { directory: "/repo" }, "/repo")).toEqual([])
  })
})

describe("resolveRoot", () => {
  test("returns the toplevel and tolerates a non-repo", async () => {
    const repo = fakeRunner(["/repo\n"])
    expect(await resolveRoot(repo.runner)).toBe("/repo")
    expect(repo.args[0]).toBe("rev-parse --show-toplevel")

    const plain = fakeRunner([{ exit: 128, output: "fatal: not a git repository" }])
    expect(await resolveRoot(plain.runner)).toBeUndefined()
  })
})

describe("fetchVcsInfo", () => {
  test("prefers the client branch info", async () => {
    const clientCtx = {
      client: {
        vcs: {
          get: async () => ({ data: { branch: { current: "feat", default: "main" } } }),
        },
      },
    } as unknown as Context
    const { runner, args } = fakeRunner()
    expect(await fetchVcsInfo(clientCtx, runner, { directory: "/repo" }, "/repo")).toEqual({
      current: "feat",
      defaultBranch: "main",
    })
    expect(args).toEqual([])
  })

  test("falls back to git when the client fails", async () => {
    const { runner, args } = fakeRunner(["feat\n", "origin/main\n"])
    expect(await fetchVcsInfo(ctx, runner, { directory: "/repo" }, "/repo")).toEqual({
      current: "feat",
      defaultBranch: "main",
    })
    expect(args).toEqual([
      "rev-parse --abbrev-ref HEAD",
      "symbolic-ref --short refs/remotes/origin/HEAD",
    ])
  })

  test("reports empty names when every probe fails", async () => {
    const { runner } = fakeRunner([
      { exit: 1, output: "" },
      { exit: 1, output: "" },
    ])
    expect(await fetchVcsInfo(ctx, runner, { directory: "/repo" }, "/repo")).toEqual({
      current: "",
      defaultBranch: "",
    })
  })
})

describe("fetchIgnoredRoots", () => {
  test("runs ignored=matching status and parses roots", async () => {
    const { runner, args } = fakeRunner(["!! node_modules/\0!! .env\0 M a.ts\0"])
    const roots = await fetchIgnoredRoots(runner, "/repo")
    expect(roots).toEqual(["node_modules", ".env"])
    expect(args[0]).toContain("--ignored=matching")
  })
})

describe("fetchStatus", () => {
  const porcelain = "M  staged.ts\0MM both.ts\0?? new.ts\0 D deleted.ts\0"

  test("maps facets, numstat counts and decorations", async () => {
    const { runner } = fakeRunner([porcelain, "3\t1\tstaged.ts\0", "2\t0\tboth.ts\0"])
    const status = await fetchStatus(ctx, runner, { directory: "/repo" }, "/repo")
    expect(status.changes.map((entry) => `${entry.group}:${entry.file}`)).toEqual([
      "staged:staged.ts",
      "staged:both.ts",
      "unstaged:both.ts",
      "untracked:new.ts",
      "unstaged:deleted.ts",
    ])
    expect(status.statusByFile["staged.ts"]).toEqual({ letter: "M", additions: 3, deletions: 1 })
    expect(status.statusByFile["both.ts"]).toEqual({ letter: "M", additions: 2, deletions: 0 })
    expect(status.statusByFile["new.ts"]?.letter).toBe("?")
    expect(status.statusByFile["deleted.ts"]?.letter).toBe("D")
  })

  test("uses client counts for untracked and deleted files", async () => {
    const statusCtx = {
      client: {
        vcs: {
          status: async () => ({
            data: [
              { file: "new.ts", additions: 4, deletions: 0 },
              { file: "deleted.ts", additions: 0, deletions: 2 },
            ],
          }),
        },
      },
    } as unknown as Context
    const { runner } = fakeRunner([porcelain, "", ""])
    const status = await fetchStatus(statusCtx, runner, { directory: "/repo" }, "/repo")
    expect(status.statusByFile["new.ts"]).toEqual({ letter: "?", additions: 4, deletions: 0 })
    expect(status.statusByFile["deleted.ts"]).toEqual({ letter: "D", additions: 0, deletions: 2 })
  })

  test("a failing status command yields no changes", async () => {
    const { runner } = fakeRunner([{ exit: 128, output: "" }, "", ""])
    const status = await fetchStatus(ctx, runner, { directory: "/repo" }, "/repo")
    expect(status.changes).toEqual([])
    expect(status.statusByFile).toEqual({})
  })
})

describe("fetchTreeFiles", () => {
  test("splits NUL-separated paths and fails soft", async () => {
    const { runner, args } = fakeRunner(["a.ts\0b/c.ts\0"])
    expect(await fetchTreeFiles(runner, "/repo")).toEqual(["a.ts", "b/c.ts"])
    expect(args[0]).toBe("ls-files --cached --others --exclude-standard -z")

    const failed = fakeRunner([{ exit: 1, output: "" }])
    expect(await fetchTreeFiles(failed.runner, "/repo")).toEqual([])
  })
})

describe("fetchCommits", () => {
  test("parses log records and fails soft", async () => {
    const { runner, args } = fakeRunner([
      "abc\x1fa1b\x1ffix auth\x1f2 hours ago\x1e",
    ])
    expect(await fetchCommits(runner, "/repo")).toEqual([
      { sha: "abc", short: "a1b", message: "fix auth", when: "2 hours ago" },
    ])
    expect(args[0]).toContain("log -30")

    const failed = fakeRunner([{ exit: 128, output: "" }])
    expect(await fetchCommits(failed.runner, "/repo")).toEqual([])
  })
})

describe("fetchWorkingDiff", () => {
  test("staged scope uses --cached", async () => {
    const { runner, args } = fakeRunner(["patch"])
    await fetchWorkingDiff(ctx, runner, { directory: "/repo" }, "/repo", "a.ts", "staged", "main")
    expect(args[0]).toBe("diff --cached -U3 -- 'a.ts'")
  })

  test("working scope diffs against HEAD", async () => {
    const { runner, args } = fakeRunner(["patch"])
    await fetchWorkingDiff(ctx, runner, { directory: "/repo" }, "/repo", "a.ts", "working", "main")
    expect(args[0]).toBe("diff -U3 HEAD -- 'a.ts'")
  })

  test("unstaged scope diffs the working tree against the index", async () => {
    const { runner, args } = fakeRunner(["patch"])
    await fetchWorkingDiff(ctx, runner, { directory: "/repo" }, "/repo", "a.ts", "unstaged", "main")
    expect(args[0]).toBe("diff -U3 -- 'a.ts'")
  })

  test("branch scope prefers the client diff", async () => {
    const diffCtx = {
      client: {
        vcs: {
          diff: async () => ({
            location: {},
            data: [{ file: "a.ts", patch: "client patch" }],
          }),
        },
      },
    } as unknown as Context
    const { runner, args } = fakeRunner()
    expect(
      await fetchWorkingDiff(diffCtx, runner, { directory: "/repo" }, "/repo", "a.ts", "branch", "main"),
    ).toBe("client patch")
    expect(args).toEqual([])
  })

  test("branch scope falls back to committed + working diffs when the client fails", async () => {
    const failingCtx = {
      client: {
        vcs: {
          diff: async () => {
            throw new Error("offline")
          },
        },
      },
    } as unknown as Context
    const { runner, args } = fakeRunner(["committed", "working"])
    expect(
      await fetchWorkingDiff(failingCtx, runner, { directory: "/repo" }, "/repo", "a.ts", "branch", "main"),
    ).toBe("committed\nworking")
    expect(args[0]).toBe("diff -U3 'main'...HEAD -- 'a.ts'")
    expect(args[1]).toBe("diff -U3 HEAD -- 'a.ts'")
  })

  test("branch scope falls through to a plain HEAD diff when empty", async () => {
    const { runner, args } = fakeRunner(["", "", "head patch"])
    expect(
      await fetchWorkingDiff(ctx, runner, { directory: "/repo" }, "/repo", "a.ts", "branch", "main"),
    ).toBe("head patch")
    expect(args).toHaveLength(3)
    expect(args[2]).toBe("diff -U3 HEAD -- 'a.ts'")
  })

  test("a repo without HEAD composes cached + unstaged diffs", async () => {
    const { runner, args } = fakeRunner([{ exit: 1, output: "" }, "cached", "unstaged"])
    expect(
      await fetchWorkingDiff(ctx, runner, { directory: "/repo" }, "/repo", "a.ts", "working", "main"),
    ).toBe("cached\nunstaged")
    expect(args).toEqual([
      "diff -U3 HEAD -- 'a.ts'",
      "diff --cached -U3 -- 'a.ts'",
      "diff -U3 -- 'a.ts'",
    ])
  })

  test("an untracked file falls back to a no-index diff", async () => {
    const { runner, args } = fakeRunner(["", "untracked patch"])
    expect(
      await fetchWorkingDiff(ctx, runner, { directory: "/repo" }, "/repo", "a.ts", "working", "main"),
    ).toBe("untracked patch")
    expect(args[1]).toBe("diff --no-index -U3 -- /dev/null 'a.ts'")
  })
})

describe("fetchTags", () => {
  test("lists tags newest first", async () => {
    const { runner, args } = fakeRunner(["v2.0.0\nv1.0.0\n"])
    const tags = await fetchTags(runner, "/repo")
    expect(args[0]).toBe("tag --sort=-creatordate")
    expect(tags).toEqual(["v2.0.0", "v1.0.0"])
  })
})

describe("fetchFileContent", () => {
  test("working tree reads are byte-capped via head", async () => {
    const { runner, commands } = fakeRunner(["hello"])
    const content = await fetchFileContent(runner, "/repo root", "a b.ts")
    expect(commands[0]).toBe("head -c 262145 -- '/repo root/a b.ts'")
    expect(content.text).toBe("hello")
    expect(content.truncated).toBe(false)
  })

  test("rev reads use git show with a quoted rev:path", async () => {
    const { runner, commands } = fakeRunner(["body"])
    await fetchFileContent(runner, "/repo", "src/a.ts", "HEAD~1")
    expect(commands[0]).toBe("git -C '/repo' show 'HEAD~1:src/a.ts'")
  })

  test("index reads use git show with a quoted :path", async () => {
    const { runner, commands } = fakeRunner(["staged body"])
    await fetchFileContent(runner, "/repo", "src/a.ts", REV_INDEX)
    expect(commands[0]).toBe("git -C '/repo' show ':src/a.ts'")
  })

  test("content over the preview cap is truncated", async () => {
    const long = "x".repeat(MAX_PREVIEW_CHARS + 5)
    const { runner } = fakeRunner([long])
    const content = await fetchFileContent(runner, "/repo", "big.txt")
    expect(content.truncated).toBe(true)
    expect(content.text.length).toBe(MAX_PREVIEW_CHARS)
  })
})
