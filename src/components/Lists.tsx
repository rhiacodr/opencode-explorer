/** @jsxImportSource @opentui/solid */
import { createEffect, createMemo, For, Show } from "solid-js"
import type { Context } from "@opencode/plugin/tui/context"
import {
  buildTree,
  changeListRows,
  deletedGhostFiles,
  filterChangeEntries,
  flattenLazy,
  flattenTree,
  groupTitle,
  statusLetter,
} from "../lib/parse"
import type { WorkbenchActions } from "../state/actions"
import type { ChangeEntry, ExplorerRow, ScrollHandle, Theme } from "../types"

function statusColor(theme: Theme, letter: string) {
  switch (letter) {
    case "A":
      return theme.text.feedback.success.base
    case "D":
      return theme.text.feedback.error.base
    case "M":
      return theme.text.feedback.warning.base
    case "R":
      return theme.text.feedback.warning.base
    default:
      return theme.text.muted
  }
}

function scrollToIndex(el: ScrollHandle | undefined, index: number) {
  if (!el || index < 0) return
  setTimeout(() => {
    try {
      el.scrollTo({ x: 0, y: Math.max(0, index - 2) })
    } catch {
      // Panel closed while scrolling; ignore.
    }
  }, 30)
}

export function ExplorerList(props: { ctx: Context; actions: WorkbenchActions }) {
  const theme = props.ctx.theme
  const state = props.actions.state
  const settings = props.actions.settings
  let scrollEl: ScrollHandle | undefined

  const rows = createMemo((): ExplorerRow[] => {
    if (state.filter || state.treeSource === "git") {
      // Filter searches the full git file list; the git fallback tree is used
      // when the filesystem walk is unavailable (e.g. remote-only workspace).
      return flattenTree(buildTree(state.files, state.statusByFile), state.expanded, state.filter).map(
        (row) => ({ ...row, ignored: false }),
      )
    }
    return flattenLazy(state.treeChildren, state.expanded, {
      showIgnored: settings.showIgnored !== false,
      showHidden: settings.showHidden !== false,
      changedOnly: settings.changedOnly === true,
      ignoredRoots: state.ignoredRoots,
      changedFiles: new Set(Object.keys(state.statusByFile)),
      deletedFiles: deletedGhostFiles(state.changes),
      loadingDirs: state.dirLoading,
    })
  })

  /** Files whose only facet is staged get a bracketed badge (`[M]`). */
  const stagedOnly = createMemo(() => {
    const staged = new Set<string>()
    const unstaged = new Set<string>()
    for (const entry of state.changes) {
      if (entry.group === "staged") staged.add(entry.file)
      if (entry.group === "unstaged") unstaged.add(entry.file)
    }
    return new Set([...staged].filter((file) => !unstaged.has(file)))
  })

  createEffect(() => {
    const selected = state.selectedPath
    scrollToIndex(
      scrollEl,
      rows().findIndex((row) => row.path === selected),
    )
  })

  const openRow = (row: ExplorerRow) => {
    if (state.mode === "edit" || row.kind === "empty") return
    props.actions.selectExplorerPath(row.path)
    if (row.kind === "dir") {
      props.actions.toggleFolder(row.path)
    } else {
      props.actions.openSelected()
    }
  }

  const badgeFor = (row: ExplorerRow): { text: string; fg: typeof theme.text.base } | undefined => {
    if (!state.root) return undefined
    if (row.kind === "empty") return undefined
    if (row.ignored) return { text: "[!!] ", fg: theme.text.muted }
    if (row.kind === "dir") return undefined
    const mode = settings.decorationMode ?? "default"
    if (mode === "off") return undefined
    if (row.kind === "ghost") return { text: "D⧉ ", fg: theme.text.feedback.error.base }
    const decoration = state.statusByFile[row.path]
    if (decoration) {
      const text = stagedOnly().has(row.path) ? `[${decoration.letter}] ` : `${decoration.letter} `
      return { text, fg: statusColor(theme, decoration.letter) }
    }
    if (mode === "full") return { text: "✓ ", fg: theme.text.muted }
    return undefined
  }

  return (
    <box flexDirection="column" flexGrow={1} minHeight={0} minWidth={0}>
      <Show when={state.filter}>
        <text fg={theme.text.feedback.warning.base}>
          Filter: {state.filter} (esc clears)
        </text>
      </Show>
      <Show when={state.loaded && rows().length === 0}>
        <text fg={theme.text.muted}>
          {state.filter ? "No files match." : "No files found."}
        </text>
      </Show>
      <scrollbox
        width="100%"
        flexGrow={1}
        minHeight={0}
        scrollY
        ref={(el: ScrollHandle) => {
          scrollEl = el
        }}
        contentOptions={{ flexDirection: "column", gap: 0 }}
      >
        <For each={rows()}>
          {(row) => {
            const selected = () => state.selectedPath === row.path
            const badge = badgeFor(row)
            const indent = "  ".repeat(row.depth)
            const marker = row.kind === "dir" ? (row.expanded ? "▾ " : "▸ ") : "  "
            const nameFg = selected()
              ? theme.text.base
              : row.kind === "ghost"
                ? theme.text.feedback.error.base
                : theme.text.muted
            return (
              <box
                flexDirection="row"
                width="100%"
                backgroundColor={selected() ? theme.diff.background.context : undefined}
                onMouseDown={() => openRow(row)}
              >
                <text fg={nameFg} flexGrow={1} wrapMode="none">
                  {indent}
                  {marker}
                  {row.name}
                </text>
                <Show when={row.kind === "dir" && row.changedCount > 0 && (settings.decorationMode ?? "default") !== "off"}>
                  <text fg={theme.text.feedback.warning.base}>●{row.changedCount} </text>
                </Show>
                {/* Always-mounted text node: a delayed <Show> insertion
                    would not repaint when decoration mode changes. */}
                <text fg={badge?.fg ?? theme.text.muted}>{badge?.text ?? ""}</text>
              </box>
            )
          }}
        </For>
      </scrollbox>
    </box>
  )
}

export function ChangesList(props: { ctx: Context; actions: WorkbenchActions }) {
  const theme = props.ctx.theme
  const state = props.actions.state
  let scrollEl: ScrollHandle | undefined

  const visible = createMemo(() => filterChangeEntries(state.changes, state.changeFilter))
  const rows = createMemo(() => changeListRows(visible(), state.collapsedGroups))

  createEffect(() => {
    const selected = state.selectedChangeKey
    scrollToIndex(
      scrollEl,
      rows().findIndex((row) => row.kind === "entry" && row.key === selected),
    )
  })

  const openEntry = (entry: ChangeEntry) => {
    if (state.mode === "edit") return
    props.actions.selectChange(entry)
  }

  return (
    <box flexDirection="column" flexGrow={1} minHeight={0} minWidth={0}>
      <Show when={state.changeFilter}>
        <text fg={theme.text.feedback.warning.base}>
          Filter: {state.changeFilter} (esc clears)
        </text>
      </Show>
      <Show when={!state.loading && state.changes.length === 0 && !state.error}>
        <text fg={theme.text.muted}>Working tree clean.</text>
      </Show>
      <Show when={state.changes.length > 0 && visible().length === 0}>
        <text fg={theme.text.muted}>No changes match.</text>
      </Show>
      <scrollbox
        width="100%"
        flexGrow={1}
        minHeight={0}
        scrollY
        ref={(el: ScrollHandle) => {
          scrollEl = el
        }}
        contentOptions={{ flexDirection: "column", gap: 0 }}
      >
        <For each={rows()}>
          {(row) => (
            <Show
              when={row.kind === "entry"}
              fallback={
                row.kind === "header" ? (
                  <box onMouseDown={() => props.actions.toggleGroup(row.group)}>
                    <text fg={theme.text.muted} wrapMode="none">
                      {row.collapsed ? "▸ " : "▾ "}
                      {groupTitle(row.group)} ({row.count})
                    </text>
                  </box>
                ) : null
              }
            >
              {row.kind === "entry" && (
                <box
                  flexDirection="row"
                  width="100%"
                  backgroundColor={
                    state.selectedChangeKey === row.key
                      ? theme.diff.background.context
                      : undefined
                  }
                  onMouseDown={() => openEntry(row.entry)}
                >
                  <text
                    fg={
                      state.selectedChangeKey === row.key
                        ? theme.text.base
                        : theme.text.muted
                    }
                    flexGrow={1}
                    wrapMode="none"
                  >
                    {"  "}
                    {row.entry.origFile
                      ? `${row.entry.origFile} → ${row.entry.file}`
                      : row.entry.file}
                  </text>
                  <text fg={statusColor(theme, statusLetter(row.entry.status))}>
                    {statusLetter(row.entry.status)}{" "}
                  </text>
                  <text fg={theme.text.muted}>
                    +{row.entry.additions} −{row.entry.deletions}
                  </text>
                </box>
              )}
            </Show>
          )}
        </For>
      </scrollbox>
    </box>
  )
}
