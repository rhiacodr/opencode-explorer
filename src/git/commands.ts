import type { Context } from "@opencode/plugin/tui/context"
import { BRANCHES_TO_FETCH, COMMITS_TO_FETCH, MAX_PREVIEW_CHARS, REV_INDEX, REV_WORKING } from "../config"
import {
  isSafeRelativePath,
  isValidRev,
  parseIgnoredPorcelain,
  parseLog,
  parseNumstatZ,
  parsePorcelainZ,
  shellQuote,
} from "../lib/parse"
import type { ChangeEntry, CommitInfo, FileDecoration, Scope } from "../types"
import type { GitRunner } from "./runner"

export interface VcsInfoSummary {
  current: string
  defaultBranch: string
}

export function assertRev(token: string): string {
  if (!isValidRev(token)) throw new Error(`Invalid revision: ${token}`)
  return token
}

export function assertPath(path: string): string {
  if (!isSafeRelativePath(path)) throw new Error(`Invalid path: ${path}`)
  return path
}

/** Resolve the git toplevel for the session location; undefined outside a repo. */
export async function resolveRoot(runner: GitRunner): Promise<string | undefined> {
  const result = await runner.runGit("rev-parse --show-toplevel", undefined)
  if (result.exit !== 0) return undefined
  const root = result.output.trim()
  return root.length > 0 ? root : undefined
}

export async function fetchVcsInfo(
  ctx: Context,
  runner: GitRunner,
  location: { directory: string },
  root: string | undefined,
): Promise<VcsInfoSummary> {
  try {
    const res = await ctx.client.vcs.get({ location })
    const branch = res.data.branch
    if (branch.current || branch.default) {
      return { current: branch.current ?? "", defaultBranch: branch.default ?? "" }
    }
  } catch {
    // Fall through to shell probes.
  }
  const current = await runner.runGit("rev-parse --abbrev-ref HEAD", root)
  let defaultBranch = ""
  const originHead = await runner.runGit("symbolic-ref --short refs/remotes/origin/HEAD", root)
  if (originHead.exit === 0) {
    defaultBranch = originHead.output.trim().replace(/^origin\//, "")
  }
  return {
    current: current.exit === 0 ? current.output.trim() : "",
    defaultBranch,
  }
}

export async function fetchBranches(
  ctx: Context,
  runner: GitRunner,
  location: { directory: string },
  root: string | undefined,
): Promise<string[]> {
  try {
    const res = await ctx.client.vcs.branch.list({ location, limit: BRANCHES_TO_FETCH })
    if (Array.isArray(res.data) && res.data.length > 0) return res.data
  } catch {
    // Fall through to git branch.
  }
  const result = await runner.runGit("branch -a --format=%(refname:short)", root)
  if (result.exit !== 0) return []
  return result.output
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && !line.endsWith("/HEAD"))
}

/** Recent tags, newest first (compare picker). */
export async function fetchTags(runner: GitRunner, root: string): Promise<string[]> {
  const result = await runner.runGit("tag --sort=-creatordate", root)
  if (result.exit !== 0) return []
  return result.output
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.length > 0)
}

export interface StatusResult {
  changes: ChangeEntry[]
  statusByFile: Record<string, FileDecoration>
}

/**
 * Working-copy status from `git status --porcelain=v1 -z`, with per-facet
 * counts from numstat (staged vs unstaged) and the client VCS status as the
 * count source for untracked files.
 */
export async function fetchStatus(
  ctx: Context,
  runner: GitRunner,
  location: { directory: string },
  root: string,
): Promise<StatusResult> {
  // `all` lists each untracked file instead of collapsing a new directory
  // into one opaque `dir/` row that cannot be diffed or edited sensibly.
  const porcelain = await runner.runGit(
    "status --porcelain=v1 -z --untracked-files=all",
    root,
  )
  const changes = porcelain.exit === 0 ? parsePorcelainZ(porcelain.output) : []

  const stagedCounts = parseNumstatZ(
    (await runner.runGit("diff --cached --numstat -z", root)).output,
  )
  const unstagedCounts = parseNumstatZ((await runner.runGit("diff --numstat -z", root)).output)

  const clientCounts = new Map<string, { additions: number; deletions: number }>()
  try {
    const res = await ctx.client.vcs.status({ location })
    for (const item of res.data) {
      clientCounts.set(item.file, { additions: item.additions, deletions: item.deletions })
    }
  } catch {
    // Counts stay at the numstat values (zero for untracked).
  }

  for (const entry of changes) {
    if (entry.group === "staged") {
      const counts = stagedCounts.get(entry.file)
      if (counts) {
        entry.additions = counts.additions
        entry.deletions = counts.deletions
      }
    } else if (entry.group === "unstaged") {
      const counts = unstagedCounts.get(entry.file)
      if (counts) {
        entry.additions = counts.additions
        entry.deletions = counts.deletions
      }
    } else {
      const counts = clientCounts.get(entry.file)
      if (counts) {
        entry.additions = counts.additions
        entry.deletions = counts.deletions
      }
    }
  }

  const statusByFile: Record<string, FileDecoration> = {}
  for (const entry of changes) {
    const existing = statusByFile[entry.file]
    if (existing) {
      existing.additions += entry.additions
      existing.deletions += entry.deletions
      continue
    }
    statusByFile[entry.file] = {
      letter: entry.group === "untracked" ? "?" : letterOfEntry(entry),
      additions: entry.additions,
      deletions: entry.deletions,
    }
  }
  // Deleted files have no unstaged facet counts; client counts already cover
  // them when available.
  for (const [file, counts] of clientCounts) {
    const decoration = statusByFile[file]
    if (decoration && decoration.additions === 0 && decoration.deletions === 0) {
      decoration.additions = counts.additions
      decoration.deletions = counts.deletions
    }
  }
  return { changes, statusByFile }
}

function letterOfEntry(entry: ChangeEntry): string {
  switch (entry.status) {
    case "added":
      return "A"
    case "deleted":
      return "D"
    case "renamed":
      return "R"
    default:
      return "M"
  }
}

/** All tracked + untracked (unignored) file paths, repo-relative. */
export async function fetchTreeFiles(runner: GitRunner, root: string): Promise<string[]> {
  const result = await runner.runGit("ls-files --cached --others --exclude-standard -z", root)
  if (result.exit !== 0) return []
  return result.output.split("\0").filter((path) => path.length > 0)
}

/** Ignored roots from `git status --ignored=matching` (dirs collapsed). */
export async function fetchIgnoredRoots(runner: GitRunner, root: string): Promise<string[]> {
  const result = await runner.runGit(
    "status --porcelain=v1 --ignored=matching --untracked-files=all -z",
    root,
  )
  if (result.exit !== 0) return []
  return parseIgnoredPorcelain(result.output)
}

export async function fetchCommits(runner: GitRunner, root: string): Promise<CommitInfo[]> {
  const result = await runner.runGit(
    `log -${COMMITS_TO_FETCH} --format=%H%x1f%h%x1f%s%x1f%cr%x1e`,
    root,
  )
  if (result.exit !== 0) return []
  return parseLog(result.output)
}

async function untrackedDiff(
  runner: GitRunner,
  root: string,
  file: string,
  reverse = false,
): Promise<string> {
  const quoted = shellQuote(file)
  const result = await runner.runGit(
    reverse
      ? `diff --no-index -U3 -- ${quoted} /dev/null`
      : `diff --no-index -U3 -- /dev/null ${quoted}`,
    root,
  )
  return result.output
}

/** Diff of one file for the Changes view, honoring the selected scope. */
export async function fetchWorkingDiff(
  ctx: Context,
  runner: GitRunner,
  location: { directory: string },
  root: string,
  file: string,
  scope: Scope,
  base: string,
): Promise<string> {
  assertPath(file)
  const quoted = shellQuote(file)
  if (scope === "staged") {
    return (await runner.runGit(`diff --cached -U3 -- ${quoted}`, root)).output
  }
  if (scope === "unstaged") {
    const result = await runner.runGit(`diff -U3 -- ${quoted}`, root)
    if (result.output.trim() !== "") return result.output
    return untrackedDiff(runner, root, file)
  }
  if (scope === "branch" && base) {
    try {
      const res = await ctx.client.vcs.diff({
        location,
        mode: "branch",
        base,
        context: 3,
        untracked: "files",
      })
      const found = res.data.find((item) => item.file === file)
      if (found) return found.patch
    } catch {
      // Fall through to shell composition.
    }
    const committed = (await runner.runGit(`diff -U3 ${shellQuote(assertRev(base))}...HEAD -- ${quoted}`, root)).output
    const working = (await runner.runGit(`diff -U3 HEAD -- ${quoted}`, root)).output
    const combined = [committed, working].filter((part) => part.trim() !== "").join("\n")
    if (combined) return combined
  }
  // Working tree vs HEAD (covers staged + unstaged). Repositories with no
  // commits yet have no HEAD: compose cached + unstaged + untracked instead.
  const head = await runner.runGit(`diff -U3 HEAD -- ${quoted}`, root)
  if (head.exit === 0 && head.output.trim() !== "") return head.output
  if (head.exit === 0) {
    const untracked = await untrackedDiff(runner, root, file)
    if (untracked.trim() !== "") return untracked
    return head.output
  }
  const cached = (await runner.runGit(`diff --cached -U3 -- ${quoted}`, root)).output
  const unstaged = (await runner.runGit(`diff -U3 -- ${quoted}`, root)).output
  const combined = [cached, unstaged].filter((part) => part.trim() !== "").join("\n")
  if (combined) return combined
  return untrackedDiff(runner, root, file)
}

/**
 * Diff of one file between two revision tokens. Tokens are `REV_WORKING`,
 * `REV_INDEX`, or a validated git rev. Callers normalize swapped
 * WORKING/INDEX pairs before invoking.
 */
export async function fetchRevDiff(
  runner: GitRunner,
  root: string,
  file: string,
  from: string,
  to: string,
  reverse = false,
): Promise<string> {
  assertPath(file)
  const quoted = shellQuote(file)
  const isRev = (token: string) => token !== REV_WORKING && token !== REV_INDEX
  const flag = reverse ? "-R " : ""

  if (isRev(from) && isRev(to)) {
    return (await runner.runGit(`diff ${flag}-U3 ${shellQuote(assertRev(from))} ${shellQuote(assertRev(to))} -- ${quoted}`, root)).output
  }
  if (isRev(from) && to === REV_WORKING) {
    const result = await runner.runGit(`diff ${flag}-U3 ${shellQuote(assertRev(from))} -- ${quoted}`, root)
    if (result.output.trim() !== "") return result.output
    return untrackedDiff(runner, root, file, reverse)
  }
  if (isRev(from) && to === REV_INDEX) {
    return (await runner.runGit(`diff --cached ${flag}-U3 ${shellQuote(assertRev(from))} -- ${quoted}`, root)).output
  }
  if (from === REV_INDEX && isRev(to)) {
    return (await runner.runGit(`diff --cached ${flag}-U3 ${shellQuote(assertRev(to))} -- ${quoted}`, root)).output
  }
  if (from === REV_INDEX && to === REV_WORKING) {
    const result = await runner.runGit(`diff ${flag}-U3 -- ${quoted}`, root)
    if (result.output.trim() !== "") return result.output
    return untrackedDiff(runner, root, file, reverse)
  }
  // WORKING involved in the `from` slot (or identical tokens): nothing to show.
  return ""
}

export interface FileContent {
  text: string
  /** True when the content had to be truncated to the preview budget. */
  truncated: boolean
}

/** Read a repo-relative file at a revision token (default: working tree). */
export async function fetchFileContent(
  runner: GitRunner,
  root: string,
  file: string,
  revToken: string = REV_WORKING,
): Promise<FileContent> {
  assertPath(file)
  let command: string
  if (revToken === REV_WORKING) {
    command = `head -c ${MAX_PREVIEW_CHARS + 1} -- ${shellQuote(`${root}/${file}`)}`
  } else if (revToken === REV_INDEX) {
    command = `git -C ${shellQuote(root)} show ${shellQuote(`:${file}`)}`
  } else {
    command = `git -C ${shellQuote(root)} show ${shellQuote(`${assertRev(revToken)}:${file}`)}`
  }
  const result = await runner.run(command)
  const truncated = result.output.length > MAX_PREVIEW_CHARS
  return {
    text: truncated ? result.output.slice(0, MAX_PREVIEW_CHARS) : result.output,
    truncated,
  }
}
