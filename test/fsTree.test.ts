import { afterAll, beforeAll, describe, expect, test } from "bun:test"
import { mkdir, mkdtemp, rm, symlink, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { listDir } from "../src/lib/fsTree"

describe("listDir", () => {
  let base = ""

  beforeAll(async () => {
    base = await mkdtemp(join(tmpdir(), "ec-fstree-"))
    await mkdir(join(base, "src", "components"), { recursive: true })
    await mkdir(join(base, "empty-dir"))
    await mkdir(join(base, ".git"))
    await writeFile(join(base, "src", "a.ts"), "export {}\n")
    await writeFile(join(base, ".gitignore"), "ignored.log\n")
    await writeFile(join(base, "z.ts"), "export {}\n")
    await writeFile(join(base, ".git", "config"), "[core]\n")
    await symlink(join(base, "src", "a.ts"), join(base, "link.ts"))
  })

  afterAll(async () => {
    await rm(base, { recursive: true, force: true })
  })

  test("lists dirs first, skips .git, and reports symlinks as files", async () => {
    const entries = await listDir(base, "")
    expect(entries.map((e) => e.name)).toEqual(["empty-dir", "src", ".gitignore", "link.ts", "z.ts"])
    expect(entries.find((e) => e.name === "src")?.kind).toBe("dir")
    expect(entries.find((e) => e.name === "link.ts")?.kind).toBe("file")
    expect(entries.find((e) => e.name === ".git")).toBeUndefined()
  })

  test("lists nested directories with repo-relative paths", async () => {
    const entries = await listDir(base, "src")
    expect(entries.map((e) => e.path)).toEqual(["src/components", "src/a.ts"])
  })

  test("empty directories list as empty", async () => {
    expect(await listDir(base, "empty-dir")).toEqual([])
  })

  test("rejects traversal outside the base", async () => {
    await expect(listDir(base, "../outside")).rejects.toThrow("Invalid directory")
  })
})
