import { describe, expect, test } from "bun:test"
import { settingsFromOptions } from "../src/lib/options"

describe("settingsFromOptions", () => {
  test("an empty or unrelated option bag changes nothing", () => {
    expect(settingsFromOptions({})).toEqual({})
    expect(settingsFromOptions({ keybind: "ctrl+g", sidebar: false })).toEqual({})
  })

  test("accepts every supported option", () => {
    expect(
      settingsFromOptions({
        view: "changes",
        showIgnored: true,
        showHidden: false,
        changedOnly: true,
        syntax: false,
        wrap: false,
        decorationMode: "off",
      }),
    ).toEqual({
      view: "changes",
      showIgnored: true,
      showHidden: false,
      changedOnly: true,
      syntax: false,
      wrap: false,
      decorationMode: "off",
    })
  })

  test("ignores wrongly-typed and out-of-range values", () => {
    expect(
      settingsFromOptions({
        view: "diff",
        showIgnored: "yes",
        changedOnly: 1,
        decorationMode: "rainbow",
      }),
    ).toEqual({})
  })

  test("keeps valid fields when another field is invalid", () => {
    expect(settingsFromOptions({ view: "explorer", wrap: "nope" })).toEqual({
      view: "explorer",
    })
  })
})
