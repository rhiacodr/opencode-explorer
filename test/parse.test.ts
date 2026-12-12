import { describe, expect, test } from "bun:test"
import {
  buildTree,
  changeListRows,
  diffStats,
  filterChangeEntries,
  findMatchIndices,
  flattenLazy,
  flattenTree,
  hunkRowIndices,
  isBinaryPath,
  isSafeRelativePath,
  isValidRev,
  makeIgnoredChecker,
  parseDiffPatch,
  parseIgnoredPorcelain,
  parseLog,
  parseNumstatZ,
  parsePorcelainZ,
  resolveWithinRoot,
  shellQuote,
  splitPairs,
  stepMatch,
  syntaxFiletype,
} from "../src/lib/parse"
import type { FsEntry } from "../src/types"

describe("shellQuote", () => {
  test("wraps plain values", () => {
    expect(shellQuote("foo bar.ts")).toBe("'foo bar.ts'")
  })
  test("escapes embedded single quotes", () => {
    expect(shellQuote("it's.ts")).toBe("'it'\\''s.ts'")
  })
})

describe("isValidRev", () => {
  test("accepts refs, branches, shas, and HEAD suffixes", () => {
    for (const rev of ["HEAD", "HEAD~3", "main", "feature/x-1.2", "a1b2c3d", "v1.2.3", "origin/main"]) {
      expect(isValidRev(rev)).toBe(true)
    }
  })
  test("rejects ranges, flags, spaces, and shell metacharacters", () => {
    for (const rev of ["", "-rf", "a..b", "a b", "a;b", "a|cat", "$(id)", "a`id`", "a\\b"]) {
      expect(isValidRev(rev)).toBe(false)
    }
  })
})

describe("isSafeRelativePath", () => {
  test("accepts ordinary repo paths", () => {
    expect(isSafeRelativePath("src/tui.tsx")).toBe(true)
    expect(isSafeRelativePath("file with spaces.ts")).toBe(true)
  })
  test("rejects absolute and traversing paths", () => {
    expect(isSafeRelativePath("/etc/passwd")).toBe(false)
    expect(isSafeRelativePath("../outside.ts")).toBe(false)
    expect(isSafeRelativePath("src/../../outside.ts")).toBe(false)
  })
})

describe("resolveWithinRoot", () => {
  test("joins safe paths and rejects escapes", () => {
    expect(resolveWithinRoot("/repo/", "src/a.ts")).toBe("/repo/src/a.ts")
    expect(resolveWithinRoot("/repo", "a.ts")).toBe("/repo/a.ts")
    expect(resolveWithinRoot("/repo", "../secret.ts")).toBeNull()
    expect(resolveWithinRoot("/repo", "/etc/passwd")).toBeNull()
    expect(resolveWithinRoot("", "a.ts")).toBeNull()
  })
})

describe("parsePorcelainZ", () => {
  test("splits staged, unstaged, untracked, and rename facets", () => {
    const output = [
      "M  staged.ts",
      "MM both.ts",
      "?? new.ts",
      "R  renamed.ts",
      "orig.ts",
      " D deleted.ts",
      "",
    ].join("\0")
    const entries = parsePorcelainZ(output)
    expect(entries).toEqual([
      { file: "staged.ts", origFile: undefined, status: "modified", group: "staged", additions: 0, deletions: 0 },
      { file: "both.ts", origFile: undefined, status: "modified", group: "staged", additions: 0, deletions: 0 },
      { file: "both.ts", origFile: undefined, status: "modified", group: "unstaged", additions: 0, deletions: 0 },
      { file: "new.ts", origFile: undefined, status: "added", group: "untracked", additions: 0, deletions: 0 },
      { file: "renamed.ts", origFile: "orig.ts", status: "renamed", group: "staged", additions: 0, deletions: 0 },
      { file: "deleted.ts", origFile: undefined, status: "deleted", group: "unstaged", additions: 0, deletions: 0 },
    ])
  })

  test("copy records keep the origin path", () => {
    const entries = parsePorcelainZ(["C  copied.ts", "orig.ts", ""].join("\0"))
    expect(entries).toEqual([
      {
        file: "copied.ts",
        origFile: "orig.ts",
        status: "renamed",
        group: "staged",
        additions: 0,
        deletions: 0,
      },
    ])
  })
})

describe("parseNumstatZ", () => {
  test("parses counts, binary dashes, and rename records", () => {
    const output = "3\t1\tfoo.ts\0-\t-\timg.png\0" + "2\t0\t\0old.ts\0new.ts\0"
    const counts = parseNumstatZ(output)
    expect(counts.get("foo.ts")).toEqual({ additions: 3, deletions: 1 })
    expect(counts.get("img.png")).toEqual({ additions: 0, deletions: 0 })
    expect(counts.get("new.ts")).toEqual({ additions: 2, deletions: 0 })
  })
})

describe("parseLog", () => {
  test("parses unit-separator records", () => {
    const output = "abc123\x1fa1b2c3\x1ffix auth\x1f2 hours ago\x1e\ndef456\x1f9f31e0\x1fadd diff\x1fyesterday\x1e"
    expect(parseLog(output)).toEqual([
      { sha: "abc123", short: "a1b2c3", message: "fix auth", when: "2 hours ago" },
      { sha: "def456", short: "9f31e0", message: "add diff", when: "yesterday" },
    ])
  })
})

describe("parseDiffPatch", () => {
  const patch = [
    "diff --git a/a.ts b/a.ts",
    "--- a/a.ts",
    "+++ b/a.ts",
    "@@ -1,3 +1,4 @@ export const x = 1",
    " const a = 1",
    "-const b = 2",
    "+const b = 3",
    "+const c = 4",
    " const d = 5",
    "",
  ].join("\n")

  test("tracks kinds and both line numbers, skipping file headers", () => {
    const rows = parseDiffPatch(patch)
    expect(rows.map((r) => r.kind)).toEqual(["hunk", "context", "del", "add", "add", "context"])
    expect(rows[1]).toMatchObject({ oldLine: 1, newLine: 1, text: "const a = 1" })
    expect(rows[2]).toMatchObject({ oldLine: 2, text: "const b = 2" })
    expect(rows[3]).toMatchObject({ newLine: 2, text: "const b = 3" })
    expect(rows[4]).toMatchObject({ newLine: 3, text: "const c = 4" })
    expect(rows[5]).toMatchObject({ oldLine: 3, newLine: 4 })
  })

  test("finds hunk rows", () => {
    expect(hunkRowIndices(parseDiffPatch(patch))).toEqual([0])
  })

  test("diffStats counts added and removed rows", () => {
    expect(diffStats(parseDiffPatch(patch))).toEqual({ additions: 2, deletions: 1 })
    expect(diffStats([])).toEqual({ additions: 0, deletions: 0 })
  })

  test("diffStats spans multiple hunks", () => {
    const multi = ["@@ -1 +1 @@", "-a", "+b", "@@ -10,2 +10,3 @@", "-c", "+d", "+e"].join("\n")
    expect(diffStats(parseDiffPatch(multi))).toEqual({ additions: 3, deletions: 2 })
  })

  test("splitPairs zips deletions with following additions", () => {
    const pairs = splitPairs(parseDiffPatch(patch))
    expect(pairs).toHaveLength(5)
    expect(pairs[0].left?.kind).toBe("hunk")
    expect(pairs[2].left?.kind).toBe("del")
    expect(pairs[2].right?.kind).toBe("add")
    expect(pairs[3].left).toBeUndefined()
    expect(pairs[3].right?.text).toBe("const c = 4")
    expect(pairs[4].left?.kind).toBe("context")
    expect(pairs[4].right?.kind).toBe("context")
  })
})

describe("buildTree + flattenTree", () => {
  const files = ["src/tui.tsx", "src/components/List.tsx", "src/components/Panel.tsx", "README.md", "test/a.test.ts"]
  const tree = buildTree(files, {
    "src/tui.tsx": { letter: "M", additions: 3, deletions: 1 },
    "src/components/Panel.tsx": { letter: "A", additions: 9, deletions: 0 },
  })

  test("sorts directories first and rolls up changed counts", () => {
    expect(tree.map((n) => n.name)).toEqual(["src", "test", "README.md"])
    const src = tree[0]
    expect(src.changedCount).toBe(2)
    expect(src.children.map((n) => n.name)).toEqual(["components", "tui.tsx"])
  })

  test("collapsed folders hide children", () => {
    const rows = flattenTree(tree, {}, "")
    expect(rows.map((r) => r.path)).toEqual(["src", "test", "README.md"])
  })

  test("expanded folders show children at depth", () => {
    const rows = flattenTree(tree, { src: true, "src/components": true }, "")
    expect(rows.map((r) => r.path)).toEqual([
      "src",
      "src/components",
      "src/components/List.tsx",
      "src/components/Panel.tsx",
      "src/tui.tsx",
      "test",
      "README.md",
    ])
    expect(rows[1].depth).toBe(1)
  })

  test("filter shows only matching branches, expanded", () => {
    const rows = flattenTree(tree, {}, "panel")
    expect(rows.map((r) => r.path)).toEqual(["src", "src/components", "src/components/Panel.tsx"])
  })

  test("a filter with no matches yields no rows", () => {
    expect(flattenTree(tree, {}, "no-such-file")).toEqual([])
  })
})

describe("changeListRows", () => {
  test("groups staged, unstaged, untracked and skips empty groups", () => {
    const rows = changeListRows([
      { file: "b.ts", status: "modified", group: "unstaged", additions: 1, deletions: 2 },
      { file: "a.ts", status: "added", group: "staged", additions: 5, deletions: 0 },
      { file: "c.ts", status: "added", group: "untracked", additions: 3, deletions: 0 },
    ])
    expect(rows.map((r) => r.kind)).toEqual(["header", "entry", "header", "entry", "header", "entry"])
    const keys = rows.filter((r) => r.kind === "entry").map((r) => (r.kind === "entry" ? r.key : ""))
    expect(keys).toEqual(["staged:a.ts", "unstaged:b.ts", "untracked:c.ts"])
  })

  test("a file with staged and unstaged facets appears in both groups", () => {
    const rows = changeListRows([
      { file: "a.ts", status: "modified", group: "staged", additions: 1, deletions: 0 },
      { file: "a.ts", status: "modified", group: "unstaged", additions: 2, deletions: 1 },
    ])
    const keys = rows
      .filter((row) => row.kind === "entry")
      .map((row) => (row.kind === "entry" ? row.key : ""))
    expect(keys).toEqual(["staged:a.ts", "unstaged:a.ts"])
  })

  test("collapsed groups keep their header but hide entries", () => {
    const rows = changeListRows(
      [
        { file: "b.ts", status: "modified", group: "unstaged", additions: 1, deletions: 2 },
        { file: "a.ts", status: "added", group: "staged", additions: 5, deletions: 0 },
      ],
      { unstaged: true },
    )
    expect(rows.map((r) => r.kind)).toEqual(["header", "entry", "header"])
    expect(rows[2]).toMatchObject({ kind: "header", group: "unstaged", collapsed: true })
    expect(rows.some((r) => r.kind === "entry" && r.entry.file === "b.ts")).toBe(false)
  })
})

describe("filterChangeEntries", () => {
  const entries = [
    { file: "src/a.ts", origFile: "src/old-a.ts", status: "renamed" as const, group: "staged" as const, additions: 1, deletions: 0 },
    { file: "README.md", status: "modified" as const, group: "unstaged" as const, additions: 2, deletions: 1 },
  ]

  test("matches the current and original path case-insensitively", () => {
    expect(filterChangeEntries(entries, "OLD-A").map((e) => e.file)).toEqual(["src/a.ts"])
    expect(filterChangeEntries(entries, "readme").map((e) => e.file)).toEqual(["README.md"])
  })

  test("an empty filter keeps everything", () => {
    expect(filterChangeEntries(entries, "  ")).toEqual(entries)
  })
})

describe("find helpers", () => {
  test("findMatchIndices is case-insensitive and skips non-matches", () => {
    const lines = ["const a = 1", "// Foo bar", "foo()", "bar()"]
    expect(findMatchIndices(lines, "foo")).toEqual([1, 2])
    expect(findMatchIndices(lines, "")).toEqual([])
  })

  test("stepMatch walks matches with wrapping", () => {
    const matches = [2, 5, 9]
    expect(stepMatch(matches, -1, 1)).toBe(2)
    expect(stepMatch(matches, -1, -1)).toBe(9)
    expect(stepMatch(matches, 5, 1)).toBe(9)
    expect(stepMatch(matches, 9, 1)).toBe(2)
    expect(stepMatch(matches, 2, -1)).toBe(9)
    expect(stepMatch(matches, 4, 1)).toBe(5)
    expect(stepMatch(matches, 4, -1)).toBe(2)
    expect(stepMatch([], 0, 1)).toBeUndefined()
  })
})

describe("parseIgnoredPorcelain + makeIgnoredChecker", () => {
  test("collects !! roots and strips trailing slashes", () => {
    const output = "!! node_modules/\0!! .env\0 M a.ts\0!! dist/build/\0"
    expect(parseIgnoredPorcelain(output)).toEqual(["node_modules", ".env", "dist/build"])
  })

  test("prefix matching covers contents of ignored roots", () => {
    const isIgnored = makeIgnoredChecker(["node_modules", "dist/build"])
    expect(isIgnored("node_modules/pkg/index.js")).toBe(true)
    expect(isIgnored("dist/build/x.js")).toBe(true)
    expect(isIgnored("dist/other.js")).toBe(false)
    expect(isIgnored("src/a.ts")).toBe(false)
  })
})

describe("flattenLazy", () => {
  const entry = (path: string, kind: "file" | "dir"): FsEntry => ({
    name: path.split("/").pop() ?? path,
    path,
    kind,
  })
  const children: Record<string, FsEntry[]> = {
    "": [entry("src", "dir"), entry("node_modules", "dir"), entry(".env", "file"), entry("README.md", "file")],
    src: [entry("src/components", "dir"), entry("src/a.ts", "file"), entry("src/empty", "dir")],
    "src/components": [entry("src/components/Panel.tsx", "file"), entry("src/components/Button.tsx", "file")],
    "src/empty": [],
    node_modules: [entry("node_modules/pkg", "dir")],
    "node_modules/pkg": [entry("node_modules/pkg/index.js", "file")],
  }
  const baseOpts = {
    showIgnored: true,
    showHidden: true,
    changedOnly: false,
    ignoredRoots: ["node_modules", ".env"],
    changedFiles: new Set(["src/a.ts", "src/components/Panel.tsx", "src/old.ts"]),
    deletedFiles: ["src/old.ts"],
  }
  const expanded = { src: true, "src/components": true, "src/empty": true }

  test("injects deleted ghosts, flags ignored, and marks empty dirs", () => {
    const rows = flattenLazy(children, expanded, baseOpts)
    const srcRows = rows.filter((r) => r.path.startsWith("src"))
    expect(srcRows.map((r) => r.path)).toEqual([
      "src",
      "src/components",
      "src/components/Button.tsx",
      "src/components/Panel.tsx",
      "src/empty",
      "src/empty/",
      "src/a.ts",
      "src/old.ts",
    ])
    expect(srcRows.find((r) => r.path === "src/old.ts")?.kind).toBe("ghost")
    expect(srcRows.find((r) => r.path === "src/")?.kind).toBeUndefined()
    expect(srcRows.find((r) => r.kind === "empty")).toMatchObject({ path: "src/empty/", name: "(empty)" })
    expect(rows.find((r) => r.path === "src")?.changedCount).toBe(3)
    expect(rows.find((r) => r.path === "node_modules")?.ignored).toBe(true)
    expect(rows.find((r) => r.path === ".env")?.ignored).toBe(true)
    expect(rows.find((r) => r.path === "README.md")?.ignored).toBe(false)
  })

  test("changed-only prunes clean branches, ignored, and empty dirs", () => {
    const rows = flattenLazy(children, expanded, { ...baseOpts, changedOnly: true })
    expect(rows.map((r) => r.path)).toEqual([
      "src",
      "src/components",
      "src/components/Panel.tsx",
      "src/a.ts",
      "src/old.ts",
    ])
  })

  test("showIgnored/showHidden prune their entries", () => {
    const noIgnored = flattenLazy(children, expanded, { ...baseOpts, showIgnored: false })
    expect(noIgnored.some((r) => r.path.startsWith("node_modules") || r.path === ".env")).toBe(false)
    const noHidden = flattenLazy(children, expanded, { ...baseOpts, showHidden: false })
    expect(noHidden.some((r) => r.name.startsWith("."))).toBe(false)
    expect(noHidden.some((r) => r.path === "node_modules")).toBe(true)
  })
})

describe("helpers", () => {
  test("syntaxFiletype and isBinaryPath", () => {
    expect(syntaxFiletype("src/tui.tsx")).toBe("tsx")
    expect(syntaxFiletype("Dockerfile")).toBe("dockerfile")
    expect(syntaxFiletype("LICENSE")).toBeUndefined()
    expect(isBinaryPath("img/logo.PNG")).toBe(true)
    expect(isBinaryPath("src/index.ts")).toBe(false)
  })
})
