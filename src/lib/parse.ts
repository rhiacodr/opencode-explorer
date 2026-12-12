import type {
  ChangeEntry,
  ChangeStatus,
  CommitInfo,
  DiffRow,
  ExplorerRow,
  FileDecoration,
  FsEntry,
  GitGroup,
  SplitPair,
  TreeNode,
  TreeRow,
} from "../types"

/** POSIX single-quote a string for safe inclusion in a shell command. */
export function shellQuote(value: string): string {
  return `'${value.replace(/'/g, `'\\''`)}'`
}

/**
 * A revision token is a branch/tag name, a hex sha, or HEAD with optional
 * `~N`/`^N` suffixes. Ranges (`a..b`), leading dashes (flag injection),
 * whitespace, and shell metacharacters are rejected; callers additionally
 * shell-quote every token.
 */
export function isValidRev(rev: string): boolean {
  if (rev.length === 0 || rev.length > 200) return false
  if (rev.includes("..") || rev.includes("//") || rev.includes("\\")) return false
  if (rev.startsWith("-") || rev.endsWith("/") || rev.endsWith(".")) return false
  return /^[A-Za-z0-9][A-Za-z0-9._\/~^+-]*$/.test(rev)
}

/** Join a repo-relative path under a root, or null if it escapes the root. */
export function resolveWithinRoot(root: string, relative: string): string | null {
  if (!isSafeRelativePath(relative)) return null
  const cleanRoot = root.replace(/\/+$/, "")
  if (!cleanRoot) return null
  return `${cleanRoot}/${relative}`
}

/** A repo-relative path: no absolute paths, no traversal above the root. */
export function isSafeRelativePath(path: string): boolean {
  if (path.length === 0 || path.includes("\0")) return false
  if (path.startsWith("/") || /^[A-Za-z]:/.test(path)) return false
  return !path.split("/").some((segment) => segment === "..")
}

function statusOf(letter: string): ChangeStatus {
  switch (letter) {
    case "A":
      return "added"
    case "D":
      return "deleted"
    case "R":
    case "C":
      return "renamed"
    default:
      return "modified"
  }
}

function letterOf(status: ChangeStatus): string {
  switch (status) {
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

/**
 * Parse `git status --porcelain=v1 -z` output into per-facet change entries.
 * In `-z` mode a rename/copy record is `XY new\0orig\0`: the destination path
 * comes first and the origin path follows as its own NUL-separated field.
 */
export function parsePorcelainZ(output: string): ChangeEntry[] {
  const fields = output.split("\0").filter((field) => field.length > 0)
  const entries: ChangeEntry[] = []
  for (let i = 0; i < fields.length; i++) {
    const record = fields[i]
    if (record.length < 4) continue
    const x = record[0]
    const y = record[1]
    const file = record.slice(3)
    let origFile: string | undefined
    if (x === "R" || x === "C" || y === "R" || y === "C") {
      origFile = fields[i + 1]
      i++
    }
    const push = (group: GitGroup, letter: string) => {
      if (letter === " " || letter === "?") return
      const status = statusOf(letter)
      entries.push({
        file,
        origFile,
        status,
        group,
        additions: 0,
        deletions: 0,
      })
    }
    if (x === "?" && y === "?") {
      entries.push({ file, status: "added", group: "untracked", additions: 0, deletions: 0 })
      continue
    }
    push("staged", x)
    push("unstaged", y)
  }
  return entries
}

/**
 * Parse `git diff --numstat -z` output into per-file counts. Rename records
 * are two fields: an `add<TAB>del<TAB>` header followed by origin and
 * destination paths.
 */
export function parseNumstatZ(output: string): Map<string, { additions: number; deletions: number }> {
  const counts = new Map<string, { additions: number; deletions: number }>()
  const fields = output.split("\0")
  for (let i = 0; i < fields.length; i++) {
    const field = fields[i]
    if (!field) continue
    const parts = field.split("\t")
    if (parts.length < 2) continue
    const additions = parts[0] === "-" ? 0 : Number.parseInt(parts[0], 10) || 0
    const deletions = parts[1] === "-" ? 0 : Number.parseInt(parts[1], 10) || 0
    if (parts.length >= 3 && parts[2] !== "") {
      counts.set(parts.slice(2).join("\t"), { additions, deletions })
    } else {
      // Rename/copy: next two fields are origin and destination.
      const destination = fields[i + 2] ?? ""
      i += 2
      if (destination) counts.set(destination, { additions, deletions })
    }
  }
  return counts
}

/** Parse `git log --format=%H%x1f%h%x1f%s%x1f%cr%x1e` output. */
export function parseLog(output: string): CommitInfo[] {
  const commits: CommitInfo[] = []
  for (const record of output.split("\x1e")) {
    const trimmed = record.replace(/^\n+/, "")
    if (!trimmed.trim()) continue
    const [sha = "", short = "", message = "", when = ""] = trimmed.split("\x1f")
    if (sha) commits.push({ sha, short: short || sha.slice(0, 7), message, when })
  }
  return commits
}

const HUNK_HEADER = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@(.*)$/

/** Parse a unified-diff patch for a single file into display rows. */
export function parseDiffPatch(patch: string): DiffRow[] {
  const rows: DiffRow[] = []
  let oldLine = 0
  let newLine = 0
  let inHunks = false
  const lines = patch.split("\n")
  // The patch's final newline would otherwise become a phantom context row.
  if (patch.endsWith("\n")) lines.pop()
  for (const line of lines) {
    const hunk = HUNK_HEADER.exec(line)
    if (hunk) {
      inHunks = true
      oldLine = Number.parseInt(hunk[1], 10)
      newLine = Number.parseInt(hunk[2], 10)
      rows.push({ kind: "hunk", text: line })
      continue
    }
    if (!inHunks) continue
    if (line.startsWith("+")) {
      rows.push({ kind: "add", text: line.slice(1), newLine: newLine++ })
    } else if (line.startsWith("-")) {
      rows.push({ kind: "del", text: line.slice(1), oldLine: oldLine++ })
    } else if (line.startsWith("\\")) {
      rows.push({ kind: "context", text: line })
    } else if (line === "") {
      // A trailing empty line from the patch's final newline, or a context
      // line whose single leading space was trimmed by transport.
      rows.push({ kind: "context", text: "", oldLine: oldLine++, newLine: newLine++ })
    } else {
      rows.push({
        kind: "context",
        text: line.startsWith(" ") ? line.slice(1) : line,
        oldLine: oldLine++,
        newLine: newLine++,
      })
    }
  }
  return rows
}

/**
 * Pair unified rows into side-by-side rows: consecutive deletions pair with
 * the additions that follow them (zip); leftovers get an empty counterpart.
 */
export function splitPairs(rows: readonly DiffRow[]): SplitPair[] {
  const pairs: SplitPair[] = []
  let pendingDels: DiffRow[] = []
  const flushDels = (adds: DiffRow[]) => {
    const count = Math.max(pendingDels.length, adds.length)
    for (let i = 0; i < count; i++) {
      pairs.push({ left: pendingDels[i], right: adds[i] })
    }
    pendingDels = []
  }
  for (const row of rows) {
    if (row.kind === "del") {
      pendingDels.push(row)
      continue
    }
    if (row.kind === "add") {
      flushDels([row])
      continue
    }
    flushDels([])
    pairs.push({ left: row, right: row })
  }
  flushDels([])
  return pairs
}

/** Added/removed line counts for a parsed patch (header totals). */
export function diffStats(rows: readonly DiffRow[]): { additions: number; deletions: number } {
  let additions = 0
  let deletions = 0
  for (const row of rows) {
    if (row.kind === "add") additions++
    else if (row.kind === "del") deletions++
  }
  return { additions, deletions }
}

/** Indices of hunk-header rows, for next/previous-hunk navigation. */
export function hunkRowIndices(rows: readonly DiffRow[]): number[] {
  const indices: number[] = []
  rows.forEach((row, index) => {
    if (row.kind === "hunk") indices.push(index)
  })
  return indices
}

function newNode(name: string, path: string, kind: "file" | "dir"): TreeNode {
  return { name, path, kind, children: [], changedCount: 0 }
}

/** Build a directory tree from repo-relative file paths (dirs first). */
export function buildTree(
  files: readonly string[],
  statusByFile: Readonly<Record<string, FileDecoration>>,
): TreeNode[] {
  const root: TreeNode = newNode("", "", "dir")
  for (const file of files) {
    const segments = file.split("/").filter((s) => s.length > 0)
    let parent = root
    for (let depth = 0; depth < segments.length - 1; depth++) {
      const segmentPath = segments.slice(0, depth + 1).join("/")
      let dir = parent.children.find((c) => c.name === segments[depth] && c.kind === "dir")
      if (!dir) {
        dir = newNode(segments[depth], segmentPath, "dir")
        parent.children.push(dir)
      }
      parent = dir
    }
    const name = segments[segments.length - 1]
    if (name && !parent.children.some((c) => c.name === name && c.kind === "file")) {
      parent.children.push(newNode(name, file, "file"))
    }
  }
  const sortChildren = (node: TreeNode): number => {
    let changed = node.kind === "file" && statusByFile[node.path] ? 1 : 0
    for (const child of node.children) changed += sortChildren(child)
    node.changedCount = node.kind === "dir" ? changed : 0
    node.children.sort((a, b) => {
      if (a.kind !== b.kind) return a.kind === "dir" ? -1 : 1
      return a.name.localeCompare(b.name)
    })
    return changed
  }
  sortChildren(root)
  return root.children
}

/**
 * Flatten a tree for display. With no filter, folders follow `expanded`;
 * with a filter, only matching files (and their ancestor folders, always
 * expanded) are shown.
 */
export function flattenTree(
  nodes: readonly TreeNode[],
  expanded: Readonly<Record<string, boolean>>,
  filter: string,
): TreeRow[] {
  const needle = filter.trim().toLowerCase()
  const rows: TreeRow[] = []
  const walk = (list: readonly TreeNode[], depth: number) => {
    for (const node of list) {
      if (node.kind === "dir") {
        const hasMatch =
          needle.length === 0 ||
          node.children.some((child) => subtreeMatches(child, needle))
        if (!hasMatch) continue
        const isExpanded = needle.length > 0 ? true : expanded[node.path] === true
        rows.push({
          path: node.path,
          name: node.name,
          depth,
          kind: "dir",
          expanded: isExpanded,
          changedCount: node.changedCount,
        })
        if (isExpanded) walk(node.children, depth + 1)
      } else {
        if (needle.length > 0 && !node.path.toLowerCase().includes(needle)) continue
        rows.push({
          path: node.path,
          name: node.name,
          depth,
          kind: "file",
          expanded: false,
          changedCount: 0,
        })
      }
    }
  }
  walk(nodes, 0)
  return rows
}

function subtreeMatches(node: TreeNode, needle: string): boolean {
  if (node.kind === "file") return node.path.toLowerCase().includes(needle)
  return node.children.some((child) => subtreeMatches(child, needle))
}

export type ChangeListRow =
  | { kind: "header"; group: GitGroup; count: number; collapsed: boolean }
  | { kind: "entry"; entry: ChangeEntry; key: string }

const GROUP_ORDER: GitGroup[] = ["staged", "unstaged", "untracked"]
const GROUP_TITLES: Record<GitGroup, string> = {
  staged: "Staged changes",
  unstaged: "Changes",
  untracked: "Untracked",
}

/** Flatten grouped change entries for the Changes list (non-empty groups). */
export function changeListRows(
  changes: readonly ChangeEntry[],
  collapsed: Readonly<Record<string, boolean>> = {},
): ChangeListRow[] {
  const rows: ChangeListRow[] = []
  for (const group of GROUP_ORDER) {
    const entries = changes.filter((e) => e.group === group)
    if (entries.length === 0) continue
    const isCollapsed = collapsed[group] === true
    rows.push({ kind: "header", group, count: entries.length, collapsed: isCollapsed })
    if (isCollapsed) continue
    for (const entry of entries) {
      rows.push({ kind: "entry", entry, key: `${group}:${entry.file}` })
    }
  }
  return rows
}

/** Filter change entries by a case-insensitive path substring. */
export function filterChangeEntries(
  changes: readonly ChangeEntry[],
  filter: string,
): ChangeEntry[] {
  const needle = filter.trim().toLowerCase()
  if (!needle) return [...changes]
  return changes.filter(
    (entry) =>
      entry.file.toLowerCase().includes(needle) ||
      (entry.origFile?.toLowerCase().includes(needle) ?? false),
  )
}

/** Line indices containing `query` (case-insensitive), for find-in-file. */
export function findMatchIndices(lines: readonly string[], query: string): number[] {
  const needle = query.trim().toLowerCase()
  if (!needle) return []
  const matches: number[] = []
  lines.forEach((line, index) => {
    if (line.toLowerCase().includes(needle)) matches.push(index)
  })
  return matches
}

/** Next match index in a direction, wrapping at both ends. */
export function stepMatch(
  matches: readonly number[],
  current: number,
  dir: 1 | -1,
): number | undefined {
  if (matches.length === 0) return undefined
  if (current < 0) return dir === 1 ? matches[0] : matches[matches.length - 1]
  const at = matches.indexOf(current)
  if (at < 0) {
    const after = matches.find((value) => value > current)
    if (dir === 1) return after ?? matches[0]
    return matches.filter((value) => value < current).pop() ?? matches[matches.length - 1]
  }
  return matches[(at + dir + matches.length) % matches.length]
}

export function groupTitle(group: GitGroup): string {
  return GROUP_TITLES[group]
}

export function statusLetter(status: ChangeStatus): string {
  return letterOf(status)
}

const BINARY_EXTENSIONS = new Set([
  "png", "jpg", "jpeg", "gif", "webp", "bmp", "ico", "icns", "svgz",
  "pdf", "zip", "tar", "gz", "bz2", "xz", "7z", "rar", "dmg", "iso",
  "exe", "dll", "so", "dylib", "bin", "class", "jar", "war", "wasm",
  "mp3", "mp4", "mov", "avi", "mkv", "wav", "flac", "ogg",
  "woff", "woff2", "ttf", "otf", "eot",
  "lockb",
])

export function isBinaryPath(path: string): boolean {
  const dot = path.lastIndexOf(".")
  if (dot < 0) return false
  return BINARY_EXTENSIONS.has(path.slice(dot + 1).toLowerCase())
}

const SYNTAX_BY_EXTENSION: Record<string, string> = {
  ts: "typescript", mts: "typescript", cts: "typescript", tsx: "tsx",
  js: "javascript", mjs: "javascript", cjs: "javascript", jsx: "jsx",
  json: "json", jsonc: "json",
  md: "markdown", markdown: "markdown",
  py: "python", rb: "ruby", rs: "rust", go: "go",
  java: "java", kt: "kotlin", kts: "kotlin",
  c: "c", h: "c", cpp: "cpp", cc: "cpp", hpp: "cpp", cs: "csharp",
  swift: "swift", php: "php", lua: "lua", sql: "sql",
  sh: "bash", bash: "bash", zsh: "bash",
  yaml: "yaml", yml: "yaml", toml: "toml", ini: "ini",
  html: "html", htm: "html", xml: "xml", css: "css", scss: "scss", less: "less",
  vue: "vue", svelte: "svelte", diff: "diff", patch: "diff",
}

export function syntaxFiletype(path: string): string | undefined {
  const base = path.split("/").pop()?.toLowerCase() ?? ""
  if (base === "dockerfile") return "dockerfile"
  if (base === "makefile") return "makefile"
  const dot = base.lastIndexOf(".")
  if (dot < 0) return undefined
  return SYNTAX_BY_EXTENSION[base.slice(dot + 1)]
}

/**
 * Parse ignored entries from `git status --porcelain=v1 -z --ignored=matching`.
 * Records look like `!! path` (directories collapsed by `matching` end in `/`).
 */
export function parseIgnoredPorcelain(output: string): string[] {
  const roots: string[] = []
  for (const record of output.split("\0")) {
    if (!record.startsWith("!! ")) continue
    const path = record.slice(3).replace(/\/$/, "")
    if (path) roots.push(path)
  }
  return roots
}

/** Predicate: is a repo-relative path at/under any ignored root? */
export function makeIgnoredChecker(ignoredRoots: readonly string[]): (path: string) => boolean {
  const roots = new Set(ignoredRoots)
  return (path: string) => {
    let current = path
    for (;;) {
      if (roots.has(current)) return true
      const slash = current.lastIndexOf("/")
      if (slash < 0) return false
      current = current.slice(0, slash)
    }
  }
}

/** Unique files with a deleted facet (ghost-row candidates in Explorer). */
export function deletedGhostFiles(changes: readonly ChangeEntry[]): string[] {
  const files = new Set<string>()
  for (const entry of changes) {
    if (entry.status === "deleted") files.add(entry.file)
  }
  return [...files]
}

export interface FlattenLazyOptions {
  showIgnored: boolean
  showHidden: boolean
  changedOnly: boolean
  ignoredRoots: readonly string[]
  /** Repo-relative paths that are changed (includes ghosts). */
  changedFiles: ReadonlySet<string>
  deletedFiles: readonly string[]
  /** Directories currently being listed (drives the loading placeholder). */
  loadingDirs?: Readonly<Record<string, boolean>>
}

/**
 * Flatten the lazy filesystem tree for display. Only loaded directories
 * contribute children; deleted files are injected as ghost rows under their
 * parent when that directory is loaded. Ignored entries (by prefix),
 * hidden dotfiles, and — in changed-only mode — branches without changes
 * are pruned. Expanded empty/loading directories get one placeholder row.
 */
export function flattenLazy(
  childrenByPath: Readonly<Record<string, readonly FsEntry[]>>,
  expanded: Readonly<Record<string, boolean>>,
  opts: FlattenLazyOptions,
): ExplorerRow[] {
  const isIgnored = makeIgnoredChecker(opts.ignoredRoots)
  const rows: ExplorerRow[] = []
  const ghostsByDir = new Map<string, string[]>()
  for (const file of opts.deletedFiles) {
    const slash = file.lastIndexOf("/")
    const dir = slash < 0 ? "" : file.slice(0, slash)
    const list = ghostsByDir.get(dir) ?? []
    list.push(file)
    ghostsByDir.set(dir, list)
  }
  const changedUnder = (dirPath: string): number => {
    const prefix = `${dirPath}/`
    let count = 0
    for (const file of opts.changedFiles) {
      if (file.startsWith(prefix)) count++
    }
    return count
  }

  const emptyPlaceholders = new Map<string, string>()
  const walk = (dirPath: string, depth: number) => {
    const entries = childrenByPath[dirPath] ?? []
    const present = new Set(entries.map((e) => e.path))
    type RowEntry = FsEntry & { ghost?: boolean }
    const combined: RowEntry[] = [...entries]
    for (const ghost of ghostsByDir.get(dirPath) ?? []) {
      if (present.has(ghost)) continue
      combined.push({
        name: ghost.split("/").pop() ?? ghost,
        path: ghost,
        kind: "file",
        ghost: true,
      })
    }
    combined.sort((a, b) => {
      if (a.kind !== b.kind) return a.kind === "dir" ? -1 : 1
      return a.name.localeCompare(b.name)
    })

    let visible = 0
    for (const entry of combined) {
      const ignored = entry.ghost ? false : isIgnored(entry.path)
      if (!opts.showIgnored && ignored) continue
      if (!opts.showHidden && entry.name.startsWith(".")) continue
      if (entry.kind === "dir") {
        const changedCount = changedUnder(entry.path)
        if (opts.changedOnly && changedCount === 0) continue
        const isExpanded = expanded[entry.path] === true
        rows.push({
          path: entry.path,
          name: entry.name,
          depth,
          kind: "dir",
          expanded: isExpanded,
          changedCount,
          ignored,
        })
        visible++
        if (isExpanded) {
          const childVisible = walk(entry.path, depth + 1)
          if (childVisible === 0) {
            const label = opts.loadingDirs?.[entry.path] ? "(loading…)" : "(empty)"
            emptyPlaceholders.set(entry.path, label)
          }
        }
      } else {
        if (opts.changedOnly && !opts.changedFiles.has(entry.path)) continue
        rows.push({
          path: entry.path,
          name: entry.name,
          depth,
          kind: entry.ghost ? "ghost" : "file",
          expanded: false,
          changedCount: 0,
          ignored,
        })
        visible++
      }
    }
    return visible
  }

  walk("", 0)
  if (emptyPlaceholders.size === 0) return rows
  const out: ExplorerRow[] = []
  for (const row of rows) {
    out.push(row)
    const label = emptyPlaceholders.get(row.path)
    if (label) {
      out.push({
        path: `${row.path}/`,
        name: label,
        depth: row.depth + 1,
        kind: "empty",
        expanded: false,
        changedCount: 0,
        ignored: row.ignored,
      })
    }
  }
  return out
}

/** Total additions/deletions across a decoration map (sidebar header). */
export function totalsByFile(
  statusByFile: Readonly<Record<string, FileDecoration>>,
): { additions: number; deletions: number; count: number } {
  let additions = 0
  let deletions = 0
  const entries = Object.values(statusByFile)
  for (const entry of entries) {
    additions += entry.additions
    deletions += entry.deletions
  }
  return { additions, deletions, count: entries.length }
}
