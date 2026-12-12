// Local-development entrypoint: OpenCode resolves a local plugin directory
// as `<dir>/tui` and compiles this file (and the .tsx it re-exports) on the
// fly. The published npm package instead exposes the pre-compiled
// `dist/tui.js` through the "./tui" export in package.json.
export { default } from "./src/tui.tsx"
