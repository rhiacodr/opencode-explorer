import { writeFile } from "node:fs/promises"
import { resolve as resolvePath } from "node:path"
import type { Context } from "@opencode/plugin/tui/context"
import {
  COMMITS_TO_FETCH,
  MAX_DIFF_ROWS,
  PANEL_NAME,
  REV_INDEX,
  REV_WORKING,
  SETTINGS_STORE_KEY,
  STATE_STORE_KEY,
} from "../config"
import {
  fetchBranches,
  fetchCommits,
  fetchFileContent,
  fetchIgnoredRoots,
  fetchRevDiff,
  fetchStatus,
  fetchTreeFiles,
  fetchVcsInfo,
  fetchWorkingDiff,
  resolveRoot,
} from "../git/commands"
import { createGitRunner } from "../git/runner"
import { listDir } from "../lib/fsTree"
import {
  buildTree,
  changeListRows,
  deletedGhostFiles,
  flattenLazy,
  flattenTree,
  isBinaryPath,
  isSafeRelativePath,
  parseDiffPatch,
  resolveWithinRoot,
} from "../lib/parse"
import type {
  ChangeEntry,
  DecorationMode,
  ExplorerRow,
  Scope,
  WorkbenchSettings,
  WorkbenchState,
} from "../types"

const REFRESH_EVENTS = ["session.execution.succeeded", "session.idle", "filesystem.changed"] as const
const REFRESH_DEBOUNCE_MS = 600
const OPEN_REFRESH_AFTER_MS = 15000

export function friendlyError(error: unknown): string {
  if (error instanceof Error) return error.message
  if (typeof error === "string") return error
  try {
    return JSON.stringify(error).slice(0, 300)
  } catch {
    return String(error)
  }
}

const initialState = (): WorkbenchState => ({
  view: "explorer",
  loading: false,
  loaded: false,
  error: "",
  root: "",
  branch: "",
  base: "",
  branches: [],
  commits: [],
  files: [],
  changes: [],
  statusByFile: {},
  treeChildren: {},
  treeSource: "",
  explorerBase: "",
  ignoredRoots: [],
  dirLoading: {},
  expanded: {},
  filter: "",
  selectedPath: "",
  selectedChangeKey: "",
  mode: "preview",
  editFile: "",
  editOriginal: "",
  editMessage: "",
  previewText: "",
  previewMessage: "",
  patch: "",
  diffRows: [],
  diffFile: "",
  diffAdditions: 0,
  diffDeletions: 0,
  diffTruncated: false,
  diffMessage: "",
  diffLabel: "",
  scope: "working",
  split: false,
  compareFrom: REV_WORKING,
  compareTo: "HEAD",
  compareFromLabel: "Working tree",
  compareToLabel: "HEAD",
  hunkStep: 0,
  hunkDir: 1,
})

export interface WorkbenchActions {
  state: WorkbenchState
  settings: WorkbenchSettings
  refresh(): Promise<void>
  openPanel(view?: "explorer" | "changes", file?: string): void
  togglePanel(view?: "explorer" | "changes"): void
  closePanel(): void
  setView(view: "explorer" | "changes"): void
  setFilter(filter: string): void
  selectExplorerPath(path: string): void
  toggleFolder(path: string): void
  expandAncestors(path: string): void
  openSelected(): void
  selectChange(entry: ChangeEntry): void
  navExplorer(dir: 1 | -1): void
  navChange(dir: 1 | -1): void
  compareSelected(): Promise<void>
  compareFile(file: string): Promise<void>
  editSelected(): void
  startEdit(file: string): Promise<void>
  saveEdit(file: string, text: string): Promise<void>
  cancelEdit(): void
  pickScope(): Promise<void>
  setScope(scope: Scope): void
  pickBase(): Promise<void>
  toggleSplit(): void
  toggleWrap(): void
  toggleSyntax(): void
  loadDir(path: string): Promise<void>
  toggleShowIgnored(): void
  toggleShowHidden(): void
  toggleChangedOnly(): void
  cycleDecoration(): void
  stepHunk(dir: 1 | -1): void
  dispose(): void
  /** Registered by the editor pane while editing so the footer action bar can save/cancel. */
  requestSave?: (() => void) | undefined
  requestCancel?: (() => void) | undefined
}

export function createActions(ctx: Context): WorkbenchActions {
  const [state, setState] = ctx.storage.memory<WorkbenchState>(STATE_STORE_KEY, {
    initial: initialState(),
  })
  const [settings, setSettings] = ctx.storage.store<WorkbenchSettings>(SETTINGS_STORE_KEY, {
    initial: {
      syntax: true,
      wrap: true,
      view: "explorer",
      showIgnored: true,
      showHidden: true,
      changedOnly: false,
      decorationMode: "default",
    },
  })

  const location = () => {
    const loc = ctx.location ?? ctx.data.location.default()
    return { directory: loc.directory }
  }
  const runner = createGitRunner(ctx, () => location().directory)

  /** Filesystem base for explorer/preview/edit: git root, else session dir. */
  const effectiveBase = () => state.root || state.explorerBase || location().directory
  const showIgnored = () => settings.showIgnored !== false
  const showHidden = () => settings.showHidden !== false
  const changedOnly = () => settings.changedOnly === true
  const decorationMode = (): DecorationMode => settings.decorationMode ?? "default"

  let disposed = false
  let refreshInFlight = false
  let refreshQueued = false
  let lastRefreshAt = 0
  let previewSeq = 0
  let diffSeq = 0
  let timer: ReturnType<typeof setTimeout> | undefined

  const revLabel = (token: string): string => {
    if (token === REV_WORKING) return "Working tree"
    if (token === REV_INDEX) return "Index (staged)"
    const commit = state.commits.find((c) => c.sha === token || c.short === token)
    return commit ? `${commit.short} ${commit.message}`.trim() : token
  }

  const applyPatch = (
    file: string,
    patch: string,
    additions: number,
    deletions: number,
    label: string,
  ) => {
    const parsed = parseDiffPatch(patch)
    const truncated = parsed.length > MAX_DIFF_ROWS
    setState((draft) => {
      draft.mode = "diff"
      draft.diffLabel = label
      draft.diffFile = file
      draft.patch = patch
      draft.diffRows = truncated ? parsed.slice(0, MAX_DIFF_ROWS) : parsed
      draft.diffTruncated = truncated
      draft.diffAdditions = additions
      draft.diffDeletions = deletions
      draft.diffMessage =
        patch.trim() === ""
          ? "No differences for this revision pair."
          : parsed.length === 0
            ? "No visible changes (empty or binary file)."
            : ""
      draft.error = ""
    })
  }

  const loadWorkingDiff = async (entry: ChangeEntry) => {
    if (state.mode === "edit") return
    const seq = ++diffSeq
    const file = entry.file
    const scope = state.scope
    const base = state.base
    const label =
      scope === "staged"
        ? "Staged vs HEAD"
        : scope === "branch"
          ? `Branch vs ${base || "base"}`
          : "Working tree vs HEAD"
    setState((draft) => {
      draft.mode = "diff"
      draft.diffLabel = label
      draft.diffFile = file
      draft.diffAdditions = entry.additions
      draft.diffDeletions = entry.deletions
      draft.diffMessage = "Loading diff…"
      draft.patch = ""
      draft.diffRows = []
    })
    try {
      if (!state.root) return
      const patch = await runner.enqueue(() =>
        fetchWorkingDiff(ctx, runner, location(), state.root, file, scope, base),
      )
      if (disposed || seq !== diffSeq) return
      applyPatch(file, patch, entry.additions, entry.deletions, label)
    } catch (error) {
      if (disposed || seq !== diffSeq) return
      setState((draft) => {
        draft.diffMessage = friendlyError(error)
      })
    }
  }

  /** Diff for a deleted file: HEAD -> working tree (the deletion patch). */
  const openGhostCompare = async (file: string) => {
    if (state.mode === "edit" || !state.root) return
    const seq = ++diffSeq
    const decoration = state.statusByFile[file]
    setState((draft) => {
      draft.mode = "diff"
      draft.diffLabel = "HEAD ⇄ Working tree"
      draft.diffFile = file
      draft.compareFrom = "HEAD"
      draft.compareTo = REV_WORKING
      draft.compareFromLabel = "HEAD"
      draft.compareToLabel = "Working tree"
      draft.diffAdditions = decoration?.additions ?? 0
      draft.diffDeletions = decoration?.deletions ?? 0
      draft.diffMessage = "Loading diff…"
      draft.patch = ""
      draft.diffRows = []
    })
    try {
      const patch = await runner.enqueue(() =>
        fetchRevDiff(runner, state.root, file, "HEAD", REV_WORKING),
      )
      if (disposed || seq !== diffSeq) return
      applyPatch(file, patch, decoration?.additions ?? 0, decoration?.deletions ?? 0, "HEAD ⇄ Working tree")
    } catch (error) {
      if (disposed || seq !== diffSeq) return
      setState((draft) => {
        draft.diffMessage = friendlyError(error)
      })
    }
  }

  const loadPreview = async (file: string) => {
    if (state.mode === "edit") return
    const seq = ++previewSeq
    setState((draft) => {
      draft.mode = "preview"
      draft.selectedPath = file
      draft.previewText = ""
      draft.previewMessage = isBinaryPath(file)
        ? "Binary file — preview unavailable."
        : "Loading…"
      draft.error = ""
    })
    if (isBinaryPath(file)) return
    try {
      const base = effectiveBase()
      if (!base) return
      const content = await runner.enqueue(() =>
        fetchFileContent(runner, base, file, REV_WORKING),
      )
      if (disposed || seq !== previewSeq) return
      setState((draft) => {
        if (content.text.includes("\0")) {
          draft.previewMessage = "Binary file — preview unavailable."
          draft.previewText = ""
          return
        }
        draft.previewText = content.text
        draft.previewMessage = content.truncated ? "Preview truncated to 256 KiB." : ""
      })
    } catch (error) {
      if (disposed || seq !== previewSeq) return
      setState((draft) => {
        draft.previewMessage = friendlyError(error)
      })
    }
  }

  const refresh = async (): Promise<void> => {
    if (disposed) return
    if (refreshInFlight) {
      refreshQueued = true
      return
    }
    refreshInFlight = true
    setState((draft) => {
      draft.loading = true
    })
    try {
      const root = await runner.enqueue(() => resolveRoot(runner))
      if (disposed) return
      if (!root) {
        setState((draft) => {
          draft.loading = false
          draft.loaded = true
          draft.error = ""
          draft.root = ""
          draft.view = "explorer"
          draft.explorerBase = location().directory
          draft.branch = ""
          draft.files = []
          draft.changes = []
          draft.statusByFile = {}
          draft.ignoredRoots = []
        })
        await reloadTree()
        return
      }
      const [info, branches, status, files, ignoredRoots] = await runner.enqueue(async () => {
        const fetchedInfo = await fetchVcsInfo(ctx, runner, location(), root)
        const fetchedBranches = await fetchBranches(ctx, runner, location(), root)
        const fetchedStatus = await fetchStatus(ctx, runner, location(), root)
        const fetchedFiles = await fetchTreeFiles(runner, root)
        const fetchedIgnored = await fetchIgnoredRoots(runner, root)
        return [fetchedInfo, fetchedBranches, fetchedStatus, fetchedFiles, fetchedIgnored] as const
      })
      if (disposed) return
      lastRefreshAt = Date.now()
      setState((draft) => {
        draft.loading = false
        draft.loaded = true
        draft.error = ""
        draft.root = root
        draft.explorerBase = root
        draft.ignoredRoots = ignoredRoots
        draft.branch = info.current
        draft.base = draft.base || info.defaultBranch || info.current
        draft.branches = branches
        draft.files = files
        draft.changes = status.changes
        draft.statusByFile = status.statusByFile
        if (Object.keys(draft.expanded).length === 0) {
          for (const file of files) {
            const first = file.split("/")[0]
            if (file.includes("/")) draft.expanded[first] = true
          }
        }
        if (!draft.selectedPath || !files.includes(draft.selectedPath)) {
          const firstFile = flattenTree(
            buildTree(files, draft.statusByFile),
            draft.expanded,
            "",
          ).find((row) => row.kind === "file")
          draft.selectedPath = firstFile?.path ?? files[0] ?? ""
        }
        const changeKeys = status.changes.map((e) => `${e.group}:${e.file}`)
        if (!changeKeys.includes(draft.selectedChangeKey)) {
          draft.selectedChangeKey = changeKeys[0] ?? ""
        }
      })
      await reloadTree()
    } catch (error) {
      if (disposed) return
      setState((draft) => {
        draft.loading = false
        draft.loaded = true
        draft.error = friendlyError(error)
      })
    } finally {
      refreshInFlight = false
      if (refreshQueued && !disposed) {
        refreshQueued = false
        void refresh()
      }
    }
  }

  const scheduleRefresh = () => {
    if (timer !== undefined) clearTimeout(timer)
    timer = setTimeout(() => {
      timer = undefined
      void refresh()
    }, REFRESH_DEBOUNCE_MS)
  }

  const stops = REFRESH_EVENTS.map((type) => ctx.data.on(type, scheduleRefresh))

  const loadDir = async (rel: string): Promise<void> => {
    if (disposed) return
    if (state.treeChildren[rel] || state.dirLoading[rel]) return
    const base = effectiveBase()
    if (!base) return
    setState((draft) => {
      draft.dirLoading[rel] = true
    })
    try {
      const entries = await listDir(base, rel)
      if (disposed) return
      setState((draft) => {
        draft.treeChildren[rel] = entries
        delete draft.dirLoading[rel]
        if (rel === "") draft.treeSource = "fs"
      })
    } catch (error) {
      if (disposed) return
      setState((draft) => {
        delete draft.dirLoading[rel]
        draft.treeChildren[rel] = []
        if (rel === "") draft.treeSource = "git"
      })
      if (rel === "") {
        ctx.ui.toast.show({
          title: "Explorer Changes",
          message: `Filesystem listing unavailable, using git file list. (${friendlyError(error)})`,
          variant: "warning",
        })
      }
    }
  }

  const explorerRows = (): ExplorerRow[] => {
    if (state.filter || state.treeSource === "git") {
      return flattenTree(buildTree(state.files, state.statusByFile), state.expanded, state.filter).map(
        (row) => ({ ...row, ignored: false }),
      )
    }
    return flattenLazy(state.treeChildren, state.expanded, {
      showIgnored: showIgnored(),
      showHidden: showHidden(),
      changedOnly: changedOnly(),
      ignoredRoots: state.ignoredRoots,
      changedFiles: new Set(Object.keys(state.statusByFile)),
      deletedFiles: deletedGhostFiles(state.changes),
      loadingDirs: state.dirLoading,
    })
  }

  /** Reload the lazy tree: root first, then every expanded directory. */
  const reloadTree = async (): Promise<void> => {
    setState((draft) => {
      draft.treeChildren = {}
      draft.dirLoading = {}
    })
    await loadDir("")
    if (disposed) return
    if (Object.keys(state.expanded).length === 0) {
      const topDirs = (state.treeChildren[""] ?? [])
        .filter((entry) => entry.kind === "dir")
        .map((entry) => entry.path)
      if (topDirs.length > 0) {
        setState((draft) => {
          for (const path of topDirs) draft.expanded[path] = true
        })
      }
    }
    const toLoad = Object.keys(state.expanded)
      .filter((path) => state.expanded[path] && path !== "")
      .sort((a, b) => a.split("/").length - b.split("/").length)
    for (const path of toLoad) {
      await loadDir(path)
      if (disposed) return
    }
    const rows = explorerRows().filter((row) => row.kind !== "empty")
    if (rows.length > 0 && !rows.some((row) => row.path === state.selectedPath)) {
      const preferred = rows.find((row) => row.kind === "file" || row.kind === "ghost") ?? rows[0]
      setState((draft) => {
        draft.selectedPath = preferred.path
      })
    }
  }

  const actions: WorkbenchActions = {
    state,
    settings,
    refresh,
    openPanel(view, file) {
      if (view === "changes" && state.loaded && !state.root) view = "explorer"
      if (view) {
        setState((draft) => {
          draft.view = view
        })
        void setSettings((draft) => {
          draft.view = view
        }).catch(() => {})
      }
      if (file) {
        actions.expandAncestors(file)
        setState((draft) => {
          draft.selectedPath = file
          const entry = state.changes.find((change) => change.file === file)
          if (entry) draft.selectedChangeKey = `${entry.group}:${entry.file}`
        })
      }
      const opened = ctx.ui.panel.open(PANEL_NAME, { presentation: "panel" })
      if (!opened) {
        ctx.ui.toast.show({
          title: "Explorer Changes",
          message: "Open a session to use the Explorer/Changes panel.",
          variant: "warning",
        })
        return
      }
      if (!state.loaded || Date.now() - lastRefreshAt > OPEN_REFRESH_AFTER_MS) {
        void refresh()
      }
      // Land on content, not a blank pane: preview the clicked/selected file
      // in Explorer, or its diff in Changes.
      const targetView = view ?? state.view
      if (file && targetView === "changes") {
        const entry = state.changes.find((change) => change.file === file)
        if (entry) void loadWorkingDiff(entry)
      } else if (file && targetView === "explorer") {
        void loadPreview(file)
      } else if (targetView === "explorer" && state.mode === "preview" && state.selectedPath && !state.previewText) {
        void loadPreview(state.selectedPath)
      } else if (targetView === "changes" && state.mode === "diff" && state.diffFile && !state.patch) {
        const entry = state.changes.find((change) => change.file === state.diffFile)
        if (entry) void loadWorkingDiff(entry)
      }
    },
    togglePanel(view) {
      if (ctx.ui.panel.current()?.name === PANEL_NAME) {
        ctx.ui.panel.close()
        return
      }
      actions.openPanel(view)
    },
    closePanel() {
      ctx.ui.panel.close()
    },
    setView(view) {
      // No repository: git-backed views/actions are hidden entirely.
      if (view === "changes" && state.loaded && !state.root) return
      setState((draft) => {
        draft.view = view
      })
      void setSettings((draft) => {
        draft.view = view
      }).catch(() => {})
      if (view === "changes" && state.mode === "preview") {
        const entry = state.changes.find(
          (change) => `${change.group}:${change.file}` === state.selectedChangeKey,
        )
        if (entry) void loadWorkingDiff(entry)
      } else if (view === "explorer" && state.mode === "diff" && state.selectedPath) {
        void loadPreview(state.selectedPath)
      }
    },
    setFilter(filter) {
      setState((draft) => {
        draft.filter = filter
      })
    },
    selectExplorerPath(path) {
      setState((draft) => {
        draft.selectedPath = path
      })
    },
    toggleFolder(path) {
      let expanding = false
      setState((draft) => {
        draft.expanded[path] = draft.expanded[path] !== true
        expanding = draft.expanded[path] === true
      })
      if (expanding) void loadDir(path)
    },
    expandAncestors(path) {
      const segments = path.split("/").slice(0, -1)
      if (segments.length === 0) return
      setState((draft) => {
        let current = ""
        for (const segment of segments) {
          current = current ? `${current}/${segment}` : segment
          draft.expanded[current] = true
        }
      })
      let current = ""
      for (const segment of segments) {
        current = current ? `${current}/${segment}` : segment
        void loadDir(current)
      }
    },
    openSelected() {
      if (state.view === "changes") {
        const entry = state.changes.find(
          (change) => `${change.group}:${change.file}` === state.selectedChangeKey,
        )
        if (entry) void loadWorkingDiff(entry)
        return
      }
      const row = explorerRows().find((item) => item.path === state.selectedPath)
      if (!row || row.kind === "empty") return
      if (row.kind === "dir") {
        actions.toggleFolder(row.path)
        return
      }
      if (row.kind === "ghost") {
        void openGhostCompare(row.path)
        return
      }
      void loadPreview(row.path)
    },
    selectChange(entry) {
      setState((draft) => {
        draft.selectedChangeKey = `${entry.group}:${entry.file}`
      })
      void loadWorkingDiff(entry)
    },
    navExplorer(dir) {
      const rows = explorerRows().filter((row) => row.kind !== "empty")
      if (rows.length === 0) return
      const index = rows.findIndex((row) => row.path === state.selectedPath)
      const next =
        index < 0
          ? dir === 1
            ? 0
            : rows.length - 1
          : Math.min(rows.length - 1, Math.max(0, index + dir))
      setState((draft) => {
        draft.selectedPath = rows[next].path
      })
    },
    navChange(dir) {
      const rows = changeListRows(state.changes).filter((row) => row.kind === "entry")
      if (rows.length === 0) return
      const index = rows.findIndex(
        (row) => row.kind === "entry" && row.key === state.selectedChangeKey,
      )
      const next =
        index < 0
          ? dir === 1
            ? 0
            : rows.length - 1
          : Math.min(rows.length - 1, Math.max(0, index + dir))
      const row = rows[next]
      if (row.kind === "entry") actions.selectChange(row.entry)
    },
    async compareFile(file) {
      if (!state.root) {
        ctx.ui.toast.show({ title: "Explorer Changes", message: "Not a git repository.", variant: "warning" })
        return
      }
      if (state.commits.length === 0) {
        try {
          const commits = await runner.enqueue(() => fetchCommits(runner, state.root))
          setState((draft) => {
            draft.commits = commits
          })
        } catch {
          // Commit options are best-effort; revs still listed below.
        }
      }
      const options = new Map<string, { title: string; description?: string; category?: string }>()
      const add = (value: string, title: string, description?: string, category?: string) => {
        if (!options.has(value)) options.set(value, { title, description, category })
      }
      add(REV_WORKING, "Working tree", "files on disk now", "Revision")
      add(REV_INDEX, "Index (staged)", "staged snapshot", "Revision")
      add("HEAD", "HEAD", state.branch ? `current branch ${state.branch}` : undefined, "Revision")
      if (state.base) add(state.base, state.base, "base branch", "Revision")
      for (const branch of state.branches.slice(0, 20)) add(branch, branch, undefined, "Branch")
      for (const commit of state.commits.slice(0, COMMITS_TO_FETCH)) {
        add(commit.sha, commit.short, `${commit.message} · ${commit.when}`, "Recent commits")
      }
      const list = [...options.entries()].map(([value, option]) => ({ value, ...option }))
      const from = await ctx.ui.dialog.select({ title: `Compare ${file} — from`, options: list })
      if (from === undefined) return
      const to = await ctx.ui.dialog.select({ title: `Compare ${file} — to`, options: list })
      if (to === undefined || to === from) return

      // Normalize pairs the rev-diff builder cannot express directly.
      let actualFrom = from
      let actualTo = to
      if (from === REV_WORKING && to !== REV_WORKING) {
        actualFrom = to
        actualTo = REV_WORKING
      }
      if (actualFrom === actualTo) return

      const seq = ++diffSeq
      setState((draft) => {
        draft.mode = "diff"
        draft.diffFile = file
        draft.compareFrom = actualFrom
        draft.compareTo = actualTo
        draft.compareFromLabel = revLabel(actualFrom)
        draft.compareToLabel = revLabel(actualTo)
        draft.diffMessage = "Loading diff…"
        draft.patch = ""
        draft.diffRows = []
      })
      try {
        const patch = await runner.enqueue(() =>
          fetchRevDiff(runner, state.root, file, actualFrom, actualTo),
        )
        if (disposed || seq !== diffSeq) return
        const entry = state.changes.find((change) => change.file === file)
        applyPatch(
          file,
          patch,
          entry?.additions ?? 0,
          entry?.deletions ?? 0,
          `${revLabel(actualFrom)} ⇄ ${revLabel(actualTo)}`,
        )
      } catch (error) {
        if (disposed || seq !== diffSeq) return
        setState((draft) => {
          draft.diffMessage = friendlyError(error)
        })
      }
    },
    async compareSelected() {
      const file =
        state.view === "changes"
          ? state.changes.find((c) => `${c.group}:${c.file}` === state.selectedChangeKey)?.file
          : state.selectedPath
      if (!file) {
        ctx.ui.toast.show({ title: "Explorer Changes", message: "Select a file first.", variant: "warning" })
        return
      }
      await actions.compareFile(file)
    },
    editSelected() {
      const file =
        state.view === "changes"
          ? (state.changes.find((c) => `${c.group}:${c.file}` === state.selectedChangeKey)?.file ??
            state.diffFile)
          : state.selectedPath
      if (!file) {
        ctx.ui.toast.show({ title: "Explorer Changes", message: "Select a file first.", variant: "warning" })
        return
      }
      void actions.startEdit(file)
    },
    async startEdit(file) {
      const base = effectiveBase()
      if (!base) {
        ctx.ui.toast.show({ title: "Explorer Changes", message: "No workspace directory available.", variant: "warning" })
        return
      }
      if (isBinaryPath(file)) {
        ctx.ui.toast.show({ title: "Explorer Changes", message: "Binary files cannot be edited here.", variant: "warning" })
        return
      }
      try {
        const content = await runner.enqueue(() =>
          fetchFileContent(runner, base, file, REV_WORKING),
        )
        if (disposed) return
        if (content.text.includes("\0")) {
          ctx.ui.toast.show({ title: "Explorer Changes", message: "Binary file — editing unavailable.", variant: "warning" })
          return
        }
        if (content.truncated) {
          ctx.ui.toast.show({
            title: "Explorer Changes",
            message: "File is too large to edit here (over 256 KiB).",
            variant: "warning",
          })
          return
        }
        setState((draft) => {
          draft.mode = "edit"
          draft.editFile = file
          draft.editOriginal = content.text
          draft.editMessage = ""
          draft.selectedPath = file
          draft.previewText = content.text
          draft.previewMessage = ""
        })
      } catch (error) {
        ctx.ui.toast.show({ title: "Explorer Changes", message: friendlyError(error), variant: "error" })
      }
    },
    async saveEdit(file, text) {
      const base = effectiveBase()
      const target = resolveWithinRoot(base, file)
      if (!target || !isSafeRelativePath(file)) {
        ctx.ui.toast.show({ title: "Explorer Changes", message: `Refusing to write outside the repository: ${file}`, variant: "error" })
        return
      }
      try {
        // Defense in depth: lexical containment after normalization.
        const absRoot = resolvePath(base)
        const absTarget = resolvePath(absRoot, file)
        if (absTarget !== absRoot && !absTarget.startsWith(`${absRoot}/`)) {
          throw new Error(`Path escapes repository: ${file}`)
        }
        await writeFile(absTarget, text, "utf8")
      } catch (error) {
        ctx.ui.toast.show({
          title: "Explorer Changes",
          message: `Save failed: ${friendlyError(error)}`,
          variant: "error",
        })
        return
      }
      if (disposed) return
      setState((draft) => {
        draft.mode = "preview"
        draft.editOriginal = text
        draft.previewText = text
        draft.previewMessage = "Saved."
        draft.editMessage = ""
      })
      ctx.ui.toast.show({ title: "Explorer Changes", message: `Saved ${file}`, variant: "success" })
      void refresh()
    },
    cancelEdit() {
      setState((draft) => {
        draft.mode = "preview"
        draft.editMessage = ""
        draft.previewText = draft.editOriginal
      })
    },
    async pickScope() {
      const scope = await ctx.ui.dialog.select<Scope>({
        title: "Changes scope",
        options: [
          { title: "Working tree vs HEAD", value: "working", description: "staged + unstaged + untracked" },
          { title: "Staged vs HEAD", value: "staged" },
          { title: "Branch vs base", value: "branch", description: state.base ? `base: ${state.base}` : undefined },
        ],
        current: state.scope,
      })
      if (scope !== undefined) actions.setScope(scope)
    },
    setScope(scope) {
      setState((draft) => {
        draft.scope = scope
      })
      const entry =
        state.changes.find((c) => `${c.group}:${c.file}` === state.selectedChangeKey) ??
        state.changes.find((c) => c.file === state.diffFile)
      if (entry && state.mode === "diff") void loadWorkingDiff(entry)
    },
    async pickBase() {
      const branches = state.branches.length > 0 ? state.branches : [state.base].filter(Boolean)
      if (branches.length === 0) {
        ctx.ui.toast.show({ title: "Explorer Changes", message: "No branches found.", variant: "warning" })
        return
      }
      const base = await ctx.ui.dialog.select({
        title: "Base branch",
        options: branches.map((branch) => ({ title: branch, value: branch })),
        current: state.base,
      })
      if (base === undefined) return
      setState((draft) => {
        draft.base = base
      })
      if (state.scope === "branch") {
        const entry =
          state.changes.find((c) => `${c.group}:${c.file}` === state.selectedChangeKey) ??
          state.changes.find((c) => c.file === state.diffFile)
        if (entry && state.mode === "diff") void loadWorkingDiff(entry)
      }
    },
    toggleSplit() {
      setState((draft) => {
        draft.split = !draft.split
      })
    },
    toggleWrap() {
      void setSettings((draft) => {
        draft.wrap = !draft.wrap
      }).catch(() => {})
    },
    toggleSyntax() {
      void setSettings((draft) => {
        draft.syntax = !draft.syntax
      }).catch(() => {})
    },
    loadDir,
    toggleShowIgnored() {
      void setSettings((draft) => {
        draft.showIgnored = !(draft.showIgnored !== false)
      }).catch(() => {})
    },
    toggleShowHidden() {
      void setSettings((draft) => {
        draft.showHidden = !(draft.showHidden !== false)
      }).catch(() => {})
    },
    toggleChangedOnly() {
      void setSettings((draft) => {
        draft.changedOnly = !(draft.changedOnly === true)
      }).catch(() => {})
    },
    cycleDecoration() {
      void setSettings((draft) => {
        const current = draft.decorationMode ?? "default"
        draft.decorationMode = current === "default" ? "full" : current === "full" ? "off" : "default"
      }).catch(() => {})
    },
    stepHunk(dir) {
      setState((draft) => {
        draft.hunkStep += 1
        draft.hunkDir = dir
      })
    },
    dispose() {
      disposed = true
      for (const stop of stops) stop()
      if (timer !== undefined) clearTimeout(timer)
    },
  }

  return actions
}

export function isChangeEntry(
  entry: ChangeEntry | undefined,
): entry is ChangeEntry {
  return entry !== undefined
}
