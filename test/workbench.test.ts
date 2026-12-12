import { describe, expect, test } from "bun:test"
import { REV_INDEX, REV_WORKING } from "../src/config"
import {
  classifyDiskState,
  escapeTarget,
  normalizeCompare,
  scopeLabel,
  stepIndex,
} from "../src/lib/workbench"

describe("scopeLabel", () => {
  test("names every scope", () => {
    expect(scopeLabel("working", "main")).toBe("Working tree vs HEAD")
    expect(scopeLabel("unstaged", "main")).toBe("Unstaged vs index")
    expect(scopeLabel("staged", "main")).toBe("Staged vs HEAD")
    expect(scopeLabel("branch", "main")).toBe("Branch vs main")
  })

  test("falls back when no base branch is known", () => {
    expect(scopeLabel("branch", "")).toBe("Branch vs base")
  })
})

describe("normalizeCompare", () => {
  test("working tree as the source is swapped and reversed", () => {
    expect(normalizeCompare(REV_WORKING, "HEAD")).toEqual({
      from: "HEAD",
      to: REV_WORKING,
      reverse: true,
    })
    expect(normalizeCompare(REV_WORKING, REV_INDEX)).toEqual({
      from: REV_INDEX,
      to: REV_WORKING,
      reverse: true,
    })
  })

  test("working tree as the target stays as picked", () => {
    expect(normalizeCompare("HEAD", REV_WORKING)).toEqual({
      from: "HEAD",
      to: REV_WORKING,
      reverse: false,
    })
    expect(normalizeCompare(REV_INDEX, REV_WORKING)).toEqual({
      from: REV_INDEX,
      to: REV_WORKING,
      reverse: false,
    })
  })

  test("index as the source of a rev comparison is reversed", () => {
    expect(normalizeCompare(REV_INDEX, "main")).toEqual({
      from: REV_INDEX,
      to: "main",
      reverse: true,
    })
    expect(normalizeCompare("main", REV_INDEX)).toEqual({
      from: "main",
      to: REV_INDEX,
      reverse: false,
    })
  })

  test("two revisions are diffed in the picked order", () => {
    expect(normalizeCompare("HEAD~2", "main")).toEqual({
      from: "HEAD~2",
      to: "main",
      reverse: false,
    })
  })
})

describe("escapeTarget", () => {
  test("peels filter → find → focus → close", () => {
    expect(escapeTarget({ filtering: true, findActive: true, detailFocus: true })).toBe("filter")
    expect(escapeTarget({ filtering: false, findActive: true, detailFocus: true })).toBe("find")
    expect(escapeTarget({ filtering: false, findActive: false, detailFocus: true })).toBe("unfocus")
    expect(escapeTarget({ filtering: false, findActive: false, detailFocus: false })).toBe("close")
  })
})

describe("classifyDiskState", () => {
  test("distinguishes clean, missing and externally changed files", () => {
    expect(classifyDiskState("same", "same")).toBe("clean")
    expect(classifyDiskState(undefined, "same")).toBe("missing")
    expect(classifyDiskState("agent edit", "same")).toBe("changed")
    expect(classifyDiskState("", "same")).toBe("changed")
  })
})

describe("stepIndex", () => {
  test("empty lists have no cursor", () => {
    expect(stepIndex(0, 0, 1)).toBe(-1)
    expect(stepIndex(0, -1, -1)).toBe(-1)
  })

  test("an unselected list starts at the top or bottom", () => {
    expect(stepIndex(5, -1, 1)).toBe(0)
    expect(stepIndex(5, -1, -1)).toBe(4)
  })

  test("steps and clamps at both ends", () => {
    expect(stepIndex(5, 2, 1)).toBe(3)
    expect(stepIndex(5, 2, -1)).toBe(1)
    expect(stepIndex(5, 4, 1)).toBe(4)
    expect(stepIndex(5, 0, -1)).toBe(0)
  })
})
