/** @jsxImportSource @opentui/solid */
import { createEffect, createSignal, onCleanup, Show } from "solid-js"
import { defaultTextareaKeyBindings, type TextareaRenderable } from "@opentui/core"
import type { Context } from "@opencode/plugin/tui/context"
import { syntaxFiletype } from "../lib/parse"
import { tokenizeLine, type TokenKind } from "../lib/tokenize"
import type { WorkbenchActions } from "../state/actions"

/**
 * In-panel editor for a single working-tree file. Owns its keymap layer
 * (ctrl+s save, esc cancel with dirty confirmation) at a priority above the
 * panel layer, which disables itself while editing so typed characters and
 * navigation keys reach the textarea instead of panel commands.
 */
export function EditPane(props: { ctx: Context; actions: WorkbenchActions; syntaxStyle: unknown }) {
  const ctx = props.ctx
  const theme = ctx.theme
  const state = props.actions.state
  const settings = props.actions.settings
  const actions = props.actions

  const [dirty, setDirty] = createSignal(false)
  const [cursor, setCursor] = createSignal({ line: 1, col: 1 })
  let editor: TextareaRenderable | undefined

  const save = async () => {
    const text = editor?.plainText ?? state.editOriginal
    await actions.saveEdit(state.editFile, text)
  }

  const cancel = async () => {
    if (dirty()) {
      const confirmed = await ctx.ui.dialog.confirm({
        title: "Discard changes?",
        message: `${state.editFile} has unsaved changes. Discard them?`,
        label: { confirm: "Discard", cancel: "Keep editing" },
      })
      if (!confirmed) return
    }
    actions.cancelEdit()
  }

  // Let the panel footer action bar drive save/cancel by mouse.
  actions.requestSave = () => void save()
  actions.requestCancel = () => void cancel()
  actions.isEditDirty = () => dirty()
  onCleanup(() => {
    actions.requestSave = undefined
    actions.requestCancel = undefined
    actions.isEditDirty = undefined
    if (highlightTimer !== undefined) clearTimeout(highlightTimer)
    clearHighlights()
  })

  // Click/drag cursor placement: the edit buffer renderable only handles
  // scroll mouse events itself, so map clicks through EditorView's
  // local-selection API (handles scroll offset and wrapping). Absolute
  // coordinates are accepted by this host version; local is the fallback.
  let mouseAnchorAbs: { x: number; y: number } | undefined
  let mouseAnchorLocal: { x: number; y: number } | undefined
  const placeCursor = (event: { x: number; y: number; isDragging?: boolean }) => {
    const el = editor
    if (!el) return
    const localX = event.x - el.x
    const localY = event.y - el.y
    if (localX < 0 || localY < 0) return
    try {
      const view = el.editorView
      let handled = false
      if (event.isDragging && mouseAnchorAbs && mouseAnchorLocal) {
        handled =
          view.updateLocalSelection(
            mouseAnchorAbs.x,
            mouseAnchorAbs.y,
            event.x,
            event.y,
            undefined,
            undefined,
            true,
            true,
          ) ||
          view.updateLocalSelection(
            mouseAnchorLocal.x,
            mouseAnchorLocal.y,
            localX,
            localY,
            undefined,
            undefined,
            true,
            true,
          )
      } else {
        handled = view.setLocalSelection(event.x, event.y, event.x, event.y, undefined, undefined, true, true)
        if (!handled) {
          handled = view.setLocalSelection(localX, localY, localX, localY, undefined, undefined, true, true)
        }
        mouseAnchorAbs = { x: event.x, y: event.y }
        mouseAnchorLocal = { x: localX, y: localY }
      }
      if (handled) el.focus()
    } catch {
      // Editor destroyed mid-click (panel closed); ignore.
    }
  }

  // Editor syntax colouring: the host textarea has no tree-sitter
  // integration (unlike <code>/<diff>), so a cheap per-line tokenizer paints
  // tokens through the native highlight API (addHighlightByCharRange with a
  // stable hlRef for bulk clearing). The JS extmarks simulation does not
  // render on this host version.
  let highlightTypeId: number | undefined
  let highlightTimer: ReturnType<typeof setTimeout> | undefined

  const clearHighlights = () => {
    const el = editor
    if (!el || highlightTypeId === undefined || el.isDestroyed) return
    try {
      for (const mark of el.extmarks.getAllForTypeId(highlightTypeId)) el.extmarks.delete(mark.id)
    } catch {
      // Editor already torn down.
    }
  }

  const applyHighlights = () => {
    const el = editor
    if (!el || el.isDestroyed) return
    if (!settings.syntax) {
      clearHighlights()
      return
    }
    const style = props.syntaxStyle as
      | {
          getStyleId?: (name: string) => number | null | undefined
          resolveStyleId?: (name: string) => number | null | undefined
        }
      | undefined
    if (!style?.getStyleId && !style?.resolveStyleId) return
    const styleIdFor = (kind: TokenKind): number | undefined => {
      try {
        return style.getStyleId?.(kind) ?? undefined
      } catch {
        return undefined
      }
    }
    let typeId = highlightTypeId
    if (typeId === undefined) {
      try {
        typeId = el.extmarks.registerType("ec-highlight")
        highlightTypeId = typeId
      } catch {
        return
      }
    }
    clearHighlights()
    const text = el.plainText
    const lines = text.split("\n")
    if (text.length > 200_000 || lines.length > 3000) return
    const lang = syntaxFiletype(state.editFile)
    const tokState = { inBlockComment: false }
    let offset = 0
    for (const line of lines) {
      const tokens = tokenizeLine(line, lang, tokState)
      if (line.length <= 1000) {
        for (const token of tokens) {
          const styleId = styleIdFor(token.kind)
          if (!styleId) continue
          try {
            el.extmarks.create({
              start: offset + token.start,
              end: offset + token.end,
              styleId,
              priority: 10,
              typeId,
            })
          } catch {
            // Offset drifted (buffer changed mid-scan); next pass fixes it.
          }
        }
      }
      offset += line.length + 1
    }
  }

  const scheduleHighlight = () => {
    if (highlightTimer !== undefined) clearTimeout(highlightTimer)
    highlightTimer = setTimeout(() => {
      try {
        applyHighlights()
      } catch {
        // Highlights are cosmetic; never break editing.
      }
    }, 150)
  }

  createEffect(() => {
    void settings.syntax
    void props.syntaxStyle
    scheduleHighlight()
  })

  ctx.keymap.layer(() => ({
    priority: 30,
    enabled: () => state.mode === "edit",
    bindings: [
      "explorer-changes.edit-save",
      "explorer-changes.edit-cancel",
      "explorer-changes.edit-newline",
      "explorer-changes.edit-reload",
    ],
    commands: [
      {
        id: "explorer-changes.edit-save",
        title: "Explorer Changes: Save File",
        group: "Explorer Changes",
        bind: "ctrl+s",
        palette: true,
        run: () => void save(),
      },
      {
        id: "explorer-changes.edit-newline",
        title: "Explorer Changes: Insert Newline",
        group: "Explorer Changes",
        // The host base layer binds `return` (prompt submit) and would
        // swallow Enter before the focused textarea sees it; insert the
        // newline ourselves at editor priority.
        bind: "return",
        run: () => {
          editor?.editBuffer.newLine()
          setDirty((editor?.plainText ?? "") !== state.editOriginal)
        },
      },
      {
        id: "explorer-changes.edit-cancel",
        title: "Explorer Changes: Cancel Editing",
        group: "Explorer Changes",
        bind: "escape",
        run: () => void cancel(),
      },
      {
        id: "explorer-changes.edit-reload",
        title: "Explorer Changes: Reload File From Disk",
        group: "Explorer Changes",
        bind: "ctrl+r",
        run: () => void actions.reloadEdit(),
      },
    ],
  }))

  return (
    <box flexDirection="column" flexGrow={1} minHeight={0} minWidth={0} gap={1}>
      <box flexDirection="row" width="100%" height={1} flexShrink={0}>
        <text fg={dirty() ? theme.text.feedback.warning.base : theme.text.base} wrapMode="none" flexGrow={1}>
          {dirty() ? "● " : ""}
          {state.editFile}
          {dirty() ? " — unsaved changes" : ""}
        </text>
        <text fg={theme.text.muted} wrapMode="none">
          Ln {cursor().line}:{cursor().col}
        </text>
      </box>
      {/* Explicit actions on their own row: a hint appended to the filename
          line clips away at side-panel widths. Buttons are clickable and
          labeled with their shortcuts. */}
      <box flexDirection="row" width="100%" height={1} flexShrink={0} gap={1}>
        <box
          flexShrink={0}
          backgroundColor={theme.diff.background.context}
          onMouseDown={() => void save()}
        >
          <text fg={theme.text.feedback.success.base} wrapMode="none">
            [ Save · ctrl+s ]
          </text>
        </box>
        <box
          flexShrink={0}
          backgroundColor={theme.diff.background.context}
          onMouseDown={() => void cancel()}
        >
          <text fg={theme.text.feedback.error.base} wrapMode="none">
            [ Cancel · esc ]
          </text>
        </box>
        <box
          flexShrink={0}
          backgroundColor={theme.diff.background.context}
          onMouseDown={() => void actions.reloadEdit()}
        >
          <text fg={theme.text.muted} wrapMode="none">
            [ Reload · ctrl+r ]
          </text>
        </box>
      </box>
      {/* Keyed on editVersion so reload-from-disk remounts the buffer with
          the new initialValue. */}
      <Show when={state.editVersion} keyed>
        {(_version: number) => (
          <textarea
            initialValue={state.editOriginal}
            focused={true}
            onMouseDown={(event) => placeCursor(event)}
            onMouseUp={(event) => {
              // Release can hand focus back to the panel/prompt; re-place and
              // re-focus so the next keypress lands in the editor at the click.
              placeCursor(event)
              editor?.focus()
            }}
            onMouseDrag={(event) => placeCursor(event)}
            onMouseDragEnd={() => {
              mouseAnchorAbs = undefined
              mouseAnchorLocal = undefined
            }}
            width="100%"
            flexGrow={1}
            minHeight={0}
            wrapMode={settings.wrap ? "word" : "none"}
            textColor={theme.text.base}
            focusedTextColor={theme.text.base}
            // Registering the style on the buffer is required for extmark
            // styleIds to resolve; the colours themselves come from extmarks
            // (applyHighlights) since the textarea has no filetype/tree-sitter.
            syntaxStyle={settings.syntax ? (props.syntaxStyle as never) : undefined}
            keyBindings={[
              ...defaultTextareaKeyBindings,
              // Terminals report Enter under different key names; cover both so
              // Enter always inserts a newline instead of falling through to
              // whatever command layer sees it next.
              { name: "enter", action: "newline" },
              { name: "return", action: "newline" },
            ]}
            placeholder={state.editOriginal === "" ? "Empty file — start typing…" : undefined}
            placeholderColor={theme.text.muted}
            onContentChange={(value: unknown) => {
              const text = typeof value === "string" ? value : (editor?.plainText ?? "")
              setDirty(text !== state.editOriginal)
              scheduleHighlight()
            }}
            onCursorChange={(event: { line: number; visualColumn: number }) => {
              setCursor({ line: event.line + 1, col: event.visualColumn + 1 })
            }}
            ref={(el: TextareaRenderable) => {
              editor = el
              queueMicrotask(() => {
                try {
                  el.focus()
                } catch {
                  // Focus raced with panel close; the focused prop covers retry.
                }
                setDirty(false)
                scheduleHighlight()
              })
            }}
          />
        )}
      </Show>
    </box>
  )
}
