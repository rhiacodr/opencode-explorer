import { readdir } from "node:fs/promises"
import { resolve } from "node:path"
import type { FsEntry } from "../types"
import { isSafeRelativePath } from "./parse"

const MAX_ENTRIES_PER_DIR = 5000

/**
 * List one directory of the lazy explorer tree. Entries come from the real
 * filesystem, so empty folders, ignored files, and dotfiles all appear;
 * callers decide what to filter. `.git` is always skipped, symlinks are
 * reported as files (never followed), and results are dirs-first sorted.
 */
export async function listDir(base: string, relative: string): Promise<FsEntry[]> {
  if (relative !== "" && !isSafeRelativePath(relative)) {
    throw new Error(`Invalid directory: ${relative}`)
  }
  const absolute = relative ? resolve(base, relative) : resolve(base)
  const dirents = await readdir(absolute, { withFileTypes: true })
  const entries: FsEntry[] = []
  for (const dirent of dirents) {
    if (dirent.name === ".git") continue
    const kind: FsEntry["kind"] =
      dirent.isDirectory() && !dirent.isSymbolicLink() ? "dir" : "file"
    entries.push({
      name: dirent.name,
      path: relative ? `${relative}/${dirent.name}` : dirent.name,
      kind,
    })
  }
  entries.sort((a, b) => {
    if (a.kind !== b.kind) return a.kind === "dir" ? -1 : 1
    return a.name.localeCompare(b.name)
  })
  return entries.slice(0, MAX_ENTRIES_PER_DIR)
}
