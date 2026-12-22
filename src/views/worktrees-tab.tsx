import {
  Button,
  EmptyState,
  IconButton,
  Input,
  Row,
  Select,
  Skeleton,
  Stack,
  Table,
  Text,
  read,
  set,
  type TableColumn,
  type TableRow
} from 'orca'
import {
  loadAllWorktrees,
  openWorkspaceById,
  selectedWorktreeKey,
  worktreeSearch,
  worktreeSort,
  worktreeStatusFilter,
  worktreesLoading,
  worktreesState
} from '../state'

const COLUMNS: TableColumn[] = [
  { key: 'story', label: 'Story', width: 'sm', sortable: true },
  { key: 'title', label: 'Title', minWidth: 'md', sortable: true },
  { key: 'status', label: 'Status', width: 'sm', sortable: true },
  { key: 'agent', label: 'Agent', width: 'xs', hideBelow: 'sm', sortable: true },
  { key: 'synced', label: 'Synced', width: 'xs', hideBelow: 'md', sortable: true }
]

export function WorktreesTabView() {
  const data = read(worktreesState)
  const loading = read(worktreesLoading)
  const search = read(worktreeSearch)
  const statusFilter = read(worktreeStatusFilter)
  const sort = read(worktreeSort)
  const selectedKey = read(selectedWorktreeKey)

  if (loading && !data) {
    return (
      <Stack gap="sm">
        <Skeleton shape="text" lines={2} label="Loading worktrees" />
        <Skeleton shape="block" label="Loading tracked worktrees table" />
      </Stack>
    )
  }

  const allRows = data?.rows ?? []
  const uniqueStatuses = Array.from(
    new Set(allRows.map((r) => r.storyStatus).filter((s): s is string => Boolean(s)))
  ).sort()

  const statusOptions = [
    { value: 'all', label: 'All statuses' },
    { value: 'matched', label: 'Matched only' },
    { value: 'unmatched', label: 'Unmatched only' },
    ...uniqueStatuses.map((status) => ({ value: `status:${status}`, label: status }))
  ]

  const q = search.trim().toLowerCase()
  const filtered = allRows.filter((row) => {
    if (statusFilter === 'matched' && !row.storyId) return false
    if (statusFilter === 'unmatched' && row.storyId) return false
    if (statusFilter.startsWith('status:') && row.storyStatus !== statusFilter.slice(7)) return false
    if (!q) return true
    return (
      (row.storyId ?? '').toLowerCase().includes(q) ||
      (row.storyTitle ?? '').toLowerCase().includes(q) ||
      row.workspaceName.toLowerCase().includes(q) ||
      (row.branch ?? '').toLowerCase().includes(q) ||
      (row.storyStatus ?? '').toLowerCase().includes(q)
    )
  })

  const sorted = [...filtered].sort((a, b) => {
    const dir = sort.direction === 'asc' ? 1 : -1
    const str = (x: string | null | undefined, y: string | null | undefined) =>
      (x ?? '').localeCompare(y ?? '') * dir
    switch (sort.column) {
      case 'story':
        return str(a.storyId ?? a.workspaceName, b.storyId ?? b.workspaceName)
      case 'title':
        return str(a.storyTitle ?? a.branch, b.storyTitle ?? b.branch)
      case 'status':
        return str(a.storyStatus, b.storyStatus)
      case 'agent':
        return str(a.agentState, b.agentState)
      case 'synced':
        return ((a.fetchedAt ?? 0) - (b.fetchedAt ?? 0)) * dir
      default:
        return 0
    }
  })

  const tableRows: TableRow[] = sorted.map((row) => ({
    key: row.workspaceId,
    cells: {
      story: row.storyId ?? '—',
      title: row.storyTitle ?? row.branch ?? row.workspaceName,
      status: row.storyStatus ?? (row.error ? row.error.code : 'Unmatched'),
      agent: row.agentState ?? '—',
      synced: row.fetchedAt ? { type: 'relative', at: row.fetchedAt, format: 'short' } : null
    }
  }))

  const matchedCount = allRows.filter((r) => Boolean(r.storyId)).length

  return (
    <Stack gap="sm">
      <Row gap="xs" align="center" justify="between" wrap>
        <Text size="xs" muted>
          {matchedCount} of {allRows.length} worktree{allRows.length === 1 ? '' : 's'} matched to Copado
        </Text>
        <IconButton
          icon="refresh"
          label="Refresh all worktrees"
          size="xs"
          variant="ghost"
          disabled={loading}
          onPress={() => void loadAllWorktrees(true)}
        />
      </Row>

      <Row gap="xs" wrap>
        <Input
          label="Search worktrees"
          labelHidden
          type="search"
          placeholder="Filter by US ID, branch, title…"
          value={search}
          onChange={(value) => set(worktreeSearch, value)}
        />
        <Select
          label="Status filter"
          labelHidden
          value={statusFilter}
          options={statusOptions}
          onChange={(value) => set(worktreeStatusFilter, value)}
        />
      </Row>

      {allRows.length === 0 ? (
        <EmptyState
          icon="branch"
          title="No workspaces found"
          description="Open or create a Git worktree in Orca to see it listed here."
        />
      ) : (
        <Stack gap="xs">
          <Table
            label="Tracked worktrees"
            columns={COLUMNS}
            rows={tableRows}
            sort={sort}
            selectionMode="single"
            selected={selectedKey ? [selectedKey] : []}
            loading={loading}
            emptyText="No worktrees match your filter."
            maxHeight="lg"
            onSortChange={(next) => set(worktreeSort, next)}
            onSelectionChange={({ keys }) => set(selectedWorktreeKey, keys[0] ?? null)}
            onRowAction={({ key }) => void openWorkspaceById(key)}
          />
          {selectedKey ? (
            <Row gap="xs" justify="end">
              <Button
                size="xs"
                variant="outline"
                icon="next"
                onPress={() => void openWorkspaceById(selectedKey)}
              >
                Open Selected Worktree
              </Button>
            </Row>
          ) : null}
          {data?.truncated ? (
            <Text size="xs" muted>
              Workspace list was truncated by Orca.
            </Text>
          ) : null}
        </Stack>
      )}
    </Stack>
  )
}
