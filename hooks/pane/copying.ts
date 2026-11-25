/** What "Copy" asks of the engine. */
export interface CopyIo {
  /** Writes `text` to the clipboard of the machine (`pbcopy`). */
  pipe(text: string): Promise<{ exitCode: number; stderr: string }>
  /** Tells the person what became of the copy: nothing in the pane can. */
  say(message: string): unknown
}

const messageOf = (error: unknown): string =>
  error instanceof Error ? error.message : String(error)

/** Copies a command the pane proposes, and says whether it was copied. */
export const copyCommand = async (io: CopyIo, command: string): Promise<void> => {
  try {
    const { exitCode, stderr } = await io.pipe(command)
    io.say(
      exitCode === 0
        ? 'Command copied'
        : `Wayfinder: the command was not copied (pbcopy exited ${exitCode}): ${stderr.trim()}`,
    )
  } catch (error) {
    io.say(`Wayfinder: the command was not copied: ${messageOf(error)}`)
  }
}
