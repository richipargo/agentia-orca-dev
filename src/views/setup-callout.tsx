import { Button, Callout, Code, Row, Stack, Text } from 'orca'
import type { CopadoError } from '../protocol'

function titleForError(code: CopadoError['code']): string {
  switch (code) {
    case 'CLI_NOT_FOUND':
      return 'Agentia CLI not found'
    case 'AUTH_REQUIRED':
      return 'Copado authentication required'
    case 'STORY_NOT_FOUND':
      return 'User Story not found'
    case 'INVALID_BRANCH_PATTERN':
      return 'Invalid branch pattern'
    case 'REMOTE_WORKSPACE':
      return 'Local workspace required'
    case 'TIMEOUT':
      return 'Copado request timed out'
    case 'INVALID_JSON':
      return 'Unexpected CLI output'
    default:
      return 'Copado CLI error'
  }
}

export function SetupCallout({
  error,
  onRetry
}: {
  error: CopadoError
  onRetry?: () => void
}) {
  const isWarning =
    error.code === 'CLI_NOT_FOUND' ||
    error.code === 'AUTH_REQUIRED' ||
    error.code === 'STORY_NOT_FOUND' ||
    error.code === 'REMOTE_WORKSPACE'

  return (
    <Callout
      tone={isWarning ? 'warning' : 'danger'}
      icon={isWarning ? 'warning' : 'error'}
      title={titleForError(error.code)}
    >
      <Stack gap="xs">
        <Text size="sm">{error.message}</Text>
        {error.hint ? (
          <Text size="xs" muted>
            {error.hint}
          </Text>
        ) : null}
        {error.command ? <Code block>{error.command}</Code> : null}
        {onRetry ? (
          <Row gap="xs">
            <Button size="xs" variant="outline" icon="refresh" onPress={onRetry}>
              Retry
            </Button>
          </Row>
        ) : null}
      </Stack>
    </Callout>
  )
}
