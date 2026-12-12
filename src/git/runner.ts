import type { Context } from "@opencode/plugin/tui/context"
import { shellQuote } from "../lib/parse"

const POLL_MS = 100
const TIMEOUT_MS = 30000

export interface ShellResult {
  exit: number | undefined
  output: string
}

export interface GitRunner {
  enqueue<T>(op: () => Promise<T>): Promise<T>
  /** Run a full shell command string at the session location, queued. */
  run(command: string): Promise<ShellResult>
  /** Run `git -C <root> <args>` (or plain `git <args>` before root is known). */
  runGit(args: string, root: string | undefined): Promise<ShellResult>
}

/**
 * Serialized shell runner over `client.shell`. Commands run server-side at
 * the session location (so they also work against a remote server whose
 * workspace is local to it). Every command this plugin issues is read-only
 * (`git status/diff/log/ls-files/show`, `cat`, `head`); callers must pass
 * validated revisions and shell-quoted paths (see lib/parse).
 */
export function createGitRunner(ctx: Context, directory: () => string): GitRunner {
  let queue: Promise<void> = Promise.resolve()
  const enqueue = <T,>(op: () => Promise<T>): Promise<T> => {
    const run = queue.then(op)
    queue = run.then(
      () => undefined,
      () => undefined,
    )
    return run
  }

  const run = async (command: string): Promise<ShellResult> => {
    const location = { directory: directory() }
    const created = await ctx.client.shell.create({
      location,
      command,
      cwd: location.directory,
      timeout: TIMEOUT_MS,
    })
    const id = created.data.id
    try {
      let final = await ctx.client.shell.get({ id, location })
      for (
        let elapsed = 0;
        final.data.status === "running" && elapsed < TIMEOUT_MS;
        elapsed += POLL_MS
      ) {
        await new Promise((resolve) => setTimeout(resolve, POLL_MS))
        final = await ctx.client.shell.get({ id, location })
      }
      if (final.data.status === "running") {
        throw new Error(`Command timed out after ${TIMEOUT_MS / 1000}s`)
      }
      const out = await ctx.client.shell.output({ id, location })
      return { exit: final.data.exit, output: out.data.output }
    } finally {
      await ctx.client.shell.remove({ id, location }).catch(() => {})
    }
  }

  const runGit = async (args: string, root: string | undefined): Promise<ShellResult> =>
    run(root ? `git -C ${shellQuote(root)} ${args}` : `git ${args}`)

  return { enqueue, run, runGit }
}
