import { atom, read, set, plugin, type TableSort } from 'orca'
import type {
  ActiveStoryResponse,
  AllWorktreesResponse,
  BacklogResponse,
  CliActionKind,
  CopadoError,
  CopadoWorkStatus
} from './protocol'

export type PanelTabId = 'current' | 'worktrees' | 'backlog'
export type FeedbackState = { tone: 'success' | 'danger' | 'accent' | 'warning'; message: string } | null

export const activeTab = atom<PanelTabId>('activeTab', 'current', { persist: 'memory' })

export const activeState = atom<ActiveStoryResponse | null>(null)
export const activeLoading = atom(false)

export const workStatusState = atom<CopadoWorkStatus | null>(null)
export const workStatusError = atom<CopadoError | null>(null)
export const workStatusLoading = atom(false)

export const worktreesState = atom<AllWorktreesResponse | null>(null)
export const worktreesLoading = atom(false)
export const worktreesLoaded = atom(false)
export const worktreeSearch = atom('worktreeSearch', '', { persist: 'memory' })
export const worktreeStatusFilter = atom('worktreeStatusFilter', 'all', { persist: 'memory' })
export const worktreeSort = atom<TableSort>({ column: 'story', direction: 'asc' })
export const selectedWorktreeKey = atom<string | null>(null)

export const backlogState = atom<BacklogResponse | null>(null)
export const backlogLoading = atom(false)
export const backlogLoaded = atom(false)
export const backlogSearch = atom('backlogSearch', '', { persist: 'memory' })
export const backlogAssignedOnly = atom('backlogAssignedOnly', true, { persist: 'memory' })
export const backlogStatusFilter = atom('backlogStatusFilter', 'all', { persist: 'memory' })
export const selectedBacklogStory = atom<string | null>(null)
export const selectedProjectId = atom<string>('selectedProjectId', '', { persist: 'plugin' })
export const branchSlugDraft = atom<string>('')
export const creatingWorktree = atom(false)

export const manualLinkDraft = atom<string>('')
export const actionBusy = atom(false)
export const actionFeedback = atom<FeedbackState>(null)

function errorMessage(err: unknown): string {
  if (err instanceof Error && err.message) {
    return err.message
  }
  return String(err)
}

export async function loadActive(forceRefresh = false): Promise<void> {
  set(activeLoading, true)
  if (forceRefresh) {
    set(actionFeedback, null)
  }
  try {
    const res = await plugin.request('copado.getActive', { forceRefresh })
    set(activeState, res)
  } catch (err) {
    set(actionFeedback, { tone: 'danger', message: `Failed to load active story: ${errorMessage(err)}` })
  } finally {
    set(activeLoading, false)
  }
}

export async function loadAllWorktrees(forceRefresh = false): Promise<void> {
  set(worktreesLoading, true)
  try {
    const res = await plugin.request('copado.getAllWorktrees', { forceRefresh })
    set(worktreesState, res)
    set(worktreesLoaded, true)
  } catch (err) {
    set(actionFeedback, { tone: 'danger', message: `Failed to load worktrees: ${errorMessage(err)}` })
  } finally {
    set(worktreesLoading, false)
  }
}

export async function loadBacklog(forceRefresh = false): Promise<void> {
  set(backlogLoading, true)
  try {
    const assignedToMe = read(backlogAssignedOnly)
    const statusFilter = read(backlogStatusFilter)
    const res = await plugin.request('copado.getBacklog', {
      forceRefresh,
      assignedToMe,
      ...(statusFilter !== 'all' ? { status: statusFilter } : {})
    })
    set(backlogState, res)
    set(backlogLoaded, true)
    const currentProject = read(selectedProjectId)
    if (
      res.projects.length > 0 &&
      (!currentProject || !res.projects.some((p) => p.id === currentProject))
    ) {
      set(selectedProjectId, res.projects[0].id)
    }
  } catch (err) {
    set(actionFeedback, { tone: 'danger', message: `Failed to load backlog: ${errorMessage(err)}` })
  } finally {
    set(backlogLoading, false)
  }
}

export async function linkWorkspaceStory(workspaceId: string, rawStoryId: string): Promise<void> {
  const storyId = rawStoryId.trim().toUpperCase()
  if (!storyId) return
  set(actionBusy, true)
  set(actionFeedback, null)
  try {
    const res = await plugin.request('copado.linkWorkspace', { workspaceId, storyId })
    set(activeState, res)
    set(manualLinkDraft, '')
    set(actionFeedback, { tone: 'success', message: `Linked workspace to ${storyId}.` })
  } catch (err) {
    set(actionFeedback, { tone: 'danger', message: errorMessage(err) })
  } finally {
    set(actionBusy, false)
  }
}

export async function unlinkWorkspaceStory(workspaceId: string): Promise<void> {
  set(actionBusy, true)
  set(actionFeedback, null)
  try {
    const res = await plugin.request('copado.unlinkWorkspace', { workspaceId })
    set(activeState, res)
    set(actionFeedback, { tone: 'accent', message: 'Removed manual story link.' })
  } catch (err) {
    set(actionFeedback, { tone: 'danger', message: errorMessage(err) })
  } finally {
    set(actionBusy, false)
  }
}

export async function openWorkspaceById(workspaceId: string): Promise<void> {
  try {
    await plugin.request('copado.openWorkspace', { workspaceId })
  } catch (err) {
    set(actionFeedback, { tone: 'danger', message: `Could not open workspace: ${errorMessage(err)}` })
  }
}

export async function renameActiveWorkspace(workspaceId: string, storyId?: string): Promise<void> {
  set(actionBusy, true)
  set(actionFeedback, null)
  try {
    const res = await plugin.request('copado.renameWorkspace', {
      workspaceId,
      ...(storyId ? { storyId } : {})
    })
    set(actionFeedback, { tone: 'success', message: `Renamed workspace to "${res.name}".` })
    await loadActive(false)
  } catch (err) {
    set(actionFeedback, { tone: 'danger', message: `Rename failed: ${errorMessage(err)}` })
  } finally {
    set(actionBusy, false)
  }
}

export async function fetchActiveWorkStatus(workspaceId: string): Promise<void> {
  set(workStatusLoading, true)
  set(workStatusError, null)
  try {
    const res = await plugin.request('copado.fetchWorkStatus', { workspaceId })
    set(workStatusState, res.workStatus)
    set(workStatusError, res.error)
  } catch (err) {
    set(workStatusError, { code: 'CLI_ERROR', message: errorMessage(err) })
  } finally {
    set(workStatusLoading, false)
  }
}

export async function runTerminalCliAction(workspaceId: string, action: CliActionKind): Promise<void> {
  set(actionBusy, true)
  set(actionFeedback, null)
  try {
    const res = await plugin.request('copado.runCliAction', { workspaceId, action })
    set(actionFeedback, { tone: 'accent', message: `Launched "${res.command}" in a new terminal.` })
  } catch (err) {
    set(actionFeedback, { tone: 'danger', message: `Action failed: ${errorMessage(err)}` })
  } finally {
    set(actionBusy, false)
  }
}

export async function createWorktreeForStory(input: {
  projectId: string
  hostId?: string | null
  storyName: string
  title?: string
  baseBranch?: string | null
  branchSlug?: string
}): Promise<void> {
  set(creatingWorktree, true)
  set(actionFeedback, null)
  try {
    const res = await plugin.request('copado.createWorktree', input)
    set(branchSlugDraft, '')
    set(actionFeedback, {
      tone: 'success',
      message: `Created worktree on branch ${res.branch}.`
    })
    await Promise.all([loadBacklog(false), loadAllWorktrees(false)])
  } catch (err) {
    set(actionFeedback, { tone: 'danger', message: `Create worktree failed: ${errorMessage(err)}` })
  } finally {
    set(creatingWorktree, false)
  }
}

export function switchTab(nextTab: PanelTabId): void {
  set(activeTab, nextTab)
  if (nextTab === 'worktrees' && !read(worktreesLoaded) && !read(worktreesLoading)) {
    void loadAllWorktrees(false)
  } else if (nextTab === 'backlog' && !read(backlogLoaded) && !read(backlogLoading)) {
    void loadBacklog(false)
  }
}
