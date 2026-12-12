import { describe, expect, test } from "bun:test"
import { tokenizeLine, type TokenizeState } from "../src/lib/tokenize"

const fresh = (): TokenizeState => ({ inBlockComment: false })

function kinds(line: string, lang = "typescript", state: TokenizeState = fresh()) {
  return tokenizeLine(line, lang, state).map((t) => [line.slice(t.start, t.end), t.kind] as const)
}

describe("tokenizeLine", () => {
  test("keywords, strings, numbers, comments, calls", () => {
    const tokens = kinds(`const total = calculate(42) + "hi" // done`)
    expect(tokens).toContainEqual(["const", "keyword"])
    expect(tokens).toContainEqual(["calculate", "function"])
    expect(tokens).toContainEqual(["42", "number"])
    expect(tokens).toContainEqual(['"hi"', "string"])
    expect(tokens).toContainEqual(["// done", "comment"])
  })

  test("types are capitalized identifiers", () => {
    expect(kinds(`let p: PanelProps = make()`)).toContainEqual(["PanelProps", "type"])
  })

  test("block comments span lines via state", () => {
    const state = fresh()
    const first = tokenizeLine("/* start", "typescript", state)
    expect(first[0]?.kind).toBe("comment")
    expect(state.inBlockComment).toBe(true)
    const second = tokenizeLine("still comment */ const x = 1", "typescript", state)
    expect(second[0]).toMatchObject({ start: 0, kind: "comment" })
    expect(second.some((t) => t.kind === "keyword")).toBe(true)
    expect(state.inBlockComment).toBe(false)
  })

  test("hash comments only for hash languages", () => {
    expect(kinds("#!/usr/bin/env python", "python")[0]?.[1]).toBe("comment")
    expect(kinds("color: #fff", "css").some(([, k]) => k === "comment")).toBe(false)
  })

  test("strings with escapes stay one token", () => {
    expect(kinds(`const s = "a\\"b"`)).toContainEqual(['"a\\"b"', "string"])
  })

  test("hex and float numbers", () => {
    const tokens = kinds("0xFF 3.14 1e5")
    expect(tokens.map(([text]) => text)).toEqual(["0xFF", "3.14", "1e5"])
    expect(tokens.every(([, kind]) => kind === "number")).toBe(true)
  })
})
