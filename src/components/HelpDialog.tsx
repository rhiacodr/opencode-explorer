/** @jsxImportSource @opentui/solid */
import { For } from "solid-js"
import type { Context } from "@opencode/plugin/tui/context"
import { COMMAND_ID } from "../config"

interface Section {
  title: string
  rows: [string, string][]
}

/**
 * In-panel help, rendered through `ctx.ui.dialog.show`. Shortcut labels are
 * static because every binding except the panel toggle is fixed; the toggle
 * is resolved from the registered keymap so a custom `keybind` option shows
 * up correctly.
 */
export function HelpDialog(props: { ctx: Context }) {
  const theme = props.ctx.theme
  const toggle = () => {
    const shortcuts = props.ctx.keymap.shortcuts(COMMAND_ID)
    return shortcuts.length > 0 ? shortcuts.join(" / ") : "ctrl+g"
  }

  const sections = (): Section[] => [
    {
      title: "Panel",
      rows: [
        [toggle(), "Open / close the Explorer + Changes panel"],
        ["/explorer-changes", "Open the panel from the prompt (alias /ec)"],
        ["tab", "Switch Explorer ⇄ Changes"],
        ["ctrl+o", "Move j/k between the list and the detail pane"],
        ["esc", "Clear filter → find → detail focus → close"],
        ["q", "Close the panel"],
        ["f", "Toggle fullscreen"],
        ["r", "Refresh git status and the file tree"],
        ["?", "Show this help"],
      ],
    },
    {
      title: "Explorer",
      rows: [
        ["j / k, ↑ / ↓", "Move the selection"],
        ["enter / →", "Preview a file; expand or collapse a folder"],
        ["←", "Collapse the selected folder"],
        ["ctrl+n", "Create a new file and open it in the editor"],
        ["/", "Filter the tree by path"],
        ["C", "Open the selected changed file in Changes"],
        ["y", "Copy the selected path"],
        ["G", "Show changed files only"],
        ["S", "Cycle status decorations: default → full → off"],
      ],
    },
    {
      title: "Changes",
      rows: [
        ["j / k, ↑ / ↓", "Move between changed files"],
        ["enter / →", "Open the selected diff"],
        ["p", "Preview the selected file instead of its diff"],
        ["d", "Scope: working tree, unstaged, staged, or branch vs base"],
        ["b", "Pick the base branch"],
        ["z", "Collapse / expand the selected file's group"],
        ["/", "Filter changed files by path"],
        ["x", "Reveal the selected file in the Explorer"],
      ],
    },
    {
      title: "Preview / diff",
      rows: [
        ["pgup / pgdn, ctrl+u / ctrl+d", "Scroll the detail pane"],
        ["] / [", "Next / previous diff hunk"],
        ["v", "Toggle unified ⇄ split diff (wide panels)"],
        ["ctrl+f", "Find in the open file or diff"],
        ["n / N", "Next / previous find match"],
        ["s", "Toggle syntax highlighting"],
        ["w", "Toggle line wrap"],
        ["c", "Compare the file across revisions"],
        ["e", "Edit the file in the panel"],
        ["y / Y", "Copy the file path / the detail contents"],
      ],
    },
    {
      title: "Editing",
      rows: [
        ["ctrl+s", "Save the file"],
        ["ctrl+r", "Reload the file from disk"],
        ["ctrl+- / ctrl+.", "Undo / redo"],
        ["esc", "Cancel (confirms when there are unsaved changes)"],
        ["click / drag", "Place the cursor / select text"],
      ],
    },
    {
      title: "Markers",
      rows: [
        ["A M D R", "Added, modified, deleted, renamed (status color)"],
        ["[M]", "Staged-only change (bracketed badge)"],
        ["●3", "Three changed files under this folder"],
        ["[!!]", "Git-ignored entry (dimmed)"],
        ["D⧉", "Tracked file deleted from the working tree"],
        ["✓", "Clean file, shown in full decoration mode"],
      ],
    },
  ]

  return (
    <box flexDirection="column" width="100%" height="100%" gap={1}>
      <text fg={theme.text.base} wrapMode="none">
        Explorer Changes — keys
      </text>
      <scrollbox width="100%" flexGrow={1} minHeight={0} scrollY>
        <box flexDirection="column" gap={1}>
          <For each={sections()}>
            {(section) => (
              <box flexDirection="column">
                <text fg={theme.text.muted} wrapMode="none">
                  {section.title}
                </text>
                <For each={section.rows}>
                  {(row) => (
                    <box flexDirection="row" width="100%" gap={1}>
                      <text fg={theme.text.base} width={28} flexShrink={0} wrapMode="none">
                        {row[0]}
                      </text>
                      <text fg={theme.text.muted} flexGrow={1}>
                        {row[1]}
                      </text>
                    </box>
                  )}
                </For>
              </box>
            )}
          </For>
        </box>
      </scrollbox>
      <text fg={theme.text.muted} wrapMode="none">
        esc closes · mouse wheel scrolls
      </text>
    </box>
  )
}
