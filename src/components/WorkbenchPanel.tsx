/** @jsxImportSource @opentui/solid */
import { createEffect, createMemo, createSignal, Show } from "solid-js"
import { generateSyntax } from "@opencode/theme/tui"
import type { Context, PanelInput } from "@opencode/plugin/tui/context"
import { PANEL_NAME } from "../config"
import { totalsByFile } from "../lib/parse"
import type { WorkbenchActions } from "../state/actions"
import { ChangesList, ExplorerList } from "./Lists"
import { DetailPane } from "./DetailPane"
import { HelpDialog } from "./HelpDialog"

const WIDE_MIN_WIDTH = 76
const SPLIT_MIN_WIDTH = 110

export function WorkbenchPanel(props: { ctx: Context; input: PanelInput; actions: WorkbenchActions }) {
  const ctx = props.ctx
  const theme = ctx.theme
  const state = props.actions.state
  const settings = props.actions.settings
  const actions = props.actions
  const [detailFocus, setDetailFocus] = createSignal(false)

  const syntaxStyle = createMemo(() => {
    void ctx.theme.text.base
    if (!settings.syntax) return undefined
    try {
      const generate = generateSyntax as unknown as (
        themeValue: unknown,
        owner: unknown,
      ) => unknown
      return generate(theme, (ctx.renderer as { nativeScene?: unknown }).nativeScene)
    } catch {
      return undefined
    }
  })

  createEffect(() => {
    if (props.input.name === PANEL_NAME && !props.input.focused) {
      try {
        props.input.focus()
      } catch {
        // Panel host handles focus races; retry happens on next render.
      }
    }
  })

  // Detail focus is a transient mode: drop it when the panel closes.
  createEffect(() => {
    if (props.input.name !== PANEL_NAME) setDetailFocus(false)
  })

  const wide = createMemo(() => props.input.width >= WIDE_MIN_WIDTH)
  const splitActive = createMemo(
    () => state.split && props.input.width >= SPLIT_MIN_WIDTH && state.mode === "diff",
  )
  const changeCount = createMemo(() => totalsByFile(state.statusByFile).count)
  const listWidth = createMemo(() =>
    wide() ? Math.max(28, Math.min(44, Math.floor(props.input.width * 0.32))) : "100%",
  )
  const roomy = createMemo(() => props.input.width >= 64)

  const showHelp = () => {
    ctx.ui.dialog.show(() => <HelpDialog ctx={ctx} />)
  }

  const footerHint = () => {
    if (state.mode === "edit") return "ctrl+s save · ctrl+r reload · esc cancel"
    if (detailFocus()) return "detail focus · j/k scroll · ctrl+o back · ? help"
    if (state.view === "explorer") {
      return state.root
        ? "j/k move · Enter preview · / filter · ? help"
        : "j/k move · Enter preview · e edit · ? help"
    }
    if (state.mode === "diff") return "pgup/pgdn scroll · ]/[ hunk · ctrl+f find · ? help"
    return "j/k file · Enter diff · p preview · / filter · ? help"
  }

  const promptFilter = async () => {
    const value = await ctx.ui.dialog.prompt({
      title: "Filter files",
      placeholder: "Type to filter the explorer tree",
      value: state.filter,
    })
    if (value !== undefined) actions.setFilter(value)
  }

  const promptChangeFilter = async () => {
    const value = await ctx.ui.dialog.prompt({
      title: "Filter changes",
      placeholder: "Type to filter changed files",
      value: state.changeFilter,
    })
    if (value !== undefined) actions.setChangeFilter(value)
  }

  ctx.keymap.layer(() => {
    const inPanel = props.input.name === PANEL_NAME
    const filtering = state.filter.length > 0 || state.changeFilter.length > 0
    return {
      // No `mode: "global"`: a global layer at this priority would swallow
      // keys (arrows/Enter) that dialogs like the revision picker need.
      // The default layer scope is active while the panel owns input.
      // While editing, this layer steps aside so keystrokes reach the editor
      // (EditPane owns its own save/cancel layer meanwhile).
      priority: 20,
      enabled: () => inPanel && state.mode !== "edit",
      bindings: [
        "explorer-changes.close",
        "explorer-changes.clear-filter",
        "explorer-changes.switch-view",
        "explorer-changes.next",
        "explorer-changes.prev",
        "explorer-changes.open",
        "explorer-changes.expand",
        "explorer-changes.collapse",
        "explorer-changes.compare",
        "explorer-changes.edit",
        "explorer-changes.toggle-split",
        "explorer-changes.toggle-wrap",
        "explorer-changes.toggle-syntax",
        "explorer-changes.decoration",
        "explorer-changes.changed-only",
        "explorer-changes.fullscreen",
        "explorer-changes.refresh",
        "explorer-changes.filter",
        "explorer-changes.scope",
        "explorer-changes.base",
        "explorer-changes.next-hunk",
        "explorer-changes.previous-hunk",
        "explorer-changes.scroll-page-up",
        "explorer-changes.scroll-page-down",
        "explorer-changes.scroll-half-up",
        "explorer-changes.scroll-half-down",
        "explorer-changes.find",
        "explorer-changes.find-next",
        "explorer-changes.find-previous",
        "explorer-changes.preview",
        "explorer-changes.toggle-group",
        "explorer-changes.new-file",
        "explorer-changes.help",
        "explorer-changes.focus-detail",
        "explorer-changes.clear-find",
        "explorer-changes.close-q",
        "explorer-changes.open-in-changes",
        "explorer-changes.reveal-in-explorer",
        "explorer-changes.copy-path",
        "explorer-changes.copy-detail",
      ],
      commands: [
        {
          id: "explorer-changes.close",
          title: "Explorer Changes: Close Panel",
          group: "Explorer Changes",
          bind: "escape",
          enabled: !filtering && state.findQuery.length === 0 && !detailFocus(),
          run: () => actions.closePanel(),
        },
        {
          id: "explorer-changes.clear-filter",
          title: "Explorer Changes: Clear Filter",
          group: "Explorer Changes",
          bind: "escape",
          enabled: filtering,
          run: () => {
            actions.setFilter("")
            actions.setChangeFilter("")
          },
        },
        {
          id: "explorer-changes.clear-find",
          title: "Explorer Changes: Clear Find",
          group: "Explorer Changes",
          bind: "escape",
          enabled: !filtering && state.findQuery.length > 0,
          run: () => actions.setFindQuery(""),
        },
        {
          id: "explorer-changes.unfocus",
          title: "Explorer Changes: Focus List",
          group: "Explorer Changes",
          bind: "escape",
          enabled: !filtering && state.findQuery.length === 0 && detailFocus(),
          run: () => setDetailFocus(false),
        },
        {
          id: "explorer-changes.switch-view",
          title: "Explorer Changes: Switch View",
          group: "Explorer Changes",
          bind: "tab",
          run: () => {
            setDetailFocus(false)
            actions.setView(state.view === "explorer" ? "changes" : "explorer")
          },
        },
        {
          id: "explorer-changes.next",
          title: "Explorer Changes: Next",
          group: "Explorer Changes",
          bind: "j",
          run: () =>
            detailFocus()
              ? actions.scrollDetail?.(1)
              : state.view === "explorer"
                ? actions.navExplorer(1)
                : actions.navChange(1),
        },
        {
          id: "explorer-changes.next-down",
          title: "Explorer Changes: Next (Down)",
          group: "Explorer Changes",
          bind: "down",
          run: () =>
            detailFocus()
              ? actions.scrollDetail?.(1)
              : state.view === "explorer"
                ? actions.navExplorer(1)
                : actions.navChange(1),
        },
        {
          id: "explorer-changes.prev",
          title: "Explorer Changes: Previous",
          group: "Explorer Changes",
          bind: "k",
          run: () =>
            detailFocus()
              ? actions.scrollDetail?.(-1)
              : state.view === "explorer"
                ? actions.navExplorer(-1)
                : actions.navChange(-1),
        },
        {
          id: "explorer-changes.prev-up",
          title: "Explorer Changes: Previous (Up)",
          group: "Explorer Changes",
          bind: "up",
          run: () =>
            detailFocus()
              ? actions.scrollDetail?.(-1)
              : state.view === "explorer"
                ? actions.navExplorer(-1)
                : actions.navChange(-1),
        },
        {
          id: "explorer-changes.open",
          title: "Explorer Changes: Open Selected",
          group: "Explorer Changes",
          bind: "return",
          run: () => actions.openSelected(),
        },
        {
          id: "explorer-changes.expand",
          title: "Explorer Changes: Expand/Open",
          group: "Explorer Changes",
          bind: "right",
          run: () => actions.openSelected(),
        },
        {
          id: "explorer-changes.collapse",
          title: "Explorer Changes: Collapse",
          group: "Explorer Changes",
          bind: "left",
          run: () => {
            if (state.view === "explorer") {
              const path = state.selectedPath
              if (path && state.expanded[path] === true) actions.toggleFolder(path)
            }
          },
        },
        {
          id: "explorer-changes.compare",
          title: "Explorer Changes: Compare Revisions",
          group: "Explorer Changes",
          bind: "c",
          palette: true,
          enabled: !!state.root,
          run: () => void actions.compareSelected(),
        },
        {
          id: "explorer-changes.edit",
          title: "Explorer Changes: Edit File",
          group: "Explorer Changes",
          bind: "e",
          palette: true,
          run: () => actions.editSelected(),
        },
        {
          id: "explorer-changes.toggle-split",
          title: "Explorer Changes: Toggle Split View",
          group: "Explorer Changes",
          bind: "v",
          palette: true,
          enabled: state.mode === "diff" && !!state.root,
          run: () => actions.toggleSplit(),
        },
        {
          id: "explorer-changes.toggle-wrap",
          title: "Explorer Changes: Toggle Wrap",
          group: "Explorer Changes",
          bind: "w",
          palette: true,
          run: () => actions.toggleWrap(),
        },
        {
          id: "explorer-changes.toggle-syntax",
          title: "Explorer Changes: Toggle Syntax Highlighting",
          group: "Explorer Changes",
          bind: "s",
          palette: true,
          run: () => actions.toggleSyntax(),
        },
        {
          id: "explorer-changes.decoration",
          title: "Explorer Changes: Cycle Status Decorations",
          group: "Explorer Changes",
          bind: "shift+s",
          palette: true,
          run: () => actions.cycleDecoration(),
        },
        {
          id: "explorer-changes.changed-only",
          title: "Explorer Changes: Toggle Changed Only",
          group: "Explorer Changes",
          bind: "shift+g",
          palette: true,
          run: () => actions.toggleChangedOnly(),
        },
        {
          id: "explorer-changes.fullscreen",
          title: "Explorer Changes: Toggle Fullscreen",
          group: "Explorer Changes",
          bind: "f",
          run: () => props.input.toggleFullscreen(),
        },
        {
          id: "explorer-changes.refresh",
          title: "Explorer Changes: Refresh",
          group: "Explorer Changes",
          bind: "r",
          run: () => void actions.refresh(),
        },
        {
          id: "explorer-changes.filter",
          title: "Explorer Changes: Filter Files",
          group: "Explorer Changes",
          bind: "/",
          run: () => {
            if (state.view === "changes") {
              void promptChangeFilter()
              return
            }
            void promptFilter()
          },
        },
        {
          id: "explorer-changes.find",
          title: "Explorer Changes: Find In File",
          group: "Explorer Changes",
          bind: "ctrl+f",
          enabled: state.mode === "preview" || state.mode === "diff",
          run: () => actions.detailFind?.(),
        },
        {
          id: "explorer-changes.scope",
          title: "Explorer Changes: Scope",
          group: "Explorer Changes",
          bind: "d",
          palette: true,
          enabled: !!state.root,
          run: () => void actions.pickScope(),
        },
        {
          id: "explorer-changes.base",
          title: "Explorer Changes: Base Branch",
          group: "Explorer Changes",
          bind: "b",
          palette: true,
          enabled: !!state.root,
          run: () => void actions.pickBase(),
        },
        {
          id: "explorer-changes.next-hunk",
          title: "Explorer Changes: Next Hunk",
          group: "Explorer Changes",
          bind: "]",
          enabled: state.mode === "diff",
          run: () => actions.stepHunk(1),
        },
        {
          id: "explorer-changes.previous-hunk",
          title: "Explorer Changes: Previous Hunk",
          group: "Explorer Changes",
          bind: "[",
          enabled: state.mode === "diff",
          run: () => actions.stepHunk(-1),
        },
        {
          id: "explorer-changes.scroll-page-up",
          title: "Explorer Changes: Scroll Detail Up",
          group: "Explorer Changes",
          bind: "pageup",
          run: () => actions.scrollDetail?.(-12),
        },
        {
          id: "explorer-changes.scroll-page-down",
          title: "Explorer Changes: Scroll Detail Down",
          group: "Explorer Changes",
          bind: "pagedown",
          run: () => actions.scrollDetail?.(12),
        },
        {
          id: "explorer-changes.scroll-half-up",
          title: "Explorer Changes: Scroll Detail Half Page Up",
          group: "Explorer Changes",
          bind: "ctrl+u",
          run: () => actions.scrollDetail?.(-8),
        },
        {
          id: "explorer-changes.scroll-half-down",
          title: "Explorer Changes: Scroll Detail Half Page Down",
          group: "Explorer Changes",
          bind: "ctrl+d",
          run: () => actions.scrollDetail?.(8),
        },
        {
          id: "explorer-changes.find-next",
          title: "Explorer Changes: Next Find Match",
          group: "Explorer Changes",
          bind: "n",
          run: () => actions.detailFindNext?.(1),
        },
        {
          id: "explorer-changes.find-previous",
          title: "Explorer Changes: Previous Find Match",
          group: "Explorer Changes",
          bind: "shift+n",
          run: () => actions.detailFindNext?.(-1),
        },
        {
          id: "explorer-changes.preview",
          title: "Explorer Changes: Preview File",
          group: "Explorer Changes",
          bind: "p",
          enabled: state.view === "changes",
          run: () => actions.previewSelectedChange(),
        },
        {
          id: "explorer-changes.toggle-group",
          title: "Explorer Changes: Toggle Change Group",
          group: "Explorer Changes",
          bind: "z",
          enabled: state.view === "changes",
          run: () => {
            const entry = state.changes.find(
              (change) => `${change.group}:${change.file}` === state.selectedChangeKey,
            )
            if (entry) actions.toggleGroup(entry.group)
          },
        },
        {
          id: "explorer-changes.new-file",
          title: "Explorer Changes: New File",
          group: "Explorer Changes",
          bind: "ctrl+n",
          enabled: state.view === "explorer",
          run: () => void actions.createFile(),
        },
        {
          id: "explorer-changes.help",
          title: "Explorer Changes: Show Help",
          group: "Explorer Changes",
          bind: "shift+/",
          run: showHelp,
        },
        {
          id: "explorer-changes.focus-detail",
          title: "Explorer Changes: Toggle Detail Focus",
          group: "Explorer Changes",
          bind: "ctrl+o",
          run: () => setDetailFocus((focused) => !focused),
        },
        {
          id: "explorer-changes.close-q",
          title: "Explorer Changes: Close Panel (q)",
          group: "Explorer Changes",
          bind: "q",
          run: () => actions.closePanel(),
        },
        {
          id: "explorer-changes.open-in-changes",
          title: "Explorer Changes: Open File In Changes",
          group: "Explorer Changes",
          bind: "shift+c",
          enabled: state.view === "explorer",
          run: () => actions.openInChanges(),
        },
        {
          id: "explorer-changes.reveal-in-explorer",
          title: "Explorer Changes: Reveal In Explorer",
          group: "Explorer Changes",
          bind: "x",
          enabled: state.view === "changes",
          run: () => actions.revealInExplorer(),
        },
        {
          id: "explorer-changes.copy-path",
          title: "Explorer Changes: Copy Path",
          group: "Explorer Changes",
          bind: "y",
          run: () => actions.copyPath(),
        },
        {
          id: "explorer-changes.copy-detail",
          title: "Explorer Changes: Copy Detail",
          group: "Explorer Changes",
          bind: "shift+y",
          run: () => actions.copyDetail(),
        },
      ],
    }
  })

  const actionChip = (label: string, fg: typeof theme.text.base, onClick: () => void) => (
    <box
      flexShrink={0}
      backgroundColor={theme.diff.background.context}
      onMouseDown={onClick}
    >
      <text fg={fg} wrapMode="none">
        {label}
      </text>
    </box>
  )

  return (
    <Show when={props.input.name === PANEL_NAME}>
      <box flexDirection="column" width="100%" height="100%" gap={1}>
          <box flexDirection="row" width="100%" gap={1}>
            <box
              onMouseDown={() => actions.setView("explorer")}
              backgroundColor={state.view === "explorer" ? theme.diff.background.context : undefined}
            >
              <text fg={theme.text.base} wrapMode="none">Explorer</text>
            </box>
            <box
              onMouseDown={() => actions.setView("changes")}
              backgroundColor={state.view === "changes" ? theme.diff.background.context : undefined}
            >
              <text fg={state.root ? theme.text.base : theme.text.muted} wrapMode="none">
                {state.root ? `Changes (${changeCount()})` : "Changes (no git)"}
              </text>
            </box>
            <box flexGrow={1} />
            <Show when={state.loading}>
              <text fg={theme.text.muted} wrapMode="none">Loading…</text>
            </Show>
            <Show when={state.branch}>
              <text fg={theme.text.muted} wrapMode="none">⎇ {state.branch}</text>
            </Show>
            <box onMouseDown={showHelp}>
              <text fg={theme.text.muted} wrapMode="none">[?]</text>
            </box>
          </box>
          <Show when={state.view === "changes" && state.root}>
            <box flexDirection="row" gap={1} height={1} flexShrink={0}>
              <box flexShrink={0} onMouseDown={() => void actions.pickScope()}>
                <text fg={theme.text.muted} wrapMode="none">
                  Diff:{" "}
                  {state.scope === "working"
                    ? "Working vs HEAD"
                    : state.scope === "unstaged"
                      ? "Unstaged vs index"
                      : state.scope === "staged"
                        ? "Staged vs HEAD"
                        : `Branch vs ${state.base}`}{" "}
                  [d]
                </text>
              </box>
              <box flexShrink={0} onMouseDown={() => void actions.pickBase()}>
                <text fg={theme.text.muted} wrapMode="none">
                  [base b]
                </text>
              </box>
            </box>
          </Show>
          {/* Always mounted (labels blank outside Explorer): a delayed
              <Show> insertion here does not repaint in the panel host. */}
          <box flexDirection="row" gap={1} height={1} flexShrink={0}>
            <box
              flexShrink={0}
              onMouseDown={() => actions.toggleChangedOnly()}
              backgroundColor={settings.changedOnly === true ? theme.diff.background.context : undefined}
            >
              <text fg={theme.text.muted} wrapMode="none">{state.view === "explorer" && state.root ? `[Changed${settings.changedOnly === true ? " ✓" : ""}]` : ""}</text>
            </box>
            <box
              flexShrink={0}
              onMouseDown={() => actions.toggleShowIgnored()}
              backgroundColor={settings.showIgnored !== false ? theme.diff.background.context : undefined}
            >
              <text fg={theme.text.muted} wrapMode="none">{state.view === "explorer" && state.root ? `[Ignored${settings.showIgnored !== false ? " ✓" : ""}]` : ""}</text>
            </box>
            <box
              flexShrink={0}
              onMouseDown={() => actions.toggleShowHidden()}
              backgroundColor={settings.showHidden !== false ? theme.diff.background.context : undefined}
            >
              <text fg={theme.text.muted} wrapMode="none">{state.view === "explorer" ? `[Hidden${settings.showHidden !== false ? " ✓" : ""}]` : ""}</text>
            </box>
            <box flexShrink={0} onMouseDown={() => actions.cycleDecoration()}>
              <text fg={theme.text.muted} wrapMode="none">{state.view === "explorer" && state.root ? `[deco:${settings.decorationMode ?? "default"}]` : ""}</text>
            </box>
          </box>

        <Show when={state.error}>
          <text fg={theme.text.feedback.error.base}>{state.error}</text>
        </Show>

        {/* One DetailPane instance for both views: switching views must not
            unmount the editor and drop an unsaved buffer. */}
        <box
          flexDirection={wide() ? "row" : "column"}
          gap={1}
          width="100%"
          flexGrow={1}
          minHeight={0}
        >
          <box
            width={listWidth()}
            height={wide() ? "100%" : 12}
            flexShrink={0}
            minWidth={0}
            onMouseDown={() => setDetailFocus(false)}
          >
            <Show
              when={state.view === "explorer"}
              fallback={<ChangesList ctx={ctx} actions={actions} />}
            >
              <ExplorerList ctx={ctx} actions={actions} />
            </Show>
          </box>
          <DetailPane
            ctx={ctx}
            actions={actions}
            syntaxStyle={syntaxStyle()}
            splitActive={splitActive()}
            compact={props.input.width < 110}
            focused={detailFocus()}
          />
        </box>

        {/* Clickable action bar (always mounted; labels blank when the action
            is not relevant to the current view/mode). Two rows so the core
            actions stay visible at side-panel widths. */}
        <box flexDirection="column" gap={0} flexShrink={0}>
          <box flexDirection="row" gap={1} height={1} flexShrink={0}>
            {actionChip(state.mode === "edit" ? "[Save ctrl+s]" : "", theme.text.feedback.success.base, () =>
              actions.requestSave?.(),
            )}
            {actionChip(state.mode === "edit" ? "[Cancel esc]" : "", theme.text.feedback.error.base, () =>
              actions.requestCancel?.(),
            )}
            {actionChip(state.mode !== "edit" ? "[edit e]" : "", theme.text.base, () =>
              actions.editSelected(),
            )}
            {actionChip(state.mode !== "edit" && state.root ? "[compare c]" : "", theme.text.base, () =>
              void actions.compareSelected(),
            )}
            {actionChip(
              state.mode !== "edit" && state.root && state.view === "changes" ? "[scope d]" : "",
              theme.text.base,
              () => void actions.pickScope(),
            )}
            {actionChip(
              roomy() && state.mode !== "edit" && state.root && state.view === "changes"
                ? "[base b]"
                : "",
              theme.text.base,
              () => void actions.pickBase(),
            )}
            {actionChip(
              state.mode !== "edit" && state.view === "changes" ? "[preview p]" : "",
              theme.text.base,
              () => actions.previewSelectedChange(),
            )}
            {actionChip(
              roomy() && state.mode !== "edit" && state.root && state.mode === "diff"
                ? `[${state.split ? "unified" : "split"} v]`
                : "",
              theme.text.base,
              () => actions.toggleSplit(),
            )}
          </box>
          <box flexDirection="row" gap={1} height={1} flexShrink={0}>
            {actionChip(
              roomy() && state.mode !== "edit" && state.view === "explorer"
                ? "[new ctrl+n]"
                : "",
              theme.text.muted,
              () => void actions.createFile(),
            )}
            {actionChip(state.mode !== "edit" ? "[filter /]" : "", theme.text.muted, () => {
              if (state.view === "changes") {
                void promptChangeFilter()
              } else {
                void promptFilter()
              }
            })}
            {actionChip(
              roomy() &&
                state.mode !== "edit" &&
                (state.mode === "preview" || state.mode === "diff")
                ? "[find ctrl+f]"
                : "",
              theme.text.muted,
              () => actions.detailFind?.(),
            )}
            {actionChip(
              roomy() && state.mode !== "edit" ? "[refresh r]" : "",
              theme.text.muted,
              () => void actions.refresh(),
            )}
            {actionChip(state.mode !== "edit" ? "[full f]" : "", theme.text.muted, () =>
              props.input.toggleFullscreen(),
            )}
            {actionChip(state.mode !== "edit" ? "[help ?]" : "", theme.text.muted, showHelp)}
            {actionChip(state.mode !== "edit" ? "[close esc]" : "", theme.text.muted, () =>
              actions.closePanel(),
            )}
          </box>
        </box>

        <text fg={theme.text.muted} wrapMode="none">
          {footerHint()}
        </text>
      </box>
    </Show>
  )
}
