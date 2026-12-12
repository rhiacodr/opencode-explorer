/** @jsxImportSource @opentui/solid */
import { createMemo, For, Show } from "solid-js"
import type { Context } from "@opencode/plugin/tui/context"
import { COMMAND_ID } from "../config"
import { statusLetter, totalsByFile } from "../lib/parse"
import type { WorkbenchActions } from "../state/actions"

/** Fallback before the keymap registers the shortcut: "<leader>r" →
 *  "ctrl+x then r"; anything else is shown as configured. */
function leaderSequenceLabel(bind: string): string {
  const match = /^<leader>(.+)$/.exec(bind)
  return match ? `ctrl+x then ${match[1]}` : bind
}

export function SidebarView(props: { ctx: Context; actions: WorkbenchActions; bindLabel: string }) {
  const theme = props.ctx.theme
  const state = props.actions.state

  const totals = createMemo(() => totalsByFile(state.statusByFile))
  const uniqueChangeCount = createMemo(() => new Set(state.changes.map((entry) => entry.file)).size)
  const shortcutLabel = () => {
    const shortcuts = props.ctx.keymap.shortcuts(COMMAND_ID)
    return shortcuts.length > 0
      ? shortcuts.join(" / ")
      : leaderSequenceLabel(props.bindLabel)
  }
  const topChanges = createMemo(() => {
    const seen = new Set<string>()
    const entries: typeof state.changes = []
    for (const entry of state.changes) {
      if (seen.has(entry.file)) continue
      seen.add(entry.file)
      entries.push(entry)
      if (entries.length >= 8) break
    }
    return entries
  })

  return (
    <box flexDirection="column" gap={0} width="100%">
      <box flexDirection="row" width="100%" onMouseDown={() => props.actions.openPanel("explorer")}>
        <text fg={theme.text.muted} flexGrow={1}>
          Explorer
        </text>
        <Show when={state.branch}>
          <text fg={theme.text.muted}>⎇ {state.branch}</text>
        </Show>
      </box>

      <Show when={state.root}>
        <box flexDirection="row" width="100%" onMouseDown={() => props.actions.openPanel("changes")}>
          <text fg={theme.text.base} flexGrow={1}>
            Changes ({totals().count})
          </text>
          <Show when={totals().count > 0}>
            <text fg={theme.text.muted}>
              +{totals().additions} −{totals().deletions}
            </text>
          </Show>
        </box>
      </Show>

      <Show when={state.loading && !state.loaded}>
        <text fg={theme.text.muted}>Loading…</text>
      </Show>
      <Show when={state.error}>
        <text fg={theme.text.muted}>{state.error}</text>
      </Show>
      <Show when={state.root && !state.loading && !state.error && state.changes.length === 0}>
        <text fg={theme.text.muted}>Working tree clean</text>
      </Show>

      <For each={topChanges()}>
        {(entry) => (
          <box
            flexDirection="row"
            width="100%"
            onMouseDown={() => props.actions.openPanel("changes", entry.file)}
          >
            <text fg={theme.text.muted} flexGrow={1}>
              • {entry.file}
            </text>
            <text
              fg={
                entry.status === "added"
                  ? theme.text.feedback.success.base
                  : entry.status === "deleted"
                    ? theme.text.feedback.error.base
                    : theme.text.feedback.warning.base
              }
            >
              {statusLetter(entry.status)}
            </text>
          </box>
        )}
      </For>

      <Show when={uniqueChangeCount() > topChanges().length}>
        <text fg={theme.text.muted} wrapMode="none">
          +{uniqueChangeCount() - topChanges().length} more in Changes
        </text>
      </Show>

      {/* Human-readable, clickable hint. A `<leader>X` keybind is a
          SEQUENCE (press the leader, release, then X) — not a chord. */}
      <box width="100%" onMouseDown={() => props.actions.togglePanel()}>
        <text fg={theme.text.muted} wrapMode="none">
          {`open panels: ${shortcutLabel()} (or click here)`}
        </text>
      </box>
    </box>
  )
}
