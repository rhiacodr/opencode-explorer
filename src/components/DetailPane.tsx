/** @jsxImportSource @opentui/solid */
import { createEffect, createMemo, createSignal, For, onCleanup, Show } from "solid-js"
import type { Context } from "@opencode/plugin/tui/context"
import { MAX_DIFF_ROWS, MAX_PREVIEW_LINES } from "../config"
import { findMatchIndices, hunkRowIndices, splitPairs, stepMatch, syntaxFiletype } from "../lib/parse"
import type { WorkbenchActions } from "../state/actions"
import type { DiffRow, ScrollHandle, Theme } from "../types"
import { EditPane } from "./EditPane"

interface DetailPaneProps {
  ctx: Context
  actions: WorkbenchActions
  syntaxStyle: unknown
  splitActive: boolean
  /** Narrow panel: hide secondary header labels that would otherwise clip. */
  compact: boolean
}

function diffColors(theme: Theme, kind: DiffRow["kind"]) {
  switch (kind) {
    case "add":
      return { fg: theme.diff.text.added, bg: theme.diff.background.added }
    case "del":
      return { fg: theme.diff.text.removed, bg: theme.diff.background.removed }
    case "hunk":
      return { fg: theme.text.muted, bg: theme.diff.background.context }
    default:
      return { fg: theme.text.base, bg: theme.diff.background.context }
  }
}

function UnifiedRow(props: { theme: Theme; row: DiffRow; wrap: boolean }) {
  const theme = props.theme
  const row = props.row
  const colors = diffColors(theme, row.kind)
  const sign = row.kind === "add" ? "+" : row.kind === "del" ? "−" : row.kind === "hunk" ? "" : " "
  const gutter =
    row.kind === "hunk"
      ? " ".repeat(9)
      : `${String(row.oldLine ?? "").padStart(4)} ${String(row.newLine ?? "").padStart(4)} `
  return (
    <box flexDirection="row" width="100%">
      <text fg={theme.text.muted} width={10} flexShrink={0}>
        {gutter}
      </text>
      <text fg={colors.fg} bg={colors.bg} wrapMode={props.wrap ? "word" : "none"} flexGrow={1}>
        {sign}
        {row.text}
      </text>
    </box>
  )
}

function SplitCell(props: { theme: Theme; row: DiffRow | undefined; side: "left" | "right"; wrap: boolean }) {
  const theme = props.theme
  const row = props.row
  if (!row) {
    return (
      <box width="50%" flexShrink={1}>
        <text fg={theme.text.muted}> </text>
      </box>
    )
  }
  const colors = diffColors(theme, row.kind)
  const line = props.side === "left" ? row.oldLine : row.newLine
  const sign = row.kind === "del" && props.side === "left" ? "−" : row.kind === "add" && props.side === "right" ? "+" : " "
  return (
    <box flexDirection="row" width="50%" flexShrink={1}>
      <text fg={theme.text.muted} width={5} flexShrink={0}>
        {String(line ?? "").padStart(4)}
      </text>
      <text fg={colors.fg} bg={colors.bg} wrapMode={props.wrap ? "word" : "none"} flexGrow={1}>
        {sign}
        {row.text}
      </text>
    </box>
  )
}

export function DetailPane(props: DetailPaneProps) {
  const ctx = props.ctx
  const theme = ctx.theme
  const state = props.actions.state
  const settings = props.actions.settings

  let scrollEl: ScrollHandle | undefined
  const [hunkCursor, setHunkCursor] = createSignal(-1)
  const [findQuery, setFindQuery] = createSignal("")
  const [findMatches, setFindMatches] = createSignal<number[]>([])
  const [findCursor, setFindCursor] = createSignal(-1)

  const previewLines = createMemo(() =>
    state.previewText ? state.previewText.split("\n").slice(0, MAX_PREVIEW_LINES) : [],
  )
  const pairs = createMemo(() => (props.splitActive ? splitPairs(state.diffRows) : []))
  const hunks = createMemo(() => hunkRowIndices(state.diffRows))

  const detailLines = () => {
    if (state.mode === "preview") return previewLines()
    if (props.splitActive) {
      return pairs().map((pair) => `${pair.left?.text ?? ""} ${pair.right?.text ?? ""}`)
    }
    return state.diffRows.map((row) => row.text)
  }

  const scrollToRow = (row: number) => {
    setTimeout(() => {
      try {
        scrollEl?.scrollTo({ x: 0, y: Math.max(0, row - 3) })
      } catch {
        // Scroll target vanished (panel closed mid-flight); ignore.
      }
    }, 30)
  }

  const openFind = async () => {
    const value = await ctx.ui.dialog.prompt({
      title: "Find in file",
      placeholder: "Text to find",
      value: findQuery(),
    })
    if (value === undefined) return
    setFindQuery(value)
    const matches = findMatchIndices(detailLines(), value)
    setFindMatches(matches)
    if (matches.length === 0) {
      setFindCursor(-1)
      ctx.ui.toast.show({
        title: "Explorer Changes",
        message: `No matches for "${value}".`,
        variant: "warning",
      })
      return
    }
    const top = scrollEl?.scrollTop ?? 0
    const first = matches.find((index) => index >= top) ?? matches[0]
    setFindCursor(first)
    scrollToRow(first)
  }

  const findNext = (dir: 1 | -1) => {
    if (findQuery().length === 0 || findMatches().length === 0) {
      void openFind()
      return
    }
    const next = stepMatch(findMatches(), findCursor(), dir)
    if (next === undefined) return
    setFindCursor(next)
    scrollToRow(next)
  }

  const findPosition = () => {
    const at = findMatches().indexOf(findCursor())
    return at < 0 ? 0 : at + 1
  }

  props.actions.detailFind = () => void openFind()
  props.actions.detailFindNext = findNext
  props.actions.scrollDetail = (delta) => {
    const el = scrollEl
    if (!el) return
    try {
      if (el.scrollBy) el.scrollBy(delta)
      else el.scrollTo({ x: 0, y: Math.max(0, el.scrollTop + delta) })
    } catch {
      // Panel closed mid-scroll; ignore.
    }
  }
  onCleanup(() => {
    props.actions.detailFind = undefined
    props.actions.detailFindNext = undefined
    props.actions.scrollDetail = undefined
  })

  // Stale find state across file/mode switches is worse than no find state.
  createEffect(() => {
    void state.diffFile
    void state.selectedPath
    void state.patch
    void props.splitActive
    setFindQuery("")
    setFindMatches([])
    setFindCursor(-1)
  })

  const syntaxDiffActive = createMemo(
    () => settings.syntax && props.syntaxStyle !== undefined && state.mode === "diff" && state.patch !== "",
  )
  const syntaxPreviewActive = createMemo(
    () => settings.syntax && props.syntaxStyle !== undefined && state.mode === "preview" && state.previewText !== "",
  )

  // Reset the hunk cursor whenever a new patch arrives, then scroll on steps.
  createEffect(() => {
    void state.patch
    void state.diffFile
    setHunkCursor(-1)
  })
  createEffect(() => {
    const step = state.hunkStep
    if (step === 0) return
    const list = hunks()
    if (list.length === 0 || !scrollEl) return
    const next =
      state.hunkDir === 1
        ? Math.min(list.length - 1, hunkCursor() + 1)
        : Math.max(0, hunkCursor() < 0 ? 0 : hunkCursor() - 1)
    setHunkCursor(next)
    const target = list[next]
    setTimeout(() => {
      try {
        scrollEl?.scrollTo({ x: 0, y: Math.max(0, target) })
      } catch {
        // Scroll target vanished (panel closed mid-flight); ignore.
      }
    }, 30)
  })

  const title = createMemo(() => {
    if (state.mode === "edit") return state.editFile
    if (state.mode === "preview") return state.selectedPath
    return state.diffFile
  })
  const subtitle = createMemo(() => {
    if (state.mode === "edit") return state.editMessage
    if (state.mode === "preview") return state.previewMessage
    return state.diffMessage
  })

  return (
    <box flexDirection="column" flexGrow={1} minWidth={0} gap={1}>
      {/* Edit mode renders its own header (filename + Save/Cancel buttons). */}
      <Show when={state.mode !== "edit"}>
      <box flexDirection="row" gap={1} width="100%">
        <text fg={theme.text.base} flexGrow={1} wrapMode="none">
          {title() || "Nothing selected"}
        </text>
        <Show when={state.mode === "diff" && state.diffLabel && !props.compact}>
          <text fg={theme.text.muted} wrapMode="none">{state.diffLabel}</text>
        </Show>
        <Show when={state.mode === "diff"}>
          <text fg={theme.text.muted} wrapMode="none">
            +{state.diffAdditions} −{state.diffDeletions}
          </text>
        </Show>
        <Show when={state.mode === "diff" && hunks().length > 0}>
          <text fg={theme.text.muted} wrapMode="none">
            hunk {hunkCursor() < 0 ? "–" : hunkCursor() + 1}/{hunks().length}
          </text>
        </Show>
        <Show when={findQuery()}>
          <text fg={theme.text.muted} wrapMode="none">
            find {findPosition()}/{findMatches().length}
          </text>
        </Show>
        <Show when={!props.compact && state.mode !== "edit" && state.root}>
          <text fg={theme.text.muted} wrapMode="none">[c compare]</text>
        </Show>
        <Show when={!props.compact && state.mode === "preview"}>
          <text fg={theme.text.muted} wrapMode="none">[e edit]</text>
        </Show>
      </box>
      </Show>

      <Show when={state.mode === "edit"}>
        <EditPane ctx={ctx} actions={props.actions} syntaxStyle={props.syntaxStyle} />
      </Show>

      <Show when={state.loading && !state.previewText && state.mode === "preview"}>
        <text fg={theme.text.muted}>Loading…</text>
      </Show>

      <Show when={!state.loading || state.previewText || state.patch}>
        <Show when={subtitle()}>
          <text fg={theme.text.muted}>{subtitle()}</text>
        </Show>

        <Show when={state.mode === "preview" && syntaxPreviewActive()}>
          <scrollbox
            width="100%"
            flexGrow={1}
            minHeight={0}
            scrollY
            ref={(el: ScrollHandle) => {
              scrollEl = el
            }}
          >
            <code
              content={state.previewText}
              filetype={syntaxFiletype(state.selectedPath)}
              syntaxStyle={props.syntaxStyle as never}
              wrapMode={settings.wrap ? "word" : "none"}
            />
          </scrollbox>
        </Show>

        <Show when={state.mode === "preview" && !syntaxPreviewActive()}>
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
            <For each={previewLines()}>
              {(line, index) => (
                <box flexDirection="row" width="100%">
                  <text fg={theme.text.muted} width={5} flexShrink={0}>
                    {String(index() + 1).padStart(4)}
                  </text>
                  <text fg={theme.text.base} wrapMode={settings.wrap ? "word" : "none"} flexGrow={1}>
                    {line === "" ? " " : line}
                  </text>
                </box>
              )}
            </For>
          </scrollbox>
        </Show>

        <Show when={state.mode === "diff" && syntaxDiffActive()}>
          <scrollbox
            width="100%"
            flexGrow={1}
            minHeight={0}
            scrollY
            ref={(el: ScrollHandle) => {
              scrollEl = el
            }}
          >
            <diff
              diff={state.patch}
              view={props.splitActive ? "split" : "unified"}
              filetype={syntaxFiletype(state.diffFile)}
              syntaxStyle={props.syntaxStyle}
              showLineNumbers
              wrapMode={settings.wrap ? "word" : "none"}
              fg={theme.text.base}
              addedBg={theme.diff.background.added}
              removedBg={theme.diff.background.removed}
              contextBg={theme.diff.background.context}
              addedSignColor={theme.diff.text.added}
              removedSignColor={theme.diff.text.removed}
              lineNumberFg={theme.text.muted}
            />
          </scrollbox>
        </Show>

        <Show when={state.mode === "diff" && !syntaxDiffActive() && !props.splitActive}>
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
            <For each={state.diffRows}>
              {(row) => <UnifiedRow theme={theme} row={row} wrap={settings.wrap} />}
            </For>
          </scrollbox>
        </Show>

        <Show when={state.mode === "diff" && !syntaxDiffActive() && props.splitActive}>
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
            <For each={pairs()}>
              {(pair) => (
                <box flexDirection="row" width="100%">
                  <SplitCell theme={theme} row={pair.left} side="left" wrap={settings.wrap} />
                  <SplitCell theme={theme} row={pair.right} side="right" wrap={settings.wrap} />
                </box>
              )}
            </For>
          </scrollbox>
        </Show>

        <Show when={state.diffTruncated}>
          <text fg={theme.text.muted}>… diff truncated ({MAX_DIFF_ROWS} rows)</text>
        </Show>
      </Show>
    </box>
  )
}
