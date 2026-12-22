import type { OrcaWorkerApi, Disposable } from 'orca/worker'
import type {
  ActiveStoryResponse,
  ActiveWorkspaceInfo,
  AllWorktreesResponse,
  BacklogResponse,
  CliActionKind,
  CopadoError,
  CopadoWorkItem,
  CopadoWorkStatus,
  CopadoWorkSummary,
  ProjectOption,
  WorktreeStoryRow
} from '../src/protocol.ts'
import { CopadoCliError, createAgentiaClient, type AgentiaClient } from './agentia.ts'
import {
  DEFAULT_BRANCH_PATTERN,
  DEFAULT_BRANCH_PREFIX,
  buildFeatureBranchName,
  buildWorkspaceDisplayName,
  normalizeStoryId,
  resolveStoryMatch
} from './branch.ts'
import { InFlightDeduper, isFresh, runWithConcurrency } from './cache.ts'
import { formatStatusBarUpdate } from './status-bar.ts'

const STORAGE_STORIES_KEY = 'copado.stories'
const STORAGE_OVERRIDES_KEY = 'copado.overrides'
const PENDING_BRANCH_TTL_MS = 30_000
const MAX_CACHED_STORIES = 100

type PluginSettings = {
  branchPattern: string
  branchPrefix: string
  agentiaPath: string
  includeAheadBehind: boolean
  includeTestResult: boolean
  cacheTtlSeconds: number
  autoRefreshSeconds: number
  copadoOrgUrl: string
  autoRenameWorkspace: boolean
  notifyOnStatusChange: boolean
}

const DEFAULT_SETTINGS: PluginSettings = {
  branchPattern: DEFAULT_BRANCH_PATTERN,
  branchPrefix: DEFAULT_BRANCH_PREFIX,
  agentiaPath: 'agentia',
  includeAheadBehind: true,
  includeTestResult: false,
  cacheTtlSeconds: 120,
  autoRefreshSeconds: 0,
  copadoOrgUrl: '',
  autoRenameWorkspace: false,
  notifyOnStatusChange: false
}

type WorkspaceRow = {
  id: string
  kind: 'worktree' | 'folder'
  name: string
  project?: string | null
  projectId?: string | null
  path: string
  branch: string | null
  hostId: string | null
  status?: { state: string }
}

type PendingBranchRewrite = {
  projectId: string
  name: string
  branch: string
  expiresAt: number
}

function isLocalWorkspace(hostId: string | null | undefined, path: string | null | undefined): boolean {
  if (hostId !== 'local' && hostId !== null && hostId !== undefined) {
    return false
  }
  if (!path) {
    return true
  }
  const lower = path.toLowerCase()
  return !(
    lower.startsWith('\\\\wsl.localhost\\') ||
    lower.startsWith('\\\\wsl$\\') ||
    lower.startsWith('//wsl.localhost/')
  )
}

function toCopadoError(err: unknown): CopadoError {
  if (err instanceof CopadoCliError) {
    return err.details
  }
  return {
    code: 'CLI_ERROR',
    message: err instanceof Error ? err.message : String(err)
  }
}

function readSettingsObject(raw: unknown): PluginSettings {
  const rec = typeof raw === 'object' && raw !== null ? (raw as Record<string, unknown>) : {}
  const num = (val: unknown, fallback: number, min: number, max: number): number => {
    if (typeof val === 'number' && Number.isFinite(val)) {
      return Math.min(max, Math.max(min, Math.round(val)))
    }
    return fallback
  }
  return {
    branchPattern:
      typeof rec.branchPattern === 'string' && rec.branchPattern.trim()
        ? rec.branchPattern
        : DEFAULT_SETTINGS.branchPattern,
    branchPrefix:
      typeof rec.branchPrefix === 'string' ? rec.branchPrefix : DEFAULT_SETTINGS.branchPrefix,
    agentiaPath:
      typeof rec.agentiaPath === 'string' && rec.agentiaPath.trim()
        ? rec.agentiaPath.trim()
        : DEFAULT_SETTINGS.agentiaPath,
    includeAheadBehind:
      typeof rec.includeAheadBehind === 'boolean'
        ? rec.includeAheadBehind
        : DEFAULT_SETTINGS.includeAheadBehind,
    includeTestResult:
      typeof rec.includeTestResult === 'boolean'
        ? rec.includeTestResult
        : DEFAULT_SETTINGS.includeTestResult,
    cacheTtlSeconds: num(rec.cacheTtlSeconds, DEFAULT_SETTINGS.cacheTtlSeconds, 15, 3600),
    autoRefreshSeconds: num(rec.autoRefreshSeconds, DEFAULT_SETTINGS.autoRefreshSeconds, 0, 3600),
    copadoOrgUrl: typeof rec.copadoOrgUrl === 'string' ? rec.copadoOrgUrl.trim() : '',
    autoRenameWorkspace:
      typeof rec.autoRenameWorkspace === 'boolean'
        ? rec.autoRenameWorkspace
        : DEFAULT_SETTINGS.autoRenameWorkspace,
    notifyOnStatusChange:
      typeof rec.notifyOnStatusChange === 'boolean'
        ? rec.notifyOnStatusChange
        : DEFAULT_SETTINGS.notifyOnStatusChange
  }
}

function pruneStoryCache(cache: Record<string, CopadoWorkItem>): Record<string, CopadoWorkItem> {
  const entries = Object.entries(cache)
  if (entries.length <= MAX_CACHED_STORIES) {
    return cache
  }
  entries.sort((a, b) => (b[1].fetchedAt ?? 0) - (a[1].fetchedAt ?? 0))
  const next: Record<string, CopadoWorkItem> = {}
  for (const [key, value] of entries.slice(0, MAX_CACHED_STORIES)) {
    next[key] = value
  }
  return next
}

function sanitizeStoriesRecord(raw: unknown): Record<string, CopadoWorkItem> {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    return {}
  }
  const out: Record<string, CopadoWorkItem> = {}
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof v === 'object' && v !== null && 'name' in v && 'status' in v) {
      out[k] = v as CopadoWorkItem
    }
  }
  return out
}

function sanitizeOverridesRecord(raw: unknown): Record<string, string> {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    return {}
  }
  const out: Record<string, string> = {}
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof v === 'string' && normalizeStoryId(v)) {
      out[k] = normalizeStoryId(v)!
    }
  }
  return out
}

function makeHostError(code: string, message: string): Error & { code: string } {
  const err = new Error(message) as Error & { code: string }
  err.code = code
  return err
}

export type WorkerControllerDeps = {
  client?: AgentiaClient
  now?: () => number
}

export type WorkerController = {
  dispose(): Promise<void>
}

export async function createWorkerController(
  orca: OrcaWorkerApi,
  deps: WorkerControllerDeps = {}
): Promise<WorkerController> {
  const client = deps.client ?? createAgentiaClient()
  const now = deps.now ?? Date.now
  const subscriptions: Disposable[] = []
  const inFlight = new InFlightDeduper()
  const activeControllers = new Set<AbortController>()
  const pendingBranchRewrites: PendingBranchRewrite[] = []

  let settings: PluginSettings = { ...DEFAULT_SETTINGS }
  let storiesCache: Record<string, CopadoWorkItem> = {}
  let overrides: Record<string, string> = {}
  let latestActiveContext: {
    workspaceId?: string
    branch: string
    displayName: string
    terminals: { id: string; title?: string }[]
  } | null = null
  let pollTimer: ReturnType<typeof setInterval> | null = null
  let disposed = false
  let persistStoriesPromise: Promise<void> = Promise.resolve()

  const loadSettings = async (): Promise<void> => {
    try {
      const raw = await orca.settings.get()
      settings = readSettingsObject(raw)
    } catch {
      settings = { ...DEFAULT_SETTINGS }
    }
  }

  const loadStorage = async (): Promise<void> => {
    try {
      const [storedStories, storedOverrides] = await Promise.all([
        orca.storage.get(STORAGE_STORIES_KEY),
        orca.storage.get(STORAGE_OVERRIDES_KEY)
      ])
      storiesCache = sanitizeStoriesRecord(storedStories)
      overrides = sanitizeOverridesRecord(storedOverrides)
    } catch (err) {
      orca.log(`Failed to load storage: ${err instanceof Error ? err.message : String(err)}`)
    }
  }

  const persistStories = (): void => {
    storiesCache = pruneStoryCache(storiesCache)
    const snapshot = { ...storiesCache }
    persistStoriesPromise = persistStoriesPromise
      .then(() => orca.storage.set(STORAGE_STORIES_KEY, snapshot))
      .catch((err) => {
        orca.log(`Failed to persist story cache: ${err instanceof Error ? err.message : String(err)}`)
      })
  }

  const persistOverrides = async (): Promise<void> => {
    try {
      await orca.storage.set(STORAGE_OVERRIDES_KEY, { ...overrides })
    } catch (err) {
      orca.log(`Failed to persist overrides: ${err instanceof Error ? err.message : String(err)}`)
    }
  }

  const listWorkspacesSafe = async (): Promise<{ workspaces: WorkspaceRow[]; truncated: boolean }> => {
    if (!orca.host.has('workspace.list')) {
      return { workspaces: [], truncated: false }
    }
    try {
      const res = await orca.host.call('workspace.list', { includeStatus: true })
      return { workspaces: res.workspaces, truncated: res.truncated }
    } catch (err) {
      orca.log(`workspace.list failed: ${err instanceof Error ? err.message : String(err)}`)
      return { workspaces: [], truncated: false }
    }
  }

  const listProjectsSafe = async (): Promise<ProjectOption[]> => {
    if (!orca.host.has('project.list')) {
      return []
    }
    try {
      const res = await orca.host.call('project.list')
      return res.projects
        .filter((p) => p.kind === 'git' && !p.hidden)
        .map((p) => ({
          id: p.id,
          name: p.name,
          hostId: p.hostId,
          path: p.path
        }))
    } catch (err) {
      orca.log(`project.list failed: ${err instanceof Error ? err.message : String(err)}`)
      return []
    }
  }

  const updateStatusBar = async (
    story: CopadoWorkItem | null,
    match: ActiveStoryResponse['match'],
    error: CopadoError | null
  ): Promise<void> => {
    if (disposed || !orca.host.has('statusBar.update')) {
      return
    }
    const payload = formatStatusBarUpdate(story, match, error)
    try {
      await orca.host.call('statusBar.update', payload)
    } catch (err) {
      orca.log(`statusBar.update failed: ${err instanceof Error ? err.message : String(err)}`)
    }
  }

  const maybeNotifyStatusChange = async (
    previous: CopadoWorkItem | undefined,
    next: CopadoWorkItem
  ): Promise<void> => {
    if (
      !settings.notifyOnStatusChange ||
      !previous ||
      previous.status === next.status ||
      !orca.host.has('notifications.show')
    ) {
      return
    }
    try {
      await orca.host.call('notifications.show', {
        title: `${next.name} status changed`,
        body: `${previous.status} → ${next.status}: ${next.title}`
      })
    } catch {
      // Ignore notification delivery errors.
    }
  }

  const maybeAutoRename = async (
    workspace: ActiveWorkspaceInfo,
    story: CopadoWorkItem
  ): Promise<void> => {
    if (
      !settings.autoRenameWorkspace ||
      !workspace.workspaceId ||
      !orca.host.has('workspace.rename')
    ) {
      return
    }
    const desired = buildWorkspaceDisplayName(story.name, story.title)
    if (workspace.name === desired) {
      return
    }
    try {
      await orca.host.call('workspace.rename', {
        workspaceId: workspace.workspaceId,
        name: desired
      })
    } catch (err) {
      orca.log(`workspace.rename failed: ${err instanceof Error ? err.message : String(err)}`)
    }
  }

  const fetchStory = async (
    storyId: string,
    cwd: string | undefined,
    forceRefresh: boolean,
    signal?: AbortSignal
  ): Promise<{ story: CopadoWorkItem | null; error: CopadoError | null }> => {
    const cached = storiesCache[storyId]
    if (!forceRefresh && cached && isFresh(cached.fetchedAt, settings.cacheTtlSeconds, now())) {
      return { story: cached, error: null }
    }

    const dedupeKey = `${cwd ?? '<global>'}::${storyId}`
    try {
      const story = await inFlight.run(dedupeKey, async () => {
        const controller = new AbortController()
        activeControllers.add(controller)
        const onAbort = () => controller.abort()
        signal?.addEventListener('abort', onAbort, { once: true })
        try {
          return await client.getWorkItem(storyId, {
            binary: settings.agentiaPath,
            cwd,
            includeAheadBehind: settings.includeAheadBehind,
            includeTestResult: settings.includeTestResult,
            signal: controller.signal
          })
        } finally {
          signal?.removeEventListener('abort', onAbort)
          activeControllers.delete(controller)
        }
      })

      const previous = storiesCache[storyId]
      storiesCache[storyId] = story
      storiesCache[story.name] = story
      persistStories()
      await maybeNotifyStatusChange(previous, story)
      return { story, error: null }
    } catch (err) {
      return { story: cached ?? null, error: toCopadoError(err) }
    }
  }

  const resolveActiveWorkspace = async (): Promise<ActiveWorkspaceInfo | null> => {
    let ctx = latestActiveContext
    if (!ctx && orca.host.has('workspace.readContext')) {
      try {
        ctx = await orca.host.call('workspace.readContext')
      } catch {
        ctx = null
      }
    }
    if (!ctx) {
      return null
    }
    const { workspaces } = await listWorkspacesSafe()
    const matched = ctx.workspaceId
      ? workspaces.find((w) => w.id === ctx!.workspaceId)
      : workspaces.find((w) => w.branch === ctx!.branch && w.name === ctx!.displayName)
    const hostId = matched?.hostId ?? null
    const path = matched?.path ?? null
    return {
      workspaceId: ctx.workspaceId ?? matched?.id ?? null,
      name: ctx.displayName || matched?.name || '',
      branch: ctx.branch || matched?.branch || null,
      path,
      hostId,
      isLocal: isLocalWorkspace(hostId, path)
    }
  }

  const buildActiveResponse = (
    workspace: ActiveWorkspaceInfo | null,
    match: ActiveStoryResponse['match'],
    story: CopadoWorkItem | null,
    error: CopadoError | null
  ): ActiveStoryResponse => ({
    workspace,
    match,
    story,
    error,
    copadoOrgUrl: settings.copadoOrgUrl,
    branchPrefix: settings.branchPrefix,
    canRename: Boolean(workspace?.workspaceId && story && orca.host.has('workspace.rename')),
    canRunTerminal: Boolean(workspace?.workspaceId && workspace.isLocal && orca.host.has('terminal.create')),
    updatedAt: now()
  })

  const refreshActive = async (
    options: { forceRefresh?: boolean; emit?: boolean; signal?: AbortSignal } = {}
  ): Promise<ActiveStoryResponse> => {
    const workspace = await resolveActiveWorkspace()
    if (!workspace) {
      const emptyMatch: ActiveStoryResponse['match'] = { storyId: null, source: 'none' }
      const response = buildActiveResponse(null, emptyMatch, null, null)
      await updateStatusBar(null, emptyMatch, null)
      if (options.emit) {
        orca.panels.post('copado.activeChanged', response)
      }
      return response
    }

    const match = resolveStoryMatch(
      workspace.workspaceId,
      workspace.branch,
      overrides,
      settings.branchPattern
    )

    if (match.regexError) {
      const regexError: CopadoError = {
        code: 'INVALID_BRANCH_PATTERN',
        message: match.regexError,
        hint: 'Fix the "Branch pattern" setting in Orca Settings → Plugins → Copado Work Tracker.'
      }
      const response = buildActiveResponse(workspace, match, null, regexError)
      await updateStatusBar(null, match, regexError)
      if (options.emit) {
        orca.panels.post('copado.activeChanged', response)
      }
      return response
    }

    if (!match.storyId) {
      const response = buildActiveResponse(workspace, match, null, null)
      await updateStatusBar(null, match, null)
      if (options.emit) {
        orca.panels.post('copado.activeChanged', response)
      }
      return response
    }

    const cached = storiesCache[match.storyId] ?? null
    // Immediately emit cached state + status bar so switching worktrees feels instant.
    if (cached && !options.forceRefresh) {
      await updateStatusBar(cached, match, null)
      if (options.emit && !isFresh(cached.fetchedAt, settings.cacheTtlSeconds, now())) {
        orca.panels.post('copado.activeChanged', buildActiveResponse(workspace, match, cached, null))
      }
    }

    const cwd = workspace.isLocal && workspace.path ? workspace.path : undefined
    const { story, error } = await fetchStory(
      match.storyId,
      cwd,
      Boolean(options.forceRefresh),
      options.signal
    )

    if (story) {
      await maybeAutoRename(workspace, story)
    }

    const response = buildActiveResponse(workspace, match, story, error)
    await updateStatusBar(story, match, error)
    if (options.emit) {
      orca.panels.post('copado.activeChanged', response)
    }
    return response
  }

  const getAllWorktrees = async (forceRefresh = false): Promise<AllWorktreesResponse> => {
    const { workspaces, truncated } = await listWorkspacesSafe()

    const matchedEntries = workspaces.map((ws) => {
      const match = resolveStoryMatch(ws.id, ws.branch, overrides, settings.branchPattern)
      return { ws, match }
    })

    const uniqueTargets = new Map<string, { storyId: string; cwd?: string }>()
    for (const { ws, match } of matchedEntries) {
      if (!match.storyId) continue
      const cached = storiesCache[match.storyId]
      if (!forceRefresh && cached && isFresh(cached.fetchedAt, settings.cacheTtlSeconds, now())) {
        continue
      }
      if (!uniqueTargets.has(match.storyId)) {
        uniqueTargets.set(match.storyId, {
          storyId: match.storyId,
          cwd: isLocalWorkspace(ws.hostId, ws.path) ? ws.path : undefined
        })
      }
    }

    const errorsByStory = new Map<string, CopadoError>()
    await runWithConcurrency([...uniqueTargets.values()], 3, async (target) => {
      const res = await fetchStory(target.storyId, target.cwd, forceRefresh)
      if (res.error) {
        errorsByStory.set(target.storyId, res.error)
      }
    })

    const rows: WorktreeStoryRow[] = matchedEntries.map(({ ws, match }) => {
      const story = match.storyId ? storiesCache[match.storyId] ?? null : null
      const error = match.regexError
        ? {
            code: 'INVALID_BRANCH_PATTERN' as const,
            message: match.regexError
          }
        : match.storyId
          ? errorsByStory.get(match.storyId) ?? null
          : null

      return {
        workspaceId: ws.id,
        workspaceName: ws.name,
        projectName: ws.project ?? null,
        branch: ws.branch,
        hostId: ws.hostId,
        isLocal: isLocalWorkspace(ws.hostId, ws.path),
        storyId: match.storyId,
        matchSource: match.source,
        storyTitle: story?.title ?? null,
        storyStatus: story?.status ?? null,
        releaseName: story?.releaseName ?? null,
        agentState: ws.status?.state ?? null,
        fetchedAt: story?.fetchedAt ?? null,
        error
      }
    })

    const response: AllWorktreesResponse = { rows, updatedAt: now(), truncated }
    orca.panels.post('copado.worktreesUpdated', {
      updatedAt: response.updatedAt,
      count: rows.filter((r) => Boolean(r.storyId)).length
    })
    return response
  }

  const getBacklog = async (input: {
    forceRefresh?: boolean
    assignedToMe?: boolean
    status?: string
    projectName?: string
  }): Promise<BacklogResponse> => {
    const [active, projects, { workspaces }] = await Promise.all([
      resolveActiveWorkspace(),
      listProjectsSafe(),
      listWorkspacesSafe()
    ])

    const linkedWorkspacesByStory: Record<string, { workspaceId: string; workspaceName: string }> = {}
    for (const ws of workspaces) {
      const match = resolveStoryMatch(ws.id, ws.branch, overrides, settings.branchPattern)
      if (match.storyId && !linkedWorkspacesByStory[match.storyId]) {
        linkedWorkspacesByStory[match.storyId] = {
          workspaceId: ws.id,
          workspaceName: ws.name
        }
      }
    }

    const cwd = active?.isLocal && active.path ? active.path : undefined
    let items: CopadoWorkSummary[] = []
    let error: CopadoError | null = null

    try {
      items = await client.listWorkItems({
        binary: settings.agentiaPath,
        cwd,
        assignedToMe: input.assignedToMe ?? true,
        status: input.status,
        projectName: input.projectName
      })
    } catch (err) {
      error = toCopadoError(err)
    }

    return {
      items,
      projects,
      linkedWorkspacesByStory,
      branchPrefix: settings.branchPrefix,
      error,
      updatedAt: now()
    }
  }

  const renameWorkspace = async (workspaceId: string, explicitStoryId?: string): Promise<{ name: string }> => {
    if (!orca.host.has('workspace.rename')) {
      throw makeHostError('unavailable', 'This version of Orca does not support workspace.rename.')
    }
    const { workspaces } = await listWorkspacesSafe()
    const ws = workspaces.find((w) => w.id === workspaceId)
    const match = resolveStoryMatch(workspaceId, ws?.branch ?? null, overrides, settings.branchPattern)
    const storyId = normalizeStoryId(explicitStoryId) ?? match.storyId
    if (!storyId) {
      throw makeHostError('invalid_params', 'No Copado User Story is matched to this workspace.')
    }
    let story: CopadoWorkItem | null = storiesCache[storyId] ?? null
    if (!story) {
      const cwd = ws && isLocalWorkspace(ws.hostId, ws.path) ? ws.path : undefined
      const fetched = await fetchStory(storyId, cwd, false)
      story = fetched.story
    }
    const name = buildWorkspaceDisplayName(story?.name ?? storyId, story?.title)
    const result = await orca.host.call('workspace.rename', { workspaceId, name })
    void refreshActive({ forceRefresh: false, emit: true })
    return { name: result.name }
  }

  const runCliAction = async (
    workspaceId: string,
    action: CliActionKind
  ): Promise<{ terminalId: string; command: string }> => {
    if (!orca.host.has('terminal.create')) {
      throw makeHostError('unavailable', 'This version of Orca does not support terminal.create.')
    }
    const { workspaces } = await listWorkspacesSafe()
    const ws = workspaces.find((w) => w.id === workspaceId)
    if (ws && !isLocalWorkspace(ws.hostId, ws.path)) {
      throw makeHostError(
        'not_permitted',
        'Local Agentia CLI terminal actions are only available for local workspaces.'
      )
    }
    const command = client.buildTerminalCommand(action, settings.agentiaPath)
    const title = `Copado: ${action}`
    const { terminalId } = await orca.host.call('terminal.create', {
      workspaceId,
      title,
      command
    })
    return { terminalId, command }
  }

  const fetchWorkStatus = async (
    workspaceId: string
  ): Promise<{ workStatus: CopadoWorkStatus | null; error: CopadoError | null }> => {
    const { workspaces } = await listWorkspacesSafe()
    const ws = workspaces.find((w) => w.id === workspaceId)
    if (!ws || !isLocalWorkspace(ws.hostId, ws.path)) {
      return {
        workStatus: null,
        error: {
          code: 'REMOTE_WORKSPACE',
          message: 'work status requires a local workspace directory.',
          hint: 'Run `agentia cicd work status` inside the remote workspace terminal instead.'
        }
      }
    }
    try {
      const workStatus = await client.getWorkStatus({
        binary: settings.agentiaPath,
        cwd: ws.path
      })
      return { workStatus, error: null }
    } catch (err) {
      return { workStatus: null, error: toCopadoError(err) }
    }
  }

  const reconfigurePolling = (): void => {
    if (pollTimer !== null) {
      clearInterval(pollTimer)
      pollTimer = null
    }
    if (settings.autoRefreshSeconds > 0 && !disposed) {
      pollTimer = setInterval(() => {
        void refreshActive({ forceRefresh: true, emit: true })
      }, settings.autoRefreshSeconds * 1000)
    }
  }

  await loadSettings()
  await loadStorage()
  reconfigurePolling()

  subscriptions.push(
    orca.settings.onDidChange(async () => {
      await loadSettings()
      reconfigurePolling()
      void refreshActive({ forceRefresh: false, emit: true })
    })
  )

  subscriptions.push(
    orca.events.on('workspace.changed', (payload) => {
      latestActiveContext = payload.context
      void refreshActive({ forceRefresh: false, emit: true })
    })
  )

  subscriptions.push(
    orca.events.on('workspace.created', (payload) => {
      const match = resolveStoryMatch(
        payload.workspaceListId ?? payload.workspaceId,
        payload.branch,
        overrides,
        settings.branchPattern
      )
      if (match.storyId) {
        const cwd = isLocalWorkspace(null, payload.path) ? payload.path : undefined
        void fetchStory(match.storyId, cwd, false).then(() => {
          orca.panels.post('copado.worktreesUpdated', { updatedAt: now(), count: 1 })
        })
      } else {
        orca.panels.post('copado.worktreesUpdated', { updatedAt: now(), count: 0 })
      }
    })
  )

  subscriptions.push(
    orca.events.on('workspace.removed', (payload) => {
      const idsToClean = [payload.workspaceId, payload.workspaceListId].filter(
        (id): id is string => typeof id === 'string' && id.length > 0
      )
      let changed = false
      for (const id of idsToClean) {
        if (Object.prototype.hasOwnProperty.call(overrides, id)) {
          delete overrides[id]
          changed = true
        }
      }
      if (changed) {
        void persistOverrides()
      }
      orca.panels.post('copado.worktreesUpdated', { updatedAt: now(), count: 0 })
    })
  )

  subscriptions.push(
    orca.hooks.on('workspace.create.before', (event, next) => {
      const ts = now()
      for (let i = pendingBranchRewrites.length - 1; i >= 0; i -= 1) {
        if (pendingBranchRewrites[i].expiresAt < ts) {
          pendingBranchRewrites.splice(i, 1)
        }
      }
      const matchIdx = pendingBranchRewrites.findIndex(
        (entry) => entry.projectId === event.projectId && entry.name === event.name
      )
      if (matchIdx === -1) {
        return next(event)
      }
      const [pending] = pendingBranchRewrites.splice(matchIdx, 1)
      return next({ ...event, branch: pending.branch })
    })
  )

  // Commands.
  subscriptions.push(
    orca.commands.register('copado.refreshActive', async (_args, { signal }) => {
      const res = await refreshActive({ forceRefresh: true, emit: true, signal })
      if (res.story) return `Refreshed ${res.story.name}: ${res.story.status}`
      if (res.error) return res.error.message
      return 'No Copado User Story matched to the active branch.'
    })
  )

  subscriptions.push(
    orca.commands.register('copado.refreshAll', async () => {
      const res = await getAllWorktrees(true)
      const matched = res.rows.filter((r) => Boolean(r.storyId)).length
      return `Refreshed ${matched} tracked worktree${matched === 1 ? '' : 's'}.`
    })
  )

  subscriptions.push(
    orca.commands.register('copado.renameWorkspaceFromStory', async () => {
      const active = await resolveActiveWorkspace()
      if (!active?.workspaceId) {
        return 'No active workspace to rename.'
      }
      const result = await renameWorkspace(active.workspaceId)
      return `Renamed workspace to "${result.name}".`
    })
  )

  subscriptions.push(
    orca.commands.register('copado.runWorkStatus', async () => {
      const active = await resolveActiveWorkspace()
      if (!active?.workspaceId) {
        return 'No active workspace.'
      }
      const result = await runCliAction(active.workspaceId, 'status')
      return `Running "${result.command}" in a new terminal.`
    })
  )

  // Panel RPC handlers.
  subscriptions.push(
    orca.panels.handle('copado.getActive', async (input, { signal }) => {
      return refreshActive({ forceRefresh: Boolean(input?.forceRefresh), emit: false, signal })
    })
  )

  subscriptions.push(
    orca.panels.handle('copado.getAllWorktrees', async (input) => {
      return getAllWorktrees(Boolean(input?.forceRefresh))
    })
  )

  subscriptions.push(
    orca.panels.handle('copado.getBacklog', async (input) => {
      return getBacklog(input ?? {})
    })
  )

  subscriptions.push(
    orca.panels.handle('copado.linkWorkspace', async ({ workspaceId, storyId }) => {
      const normalized = normalizeStoryId(storyId)
      if (!normalized) {
        throw makeHostError('invalid_params', `Invalid Copado story ID "${storyId}". Expected e.g. US-0635828.`)
      }
      overrides[workspaceId] = normalized
      await persistOverrides()
      const res = await refreshActive({ forceRefresh: true, emit: true })
      orca.panels.post('copado.worktreesUpdated', { updatedAt: now(), count: 1 })
      return res
    })
  )

  subscriptions.push(
    orca.panels.handle('copado.unlinkWorkspace', async ({ workspaceId }) => {
      delete overrides[workspaceId]
      await persistOverrides()
      const res = await refreshActive({ forceRefresh: false, emit: true })
      orca.panels.post('copado.worktreesUpdated', { updatedAt: now(), count: 1 })
      return res
    })
  )

  subscriptions.push(
    orca.panels.handle('copado.openWorkspace', async ({ workspaceId }) => {
      if (!orca.host.has('workspace.open')) {
        throw makeHostError('unavailable', 'This version of Orca does not support workspace.open.')
      }
      const res = await orca.host.call('workspace.open', { workspaceId })
      return { opened: res.opened }
    })
  )

  subscriptions.push(
    orca.panels.handle('copado.renameWorkspace', async ({ workspaceId, storyId }) => {
      return renameWorkspace(workspaceId, storyId)
    })
  )

  subscriptions.push(
    orca.panels.handle('copado.createWorktree', async (input) => {
      if (!orca.host.has('workspace.create')) {
        throw makeHostError('unavailable', 'This version of Orca does not support workspace.create.')
      }
      const branch = buildFeatureBranchName(input.storyName, settings.branchPrefix, input.branchSlug)
      const name = buildWorkspaceDisplayName(normalizeStoryId(input.storyName)!, input.title)
      const rewrite: PendingBranchRewrite = {
        projectId: input.projectId,
        name,
        branch,
        expiresAt: now() + PENDING_BRANCH_TTL_MS
      }
      pendingBranchRewrites.push(rewrite)
      try {
        const created = await orca.host.call('workspace.create', {
          projectId: input.projectId,
          ...(input.hostId ? { hostId: input.hostId } : {}),
          name,
          ...(input.baseBranch ? { baseBranch: input.baseBranch } : {}),
          open: true
        })
        orca.panels.post('copado.worktreesUpdated', { updatedAt: now(), count: 1 })
        return { workspaceId: created.workspaceId, branch }
      } finally {
        const idx = pendingBranchRewrites.indexOf(rewrite)
        if (idx !== -1) {
          pendingBranchRewrites.splice(idx, 1)
        }
      }
    })
  )

  subscriptions.push(
    orca.panels.handle('copado.runCliAction', async ({ workspaceId, action }) => {
      return runCliAction(workspaceId, action)
    })
  )

  subscriptions.push(
    orca.panels.handle('copado.fetchWorkStatus', async ({ workspaceId }) => {
      return fetchWorkStatus(workspaceId)
    })
  )

  return {
    async dispose(): Promise<void> {
      disposed = true
      if (pollTimer !== null) {
        clearInterval(pollTimer)
        pollTimer = null
      }
      for (const controller of activeControllers) {
        controller.abort()
      }
      activeControllers.clear()
      inFlight.clear()
      while (subscriptions.length > 0) {
        subscriptions.pop()?.dispose()
      }
      await persistStoriesPromise
    }
  }
}

let activeController: WorkerController | null = null

export default async function activate(orca: OrcaWorkerApi): Promise<void> {
  if (activeController) {
    await activeController.dispose()
    activeController = null
  }
  activeController = await createWorkerController(orca)
}

export async function deactivate(): Promise<void> {
  if (activeController) {
    await activeController.dispose()
    activeController = null
  }
}
