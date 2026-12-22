import {
  Badge,
  Box,
  Button,
  Code,
  EmptyState,
  Field,
  IconButton,
  Input,
  Row,
  Select,
  Skeleton,
  Stack,
  Switch,
  Table,
  Text,
  read,
  set,
  type TableColumn,
  type TableRow
} from 'orca'
import {
  backlogAssignedOnly,
  backlogLoading,
  backlogSearch,
  backlogState,
  backlogStatusFilter,
  branchSlugDraft,
  createWorktreeForStory,
  creatingWorktree,
  loadBacklog,
  openWorkspaceById,
  selectedBacklogStory,
  selectedProjectId
} from '../state'
import { previewBranchName, statusTone } from '../ui-helpers'
import { SetupCallout } from './setup-callout'

const COLUMNS: TableColumn[] = [
  { key: 'name', label: 'Story', width: 'sm' },
  { key: 'title', label: 'Title', minWidth: 'md' },
  { key: 'status', label: 'Status', width: 'sm' },
  { key: 'project', label: 'Project', width: 'sm', hideBelow: 'md' },
  { key: 'worktree', label: 'Worktree', width: 'xs', hideBelow: 'sm' }
]

export function BacklogTabView() {
  const data = read(backlogState)
  const loading = read(backlogLoading)
  const search = read(backlogSearch)
  const assignedOnly = read(backlogAssignedOnly)
  const statusFilter = read(backlogStatusFilter)
  const selectedKey = read(selectedBacklogStory)
  const projectId = read(selectedProjectId)
  const slugDraft = read(branchSlugDraft)
  const creating = read(creatingWorktree)

  if (loading && !data) {
    return (
      <Stack gap="sm">
        <Skeleton shape="text" lines={2} label="Loading Copado backlog" />
        <Skeleton shape="block" label="Loading user stories table" />
      </Stack>
    )
  }

  const items = data?.items ?? []
  const linkedMap = data?.linkedWorkspacesByStory ?? {}
  const projects = data?.projects ?? []
  const branchPrefix = data?.branchPrefix ?? 'feature/'

  const statuses = Array.from(new Set(items.map((item) => item.status).filter(Boolean))).sort()
  const statusOptions = [
    { value: 'all', label: 'All statuses' },
    ...statuses.map((s) => ({ value: s, label: s }))
  ]

  const q = search.trim().toLowerCase()
  const filtered = items.filter((item) => {
    if (statusFilter !== 'all' && item.status !== statusFilter) return false
    if (!q) return true
    return (
      item.name.toLowerCase().includes(q) ||
      item.title.toLowerCase().includes(q) ||
      (item.projectName ?? '').toLowerCase().includes(q) ||
      item.status.toLowerCase().includes(q)
    )
  })

  const tableRows: TableRow[] = filtered.map((item) => ({
    key: item.name,
    cells: {
      name: item.name,
      title: item.title,
      status: item.status,
      project: item.projectName ?? '—',
      worktree: linkedMap[item.name] ? 'Linked' : '—'
    }
  }))

  const selectedItem = selectedKey ? items.find((i) => i.name === selectedKey) ?? null : null
  const existingLink = selectedItem ? linkedMap[selectedItem.name] ?? null : null
  const projectOptions = projects.map((p) => ({ value: p.id, label: p.name }))
  const chosenProject = projects.find((p) => p.id === projectId) ?? projects[0] ?? null

  return (
    <Stack gap="sm">
      <Row gap="xs" justify="between" align="center" wrap>
        <Switch
          label="Assigned to me"
          checked={assignedOnly}
          onChange={(checked) => {
            set(backlogAssignedOnly, checked)
            void loadBacklog(true)
          }}
        />
        <IconButton
          icon="refresh"
          label="Refresh Copado backlog"
          size="xs"
          variant="ghost"
          disabled={loading}
          onPress={() => void loadBacklog(true)}
        />
      </Row>

      <Row gap="xs" wrap>
        <Input
          label="Search backlog"
          labelHidden
          type="search"
          placeholder="Search US ID, title, project…"
          value={search}
          onChange={(value) => set(backlogSearch, value)}
        />
        <Select
          label="Status filter"
          labelHidden
          value={statusFilter}
          options={statusOptions}
          onChange={(value) => set(backlogStatusFilter, value)}
        />
      </Row>

      {data?.error ? <SetupCallout error={data.error} onRetry={() => void loadBacklog(true)} /> : null}

      {items.length === 0 && !data?.error ? (
        <EmptyState
          icon="layers"
          title="No User Stories found"
          description={
            assignedOnly
              ? 'No Copado stories are currently assigned to you. Toggle "Assigned to me" to view more.'
              : 'Try adjusting your filters or refreshing.'
          }
        />
      ) : (
        <Table
          label="Copado backlog"
          columns={COLUMNS}
          rows={tableRows}
          selectionMode="single"
          selected={selectedKey ? [selectedKey] : []}
          loading={loading}
          emptyText="No stories match your filter."
          maxHeight="md"
          onSelectionChange={({ keys }) => set(selectedBacklogStory, keys[0] ?? null)}
          onRowAction={({ key }) => {
            const link = linkedMap[key]
            if (link) {
              void openWorkspaceById(link.workspaceId)
            } else {
              set(selectedBacklogStory, key)
            }
          }}
        />
      )}

      {selectedItem ? (
        <Box direction="column" gap="sm" padding="sm" border radius="md" background="card">
          <Row justify="between" align="center" wrap gap="xs">
            <Row gap="xs" align="center">
              <Badge tone="neutral">{selectedItem.name}</Badge>
              <Badge tone={statusTone(selectedItem.status)}>{selectedItem.status}</Badge>
            </Row>
            {existingLink ? <Badge tone="success">Worktree exists</Badge> : null}
          </Row>
          <Text size="sm" weight="medium">
            {selectedItem.title}
          </Text>

          {existingLink ? (
            <Row gap="xs">
              <Button
                size="sm"
                icon="next"
                onPress={() => void openWorkspaceById(existingLink.workspaceId)}
              >
                Open Worktree ({existingLink.workspaceName})
              </Button>
            </Row>
          ) : chosenProject ? (
            <Stack gap="xs">
              <Select
                label="Git project"
                value={chosenProject.id}
                options={projectOptions}
                onChange={(value) => set(selectedProjectId, value)}
              />
              <Field
                label="Optional branch suffix"
                description={`Branch preview: ${previewBranchName(selectedItem.name, branchPrefix, slugDraft)}`}
              >
                <Input
                  label="Branch suffix"
                  labelHidden
                  placeholder="e.g. jwt-auth"
                  value={slugDraft}
                  onChange={(value) => set(branchSlugDraft, value)}
                />
              </Field>
              <Row gap="xs" align="center" wrap>
                <Button
                  size="sm"
                  icon="add"
                  disabled={creating}
                  onPress={() =>
                    void createWorktreeForStory({
                      projectId: chosenProject.id,
                      hostId: chosenProject.hostId,
                      storyName: selectedItem.name,
                      title: selectedItem.title,
                      baseBranch: selectedItem.baseBranch,
                      branchSlug: slugDraft.trim() || undefined
                    })
                  }
                >
                  {creating ? 'Creating…' : 'Create Worktree'}
                </Button>
                <Code>{previewBranchName(selectedItem.name, branchPrefix, slugDraft)}</Code>
              </Row>
            </Stack>
          ) : (
            <Text size="xs" muted>
              Add a Git project in Orca to create a worktree for this story.
            </Text>
          )}
        </Box>
      ) : null}
    </Stack>
  )
}
