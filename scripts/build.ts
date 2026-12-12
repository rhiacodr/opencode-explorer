import { mkdir, rename, rm } from "node:fs/promises"
import { createSolidTransformPlugin } from "@opentui/solid/bun-plugin"

// OpenCode does not compile JSX inside node_modules, so the published package
// must ship a pre-compiled bundle. The Solid transform (not the JSX runtime)
// is required: a second Solid instance would freeze the UI.
//
// Build into a temp dir, then rename over dist/tui.js. Deleting dist first
// leaves dist/tui.js missing for the whole build, and any running TUI that
// reconciles in that window fails the plugin with ENOENT ("Plugin failed").
// A same-filesystem rename replaces the bundle atomically instead.
const tmpdir = "dist.tmp"
await rm(tmpdir, { recursive: true, force: true })

const result = await Bun.build({
  entrypoints: ["./src/tui.tsx"],
  outdir: `./${tmpdir}`,
  naming: "tui.js",
  target: "bun",
  format: "esm",
  packages: "external",
  plugins: [createSolidTransformPlugin({ moduleName: "@opentui/solid" })],
})

if (!result.success) {
  for (const log of result.logs) console.error(log)
  await rm(tmpdir, { recursive: true, force: true })
  process.exit(1)
}

const output = await Bun.file(`${tmpdir}/tui.js`).text()
if (output.includes("@opentui/solid/jsx-runtime") || output.includes("@opentui/solid/jsx-dev-runtime")) {
  console.error("dist/tui.js still uses the JSX runtime; the Solid transform did not run")
  await rm(tmpdir, { recursive: true, force: true })
  process.exit(1)
}

await mkdir("dist", { recursive: true })
await rename(`${tmpdir}/tui.js`, "dist/tui.js")
await rm(tmpdir, { recursive: true, force: true })
