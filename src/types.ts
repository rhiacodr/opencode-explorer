import type { ResolvedTheme } from "@opencode/theme/tui"

export type Theme = ResolvedTheme

export type ScrollHandle = {
  scrollTop: number
  scrollTo: (position: { x: number; y: number }) => void
  scrollBy?: (delta: number | { x: number; y: number }) => void
}

export type GitGroup = "staged" | "unstaged" | "untracked"

export type ChangeStatus = "added" | "deleted" | "modified" | "renamed"

/** One facet of a changed file. A file edited after staging appears twice:
 * once as `staged` and once as `unstaged` (like VS Code's SCM view). */
export interface ChangeEntry {
  file: string
  origFile?: string
  status: ChangeStatus
  group: GitGroup
  additions: number
  deletions: number
}

export interface FileDecoration {
  letter: string
  additions: number
  deletions: number
}

export interface TreeNode {
  name: string
  path: string
  kind: "file" | "dir"
  children: TreeNode[]
  /** Changed-file count in this subtree (folders only). */
  changedCount: number
}

export interface TreeRow {
  path: string
  name: string
  depth: number
  kind: "file" | "dir"
  expanded: boolean
  changedCount: number
}

export interface CommitInfo {
  sha: string
  short: string
  message: string
  when: string
}

export type DiffKind = "context" | "add" | "del" | "hunk"

export interface DiffRow {
  kind: DiffKind
  text: string
  oldLine?: number
  newLine?: number
}

export interface SplitPair {
  left?: DiffRow
  right?: DiffRow
}

export type Scope = "working" | "unstaged" | "staged" | "branch"

export type DecorationMode = "default" | "full" | "off"

export interface WorkbenchSettings {
  syntax: boolean
  wrap: boolean
  view: "explorer" | "changes"
  /** Explorer toggles; treated as enabled unless explicitly false (older persisted settings may omit them). */
  showIgnored: boolean
  showHidden: boolean
  changedOnly: boolean
  decorationMode: DecorationMode
}

/** One directory entry from a lazy filesystem listing. */
export interface FsEntry {
  name: string
  path: string
  kind: "file" | "dir"
}

export type ExplorerRowKind = "file" | "dir" | "ghost" | "empty"

export interface ExplorerRow {
  path: string
  name: string
  depth: number
  kind: ExplorerRowKind
  expanded: boolean
  changedCount: number
  ignored: boolean
}

export interface WorkbenchState {
  view: "explorer" | "changes"
  loading: boolean
  loaded: boolean
  error: string
  root: string
  branch: string
  base: string
  branches: string[]
  tags: string[]
  commits: CommitInfo[]
  files: string[]
  changes: ChangeEntry[]
  statusByFile: Record<string, FileDecoration>
  /** Lazy explorer tree: directory path ("" = root) -> entries. */
  treeChildren: Record<string, FsEntry[]>
  treeSource: "fs" | "git" | ""
  explorerBase: string
  ignoredRoots: string[]
  dirLoading: Record<string, boolean>
  expanded: Record<string, boolean>
  filter: string
  changeFilter: string
  collapsedGroups: Record<string, boolean>
  /** Active find query in the detail pane (empty = no find). */
  findQuery: string
  selectedPath: string
  selectedChangeKey: string
  mode: "preview" | "diff" | "edit"
  editFile: string
  editOriginal: string
  editMessage: string
  /** Bumped to remount the editor after a reload from disk. */
  editVersion: number
  previewText: string
  previewMessage: string
  patch: string
  diffRows: DiffRow[]
  diffFile: string
  diffAdditions: number
  diffDeletions: number
  diffTruncated: boolean
  diffMessage: string
  diffLabel: string
  scope: Scope
  split: boolean
  compareFrom: string
  compareTo: string
  compareFromLabel: string
  compareToLabel: string
  /** Bumped to ask the panel to scroll the diff to its next/prev hunk. */
  hunkStep: number
  hunkDir: number
}
