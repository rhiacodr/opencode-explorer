/** @jsxImportSource @opentui/solid */
import { Plugin } from "@opencode/plugin/tui"
import { untrack } from "solid-js"
import { COMMAND_ID, DEFAULT_KEYBIND } from "./config"
import { SidebarView } from "./components/SidebarView"
import { WorkbenchPanel } from "./components/WorkbenchPanel"
import { createActions } from "./state/actions"

export default Plugin.define({
  id: "opencode-explorer.cli",
  setup(ctx) {
    const actions = createActions(ctx)
    const bindOption = typeof ctx.options.keybind === "string" ? ctx.options.keybind : undefined
    const bindLabel = bindOption ?? DEFAULT_KEYBIND

    // Single reactive claim: SidebarView reads the shared memory store, so
    // the host repaints it as state changes (the shipped V2 sidebar-plugin
    // pattern). Re-registering the claim on every change duplicated it.
    const stopSidebar = ctx.ui.slot({
      append: "sidebar.content",
      render: () => <SidebarView ctx={ctx} actions={actions} bindLabel={bindLabel} />,
    })

    const stopPanel = ctx.ui.slot({
      append: "session.panel",
      render: (input) => <WorkbenchPanel ctx={ctx} input={input} actions={actions} />,
    })

    ctx.keymap.layer(() => ({
      mode: "global",
      priority: 15,
      commands: [
        {
          id: COMMAND_ID,
          title: "Explorer Changes: Toggle Panel",
          group: "Explorer Changes",
          bind: bindLabel,
          palette: true,
          slash: { name: "explorer-changes", aliases: ["ec", "workbench"] },
          run: () => actions.togglePanel(),
        },
      ],
    }))

    // Seed the persisted view on first load.
    untrack(() => {
      if (actions.settings.view === "changes" && actions.state.view === "explorer") {
        actions.setView("changes")
      }
    })

    void actions.refresh()

    return () => {
      stopSidebar()
      stopPanel()
      actions.dispose()
    }
  },
})
