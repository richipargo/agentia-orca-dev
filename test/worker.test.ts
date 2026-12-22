import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import type { OrcaWorkerApi } from 'orca/worker'
import { createWorkerController } from '../worker/main.ts'
import { normalizeWorkItem, normalizeWorkList, normalizeWorkStatus } from '../worker/normalize.ts'
import type { AgentiaClient } from '../worker/agentia.ts'
import { SAMPLE_STORY_JSON, SAMPLE_WORK_LIST_JSON, SAMPLE_WORK_STATUS_JSON } from './fixtures.ts'

function createMockOrca() {
  const storage = new Map<string, unknown>()
  const settings: Record<string, unknown> = {
    branchPattern: '(?:^|[/\\-_])(US-\\d+)(?:$|[/\\-_])',
    branchPrefix: 'feature/',
    agentiaPath: 'agentia',
    includeAheadBehind: true,
    includeTestResult: false,
    cacheTtlSeconds: 120,
    autoRefreshSeconds: 0,
    copadoOrgUrl: 'https://copado.lightning.force.com',
    autoRenameWorkspace: false,
    notifyOnStatusChange: false
  }
  const commands = new Map<string, (args: unknown, ctx: { signal: AbortSignal }) => unknown>()
  const events = new Map<string, ((payload: unknown) => unknown)[]>()
  const hooks = new Map<string, ((event: Record<string, unknown>, next: (e?: Record<string, unknown>) => unknown) => unknown)[]>()
  const handlers = new Map<string, (input: unknown, ctx: { panel: { id: string; surface: 'panel'; contributionId: string }; signal: AbortSignal }) => unknown>()
  const posts: { event: string; payload: unknown }[] = []
  const hostCalls: { method: string; params: unknown }[] = []

  const workspaces = [
    {
      id: 'wt-1',
      kind: 'worktree' as const,
      name: 'US-0635828',
      project: 'cicd-gateway',
      projectId: 'proj-1',
      path: '/repo/cicd-gateway',
      branch: 'feature/US-0635828-jwt-auth',
      hostId: 'local',
      status: { state: 'working', unread: false, terminalCount: 1, lastActivityAt: 1000 }
    },
    {
      id: 'wt-2',
      kind: 'worktree' as const,
      name: 'main',
      project: 'cicd-gateway',
      projectId: 'proj-1',
      path: '/repo/cicd-gateway-main',
      branch: 'main',
      hostId: 'local',
      status: { state: 'inactive', unread: false, terminalCount: 0, lastActivityAt: null }
    }
  ]

  const orca = {
    api: { major: 1, minor: 10 },
    grantedCapabilities: [
      'workspace:read',
      'workspace:write',
      'workspace:create',
      'terminal:send',
      'storage:own',
      'settings:own',
      'notifications:show'
    ],
    commands: {
      register(id: string, fn: (args: unknown, ctx: { signal: AbortSignal }) => unknown) {
        commands.set(id, fn)
        return { dispose: () => void commands.delete(id) }
      }
    },
    events: {
      on(name: string, fn: (payload: unknown) => unknown) {
        const list = events.get(name) ?? []
        list.push(fn)
        events.set(name, list)
        return { dispose: () => void 0 }
      }
    },
    hooks: {
      on(name: string, fn: (event: Record<string, unknown>, next: (e?: Record<string, unknown>) => unknown) => unknown) {
        const list = hooks.get(name) ?? []
        list.push(fn)
        hooks.set(name, list)
        return { dispose: () => void 0 }
      }
    },
    host: {
      has: () => true,
      async call(method: string, params?: unknown) {
        hostCalls.push({ method, params })
        switch (method) {
          case 'workspace.readContext':
            return {
              workspaceId: 'wt-1',
              branch: 'feature/US-0635828-jwt-auth',
              displayName: 'US-0635828',
              terminals: []
            }
          case 'workspace.list':
            return { workspaces, truncated: false }
          case 'project.list':
            return {
              projects: [
                { id: 'proj-1', name: 'cicd-gateway', kind: 'git', hostId: 'local', path: '/repo/cicd-gateway' }
              ],
              truncated: false
            }
          case 'workspace.open':
            return { opened: true }
          case 'workspace.rename':
            return { name: (params as { name: string }).name }
          case 'workspace.create': {
            const p = params as { projectId: string; name: string; branch?: string }
            const createHooks = hooks.get('workspace.create.before') ?? []
            let event: Record<string, unknown> = { kind: 'worktree', projectId: p.projectId, name: p.name }
            for (const h of createHooks) {
              const res = h(event, (next) => ({ __continue: true, event: next ?? event })) as {
                __continue?: boolean
                event?: Record<string, unknown>
              }
              if (res?.__continue && res.event) event = res.event
            }
            hostCalls.push({ method: '__created_branch__', params: event.branch })
            return { workspaceId: 'wt-new' }
          }
          case 'terminal.create':
            return { terminalId: 'term-1' }
          case 'statusBar.update':
            return { ok: true }
          case 'notifications.show':
            return { delivered: true }
          default:
            throw new Error(`Unexpected host call: ${method}`)
        }
      }
    },
    panels: {
      handle(name: string, fn: (input: unknown, ctx: { panel: { id: string; surface: 'panel'; contributionId: string }; signal: AbortSignal }) => unknown) {
        handlers.set(name, fn)
        return { dispose: () => void handlers.delete(name) }
      },
      post(event: string, payload?: unknown) {
        posts.push({ event, payload })
      }
    },
    storage: {
      async get(key: string) {
        return storage.get(key) ?? null
      },
      async set(key: string, value: unknown) {
        storage.set(key, value)
      },
      async delete(key: string) {
        storage.delete(key)
      },
      async keys() {
        return [...storage.keys()]
      },
      onDidChange() {
        return { dispose: () => void 0 }
      }
    },
    settings: {
      async get(key?: string) {
        return key ? settings[key] : { ...settings }
      },
      async set(key: string, value: unknown) {
        settings[key] = value
      },
      onDidChange() {
        return { dispose: () => void 0 }
      }
    },
    secrets: {
      async get() {
        return null
      },
      async set() {},
      async delete() {}
    },
    log() {}
  }

  return {
    orca: orca as unknown as OrcaWorkerApi,
    commands,
    events,
    hooks,
    handlers,
    posts,
    hostCalls
  }
}

function createMockClient(): AgentiaClient {
  return {
    async getWorkItem(storyId) {
      const story = normalizeWorkItem(SAMPLE_STORY_JSON, 1000)
      return { ...story, name: storyId }
    },
    async listWorkItems() {
      return normalizeWorkList(SAMPLE_WORK_LIST_JSON)
    },
    async getWorkStatus() {
      return normalizeWorkStatus(SAMPLE_WORK_STATUS_JSON, 2000)
    },
    resolveBinary: () => 'agentia',
    buildTerminalCommand: (action) =>
      action === 'publish-dry-run' ? 'agentia cicd work publish --dry-run' : `agentia cicd work ${action}`
  }
}

describe('worker controller', () => {
  test('matches active branch, updates status bar, handles RPCs and hooks', async () => {
    const mock = createMockOrca()
    const controller = await createWorkerController(mock.orca, { client: createMockClient(), now: () => 5000 })

    const callRpc = async <T = unknown>(name: string, input?: unknown): Promise<T> => {
      const handler = mock.handlers.get(name)
      assert.ok(handler, `Missing handler ${name}`)
      return (await handler(input, {
        panel: { id: 'p1', surface: 'panel', contributionId: 'copado-work' },
        signal: new AbortController().signal
      })) as T
    }

    // 1. Active story
    const active = await callRpc<{ story: { name: string; status: string }; match: { storyId: string } }>(
      'copado.getActive',
      { forceRefresh: true }
    )
    assert.equal(active.match.storyId, 'US-0635828')
    assert.equal(active.story.status, 'Released')
    assert.ok(
      mock.hostCalls.some(
        (c) => c.method === 'statusBar.update' && (c.params as { text?: string }).text === 'US-0635828 · Released'
      )
    )

    // 2. Manual link & unlink
    await callRpc('copado.linkWorkspace', { workspaceId: 'wt-1', storyId: 'US-0636100' })
    const relinked = await callRpc<{ match: { storyId: string; source: string } }>('copado.getActive')
    assert.equal(relinked.match.storyId, 'US-0636100')
    assert.equal(relinked.match.source, 'override')
    await callRpc('copado.unlinkWorkspace', { workspaceId: 'wt-1' })

    // 3. All worktrees & backlog
    const worktrees = await callRpc<{ rows: { workspaceId: string; storyId: string | null }[] }>('copado.getAllWorktrees')
    assert.equal(worktrees.rows.length, 2)
    assert.equal(worktrees.rows[0].storyId, 'US-0635828')
    assert.equal(worktrees.rows[1].storyId, null)

    const backlog = await callRpc<{
      items: { name: string }[]
      linkedWorkspacesByStory: Record<string, { workspaceId: string }>
    }>('copado.getBacklog', { assignedToMe: true })
    assert.equal(backlog.items.length, 2)
    assert.equal(backlog.linkedWorkspacesByStory['US-0635828'].workspaceId, 'wt-1')

    // 4. Create worktree rewrites branch via workspace.create.before hook
    const created = await callRpc<{ workspaceId: string; branch: string }>('copado.createWorktree', {
      projectId: 'proj-1',
      storyName: 'US-0636100',
      title: 'Add webhook retries',
      branchSlug: 'webhook retries'
    })
    assert.equal(created.branch, 'feature/US-0636100-webhook-retries')
    assert.ok(
      mock.hostCalls.some((c) => c.method === '__created_branch__' && c.params === 'feature/US-0636100-webhook-retries')
    )

    // Unrelated workspace.create.before passes through untouched
    const hookFn = mock.hooks.get('workspace.create.before')![0]
    const unrelated = hookFn(
      { kind: 'worktree', projectId: 'proj-1', name: 'unrelated', branch: 'my-branch' },
      (e) => ({ __continue: true, event: e })
    ) as { event: { branch: string } }
    assert.equal(unrelated.event.branch, 'my-branch')

    // 5. Rename & terminal action
    const renamed = await callRpc<{ name: string }>('copado.renameWorkspace', { workspaceId: 'wt-1' })
    assert.match(renamed.name, /^US-0635828:/)
    const term = await callRpc<{ terminalId: string; command: string }>('copado.runCliAction', {
      workspaceId: 'wt-1',
      action: 'publish-dry-run'
    })
    assert.equal(term.terminalId, 'term-1')
    assert.equal(term.command, 'agentia cicd work publish --dry-run')

    // 6. Work status
    const status = await callRpc<{ workStatus: { state: string } }>('copado.fetchWorkStatus', {
      workspaceId: 'wt-1'
    })
    assert.equal(status.workStatus.state, 'Completed')

    await controller.dispose()
  })
})
