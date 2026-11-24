import type { Register } from 'claude-code'

const PANE = 'maps'
const TITLE = 'Wayfinder'
const COMMAND = 'wayfinder-pane'

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await $.command.register({
      name: COMMAND,
      description: 'Open the Wayfinder pane',
    })

    return next(e)
  })

  on('command.run', { command: COMMAND }, async $ => {
    await $.ui.open({ id: PANE, title: TITLE })

    return { text: 'Wayfinder pane opened.' }
  })

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const { Box, Text } = $.ui.resolve(e)

    return (
      <Box flexDirection="column">
        <Text dimColor>No map</Text>
      </Box>
    )
  })
}
