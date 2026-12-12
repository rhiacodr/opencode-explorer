import { REV_INDEX, REV_WORKING } from "../config"
import type { Scope } from "../types"

/** Human label for the Changes diff scope (header line and diff subtitle). */
export function scopeLabel(scope: Scope, base: string): string {
  switch (scope) {
    case "staged":
      return "Staged vs HEAD"
    case "unstaged":
      return "Unstaged vs index"
    case "branch":
      return `Branch vs ${base || "base"}`
    default:
      return "Working tree vs HEAD"
  }
}

/**
 * `git diff` expresses rev→working and rev→index directly. When the user
 * picks the opposite direction, keep the tokens git understands and ask for
 * a reversed patch (`git diff -R`) so the arrows match the selection.
 */
export function normalizeCompare(
  from: string,
  to: string,
): { from: string; to: string; reverse: boolean } {
  if (from === REV_WORKING && to !== REV_WORKING) {
    return { from: to, to: REV_WORKING, reverse: true }
  }
  if (from === REV_INDEX && to !== REV_WORKING && to !== REV_INDEX) {
    return { from, to, reverse: true }
  }
  return { from, to, reverse: false }
}

/**
 * Clamp a list cursor step. A negative index means "nothing selected": the
 * first step starts at the top (dir 1) or bottom (dir -1).
 */
export function stepIndex(length: number, index: number, dir: 1 | -1): number {
  if (length === 0) return -1
  if (index < 0) return dir === 1 ? 0 : length - 1
  return Math.min(length - 1, Math.max(0, index + dir))
}

/** What the next `Esc` should peel back in the panel. */
export type EscapeTarget = "filter" | "find" | "unfocus" | "close"

/**
 * Esc is layered: clear a list filter first, then find, then return key focus
 * to the list, and only then close the panel.
 */
export function escapeTarget(input: {
  filtering: boolean
  findActive: boolean
  detailFocus: boolean
}): EscapeTarget {
  if (input.filtering) return "filter"
  if (input.findActive) return "find"
  if (input.detailFocus) return "unfocus"
  return "close"
}

/** How the on-disk file relates to the buffer the editor opened. */
export type DiskState = "clean" | "missing" | "changed"

/**
 * Classify a file before saving. `undefined` means the file no longer exists;
 * otherwise a different body means an agent or another tool edited it since
 * the editor loaded it.
 */
export function classifyDiskState(
  onDisk: string | undefined,
  original: string,
): DiskState {
  if (onDisk === undefined) return "missing"
  return onDisk === original ? "clean" : "changed"
}
