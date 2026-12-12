import { describe, expect, test } from "bun:test"
import type { Context } from "@opencode/plugin/tui/context"
import {
  fetchBranches,
  fetchFileContent,
  fetchIgnoredRoots,
  fetchRevDiff,
  fetchTags,
  fetchWorkingDiff,
} from "../src/git/commands"
import type { GitRunner, ShellResult } from "../src/git/runner"
import { MAX_PREVIEW_CHARS, REV_INDEX, REV_WORKING } from "../src/config"

function fakeRunner(outputs: string[] = []): { runner: GitRunner; args: string[]; commands: string[] } {
  const args: string[] = []
  const commands: string[] = []
  let call = 0
  const runner: GitRunner = {
    enqueue: async (op) => op(),
    run: async (command): Promise<ShellResult> => {
      commands.push(command)
      return { exit: 0, output: outputs[call++] ?? "" }
    },
    runGit: async (gitArgs): Promise<ShellResult> => {
      args.push(gitArgs)
      return { exit: 0, output: outputs[call++] ?? "" }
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
  test("fallback lists local and remote refs, skipping origin/HEAD", async () => {
    const { runner, args } = fakeRunner(["main\norigin/main\norigin/HEAD\n"])
    const branches = await fetchBranches(ctx, runner, { directory: "/repo" }, "/repo")
    expect(args[0]).toBe("branch -a --format=%(refname:short)")
    expect(branches).toEqual(["main", "origin/main"])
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

  test("content over the preview cap is truncated", async () => {
    const long = "x".repeat(MAX_PREVIEW_CHARS + 5)
    const { runner } = fakeRunner([long])
    const content = await fetchFileContent(runner, "/repo", "big.txt")
    expect(content.truncated).toBe(true)
    expect(content.text.length).toBe(MAX_PREVIEW_CHARS)
  })
})
