/** Stable identifiers for the plugin, its panel, commands, and stores. */
export const PANEL_NAME = "opencode-explorer.workbench"
export const COMMAND_ID = "opencode-explorer.open"
export const STATE_STORE_KEY = "opencode-explorer-state"
export const SETTINGS_STORE_KEY = "opencode-explorer-settings"

/**
 * Default keybind. `<leader>e` is `prompt.editor` and `<leader>r` is
 * `session.redo` in OpenCode, so the plugin avoids the leader namespace
 * entirely and uses `ctrl+g` (the binding used by the demo recording).
 * Override with the `keybind` plugin option when registering the plugin.
 */
export const DEFAULT_KEYBIND = "ctrl+g"

/** Debounce before a Changes-view selection loads its diff. */
export const DIFF_LOAD_DEBOUNCE_MS = 200

export const MAX_DIFF_ROWS = 4000
export const MAX_PREVIEW_LINES = 2000
export const MAX_PREVIEW_CHARS = 262144
export const COMMITS_TO_FETCH = 30
export const BRANCHES_TO_FETCH = 100

/** Internal revision tokens that are not git revs. */
export const REV_WORKING = "__working__"
export const REV_INDEX = "__index__"
