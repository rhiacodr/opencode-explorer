import type { WorkbenchSettings } from "../types"

/** The subset of settings that plugin options can pin at startup. */
export type SettingsPatch = Partial<
  Pick<
    WorkbenchSettings,
    "view" | "showIgnored" | "showHidden" | "changedOnly" | "syntax" | "wrap" | "decorationMode"
  >
>

const BOOLEAN_KEYS = ["showIgnored", "showHidden", "changedOnly", "syntax", "wrap"] as const

/**
 * Parse the plugin options that mirror persisted panel settings. Unknown
 * keys and wrongly-typed values are ignored rather than failing startup, so
 * a typo in `cli.json` cannot take the whole TUI down.
 */
export function settingsFromOptions(
  options: Readonly<Record<string, unknown>>,
): SettingsPatch {
  const patch: SettingsPatch = {}
  if (options.view === "changes" || options.view === "explorer") {
    patch.view = options.view
  }
  for (const key of BOOLEAN_KEYS) {
    const value = options[key]
    if (typeof value === "boolean") patch[key] = value
  }
  const mode = options.decorationMode
  if (mode === "default" || mode === "full" || mode === "off") {
    patch.decorationMode = mode
  }
  return patch
}
