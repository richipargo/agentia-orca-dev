import {
  Badge,
  Box,
  Button,
  Callout,
  Card,
  Code,
  CodeView,
  Collapsible,
  EmptyState,
  Heading,
  IconButton,
  Input,
  KeyValue,
  Markdown,
  RelativeTime,
  Row,
  Skeleton,
  Stack,
  Text,
  Toolbar,
  read,
  set,
  shell,
  type KeyValueItem
} from 'orca'
import type { ActiveStoryResponse, CopadoWorkItem } from '../protocol'
import {
  actionBusy,
  activeLoading,
  fetchActiveWorkStatus,
  linkWorkspaceStory,
  loadActive,
  manualLinkDraft,
  renameActiveWorkspace,
  runTerminalCliAction,
  unlinkWorkspaceStory,
  workStatusError,
  workStatusLoading,
  workStatusState
} from '../state'
import { buildSalesforceStoryUrl, formatHighlightLabel, formatIsoDate, statusTone } from '../ui-helpers'
import { SetupCallout } from './setup-callout'

function buildOverviewItems(story: CopadoWorkItem): KeyValueItem[] {
  const items: KeyValueItem[] = []
  const push = (label: string, value: string | number | boolean | null | undefined, code = false) => {
    if (value === null || value === undefined || value === '') return
    items.push({ label, value, ...(code ? { code: true } : {}) })
  }

  push('Status', story.status)
  push('Record Type', story.recordType)
  push('Project', story.projectName ?? story.project)
  push('Release', story.releaseName)
  push('Team', story.teamName)
  push('Theme', story.themeName)
  push('Epic', story.epic?.title ?? story.epic?.name)
  push('Feature', story.feature?.title ?? story.feature?.name)
  push('Assignee', story.assigneeName)
  push('Owner', story.owner)
  push('Points', story.points)
  push('Test Level', story.promotionTestLevel)
  push('Base Branch', story.baseBranch ?? story.releaseBaseBranch, true)
  push('Source Env', story.sourceEnvironment, true)
  push('Ahead / Behind', story.aheadBehind?.summary)
  push('Test Result', story.testResult?.summary)
  push('Latest Commit', formatIsoDate(story.latestCommitDate))
  push('Last Modified', formatIsoDate(story.lastModifiedDate))
  if (story.lastModifiedBy) push('Modified By', story.lastModifiedBy)
  push('External ID', story.externalId, true)

  for (const [apiName, value] of Object.entries(story.highlights)) {
    push(formatHighlightLabel(apiName), value)
  }

  return items
}

function buildPipelineItems(story: CopadoWorkItem): KeyValueItem[] {
  const items: KeyValueItem[] = [
    { label: 'Record ID', value: story.id, code: true },
    { label: 'Pipeline Active', value: story.pipelineActive },
    { label: 'Block Commits', value: story.pipelineBlockCommits },
    { label: 'Promote Change', value: story.promoteChange },
    { label: 'Promote & Deploy', value: story.promoteAndDeploy },
    { label: 'Has Apex Code', value: story.hasApexCode },
    { label: 'Min Apex Coverage', value: story.minimumApexCodeCoverage !== null ? `${story.minimumApexCodeCoverage}%` : null },
    { label: 'Excluded from CBM', value: story.excludedFromCbm }
  ]
  if (story.pipelineId) items.push({ label: 'Pipeline ID', value: story.pipelineId, code: true })
  if (story.releaseId) items.push({ label: 'Release ID', value: story.releaseId, code: true })
  return items.filter((item) => item.value !== null && item.value !== undefined)
}

export function CurrentStoryView({ data }: { data: ActiveStoryResponse | null }) {
  const loading = read(activeLoading)
  const busy = read(actionBusy)
  const statusData = read(workStatusState)
  const statusErr = read(workStatusError)
  const statusLoading = read(workStatusLoading)

  if (loading && !data) {
    return (
      <Stack gap="sm">
        <Skeleton shape="text" lines={2} label="Loading Copado story" />
        <Skeleton shape="block" label="Loading story details" />
        <Skeleton shape="text" lines={4} label="Loading requirements" />
      </Stack>
    )
  }

  if (!data || !data.workspace) {
    return (
      <EmptyState
        icon="folder"
        title="No workspace focused"
        description="Select a Git worktree in Orca to inspect its matched Copado User Story."
      />
    )
  }

  const { workspace, match, story, error } = data

  if (!match.storyId && error) {
    return (
      <Stack gap="sm">
        <SetupCallout error={error} onRetry={() => void loadActive(true)} />
      </Stack>
    )
  }

  if (!match.storyId) {
    const draft = read(manualLinkDraft)
    return (
      <Stack gap="md">
        <EmptyState
          icon="branch"
          title="No Copado story matched"
          description={
            workspace.branch
              ? `Branch "${workspace.branch}" does not match your branch pattern.`
              : 'This workspace has no Git branch.'
          }
        >
          {workspace.workspaceId ? (
            <Stack gap="xs">
              <Text size="xs" muted>
                Link a Copado User Story ID manually to track it on this workspace:
              </Text>
              <Row gap="xs">
                <Input
                  label="User Story ID"
                  labelHidden
                  placeholder="US-0635828"
                  value={draft}
                  onChange={(value) => set(manualLinkDraft, value)}
                  onSubmit={(value) => void linkWorkspaceStory(workspace.workspaceId!, value)}
                />
                <Button
                  size="sm"
                  icon="link"
                  disabled={busy || !draft.trim()}
                  onPress={() => void linkWorkspaceStory(workspace.workspaceId!, draft)}
                >
                  Link
                </Button>
              </Row>
            </Stack>
          ) : null}
        </EmptyState>
      </Stack>
    )
  }

  const salesforceUrl = story ? buildSalesforceStoryUrl(data.copadoOrgUrl, story.id) : null
  const customFieldItems: KeyValueItem[] = story
    ? story.customFields.slice(0, 200).map((f) => ({ label: f.label, value: f.value }))
    : []

  return (
    <Stack gap="md">
      <Stack gap="xs">
        <Row justify="between" align="center" wrap gap="xs">
          <Row gap="xs" align="center" wrap>
            <Badge tone="neutral">{match.storyId}</Badge>
            {story ? <Badge tone={statusTone(story.status)}>{story.status}</Badge> : null}
            {match.source === 'override' ? <Badge tone="accent">Linked</Badge> : null}
            {!workspace.isLocal ? <Badge tone="warning">Remote</Badge> : null}
          </Row>
          <Row gap="xs" align="center">
            {story ? <RelativeTime at={story.fetchedAt} format="short" muted /> : null}
            <IconButton
              icon="refresh"
              label="Refresh active story"
              size="xs"
              variant="ghost"
              disabled={loading || busy}
              onPress={() => void loadActive(true)}
            />
            {match.source === 'override' && workspace.workspaceId ? (
              <IconButton
                icon="close"
                label="Remove manual story link"
                size="xs"
                variant="ghost"
                disabled={busy}
                onPress={() => void unlinkWorkspaceStory(workspace.workspaceId!)}
              />
            ) : null}
          </Row>
        </Row>

        <Heading level={2}>{story ? story.title : match.storyId}</Heading>

        <Row gap="xs" align="center" wrap>
          <Text size="xs" muted truncate>
            Branch: {workspace.branch ?? 'none'}
          </Text>
          {loading ? <Badge tone="neutral">Syncing…</Badge> : null}
        </Row>
      </Stack>

      {error ? <SetupCallout error={error} onRetry={() => void loadActive(true)} /> : null}

      {!story && !error && loading ? (
        <Stack gap="sm">
          <Skeleton shape="block" label="Fetching User Story from Copado" />
          <Skeleton shape="text" lines={3} label="Loading metadata" />
        </Stack>
      ) : null}

      {story ? (
        <Stack gap="md">
          <Toolbar label="Story actions" gap="xs">
            {salesforceUrl ? (
              <Button
                size="xs"
                variant="outline"
                icon="open-external"
                onPress={() => void shell.openExternal(salesforceUrl)}
              >
                Open in Salesforce
              </Button>
            ) : null}
            {data.canRename && workspace.workspaceId ? (
              <Button
                size="xs"
                variant="outline"
                icon="edit"
                disabled={busy}
                onPress={() => void renameActiveWorkspace(workspace.workspaceId!, story.name)}
              >
                Rename Workspace
              </Button>
            ) : null}
            {workspace.workspaceId ? (
              <Button
                size="xs"
                variant="outline"
                icon="activity"
                disabled={statusLoading || !workspace.isLocal}
                tooltip={!workspace.isLocal ? 'Requires a local workspace' : 'Run agentia cicd work status --json'}
                onPress={() => void fetchActiveWorkStatus(workspace.workspaceId!)}
              >
                {statusLoading ? 'Checking…' : 'Work Status'}
              </Button>
            ) : null}
          </Toolbar>

          {story.acceptanceCriteria ? (
            <Card title="Acceptance Criteria">
              <Text size="sm">{story.acceptanceCriteria}</Text>
            </Card>
          ) : null}

          <Card title="Overview">
            <KeyValue label="User Story details" items={buildOverviewItems(story)} />
          </Card>

          {story.functionalRequirementsMarkdown ? (
            <Collapsible title="Functional Requirements" defaultOpen>
              <Markdown content={story.functionalRequirementsMarkdown} />
            </Collapsible>
          ) : null}

          {story.technicalSpecificationsMarkdown ? (
            <Collapsible title="Technical Specifications">
              <Markdown content={story.technicalSpecificationsMarkdown} />
            </Collapsible>
          ) : null}

          {customFieldItems.length > 0 ? (
            <Collapsible
              title={`Custom Fields (${story.customFields.length})`}
              description="Populated org-specific fields"
            >
              <KeyValue label="Custom fields" items={customFieldItems} />
            </Collapsible>
          ) : null}

          <Collapsible title="Pipeline & CLI Actions" description="Run Agentia commands in a workspace terminal">
            <Stack gap="sm">
              <KeyValue label="Pipeline metadata" items={buildPipelineItems(story)} />

              {statusErr ? <SetupCallout error={statusErr} /> : null}
              {statusData ? (
                <Callout tone="accent" icon="info" title="Latest Work Status">
                  <Stack gap="xs">
                    <Text size="sm">{statusData.summary}</Text>
                    <Text size="xs" muted>
                      Checked <RelativeTime at={statusData.fetchedAt} format="short" muted />
                    </Text>
                    <CodeView
                      label="Work status JSON"
                      language="json"
                      code={statusData.rawPreview}
                      maxHeight="sm"
                    />
                  </Stack>
                </Callout>
              ) : null}

              {data.canRunTerminal && workspace.workspaceId ? (
                <Box direction="column" gap="xs" padding="sm" border radius="md" background="muted">
                  <Text size="xs" weight="medium" muted>
                    Terminal Quick Actions
                  </Text>
                  <Row gap="xs" wrap>
                    <Button
                      size="xs"
                      variant="outline"
                      icon="terminal"
                      disabled={busy}
                      onPress={() => void runTerminalCliAction(workspace.workspaceId!, 'status')}
                    >
                      status
                    </Button>
                    <Button
                      size="xs"
                      variant="outline"
                      icon="search"
                      disabled={busy}
                      onPress={() => void runTerminalCliAction(workspace.workspaceId!, 'publish-dry-run')}
                    >
                      publish --dry-run
                    </Button>
                    <Button
                      size="xs"
                      variant="outline"
                      icon="play"
                      disabled={busy}
                      onPress={() => void runTerminalCliAction(workspace.workspaceId!, 'test')}
                    >
                      test
                    </Button>
                    <Button
                      size="xs"
                      variant="outline"
                      icon="upload"
                      disabled={busy}
                      onPress={() => void runTerminalCliAction(workspace.workspaceId!, 'publish')}
                    >
                      publish
                    </Button>
                    <Button
                      size="xs"
                      variant="outline"
                      icon="rocket"
                      disabled={busy}
                      onPress={() => void runTerminalCliAction(workspace.workspaceId!, 'submit')}
                    >
                      submit
                    </Button>
                  </Row>
                </Box>
              ) : (
                <Text size="xs" muted>
                  Terminal actions require a local workspace.
                </Text>
              )}

              {workspace.workspaceId ? (
                <Row gap="xs" align="center">
                  <Code>{`agentia cicd work get ${story.name} --json`}</Code>
                </Row>
              ) : null}
            </Stack>
          </Collapsible>

          <Collapsible title="Raw JSON" description="Redacted payload (empty custom fields omitted)">
            <CodeView label="Raw story JSON" language="json" code={story.rawPreview} maxHeight="md" />
          </Collapsible>
        </Stack>
      ) : null}
    </Stack>
  )
}
