import { execFile as nodeExecFile, type ExecFileException } from 'node:child_process'
import { existsSync as nodeExistsSync, readdirSync as nodeReaddirSync } from 'node:fs'
import { homedir as nodeHomedir } from 'node:os'
import { isAbsolute as nodeIsAbsolute, join as nodeJoin } from 'node:path'
import type {
  CliActionKind,
  CopadoError,
  CopadoWorkItem,
  CopadoWorkStatus,
  CopadoWorkSummary
} from '../src/protocol.ts'
import { normalizeWorkItem, normalizeWorkList, normalizeWorkStatus } from './normalize.ts'

const DEFAULT_TIMEOUT_MS = 25_000
const DEFAULT_MAX_BUFFER = 8 * 1024 * 1024

export type ExecFileResult = { stdout: string; stderr: string }

export type ExecFileFn = (
  file: string,
  args: readonly string[],
  options: {
    cwd?: string
    timeout?: number
    maxBuffer?: number
    signal?: AbortSignal
  }
) => Promise<ExecFileResult>

export type AgentiaClientDeps = {
  execFile?: ExecFileFn
  existsSync?: (path: string) => boolean
  readdirSync?: (path: string) => string[]
  homedir?: () => string
  now?: () => number
  timeoutMs?: number
}

export type GetWorkItemOptions = {
  binary?: string
  cwd?: string
  includeAheadBehind?: boolean
  includeTestResult?: boolean
  signal?: AbortSignal
}

export type ListWorkItemsOptions = {
  binary?: string
  cwd?: string
  assignedToMe?: boolean
  status?: string
  projectName?: string
  signal?: AbortSignal
}

export type GetWorkStatusOptions = {
  binary?: string
  cwd: string
  signal?: AbortSignal
}

export type AgentiaClient = {
  getWorkItem(storyId: string, options?: GetWorkItemOptions): Promise<CopadoWorkItem>
  listWorkItems(options?: ListWorkItemsOptions): Promise<CopadoWorkSummary[]>
  getWorkStatus(options: GetWorkStatusOptions): Promise<CopadoWorkStatus>
  resolveBinary(configuredPath?: string): string
  buildTerminalCommand(action: CliActionKind, configuredPath?: string): string
}

export class CopadoCliError extends Error {
  readonly details: CopadoError

  constructor(details: CopadoError) {
    super(details.message)
    this.name = 'CopadoCliError'
    this.details = details
  }
}

function defaultExecFile(
  file: string,
  args: readonly string[],
  options: { cwd?: string; timeout?: number; maxBuffer?: number; signal?: AbortSignal }
): Promise<ExecFileResult> {
  return new Promise((resolve, reject) => {
    nodeExecFile(
      file,
      args,
      {
        cwd: options.cwd,
        timeout: options.timeout ?? DEFAULT_TIMEOUT_MS,
        maxBuffer: options.maxBuffer ?? DEFAULT_MAX_BUFFER,
        signal: options.signal,
        encoding: 'utf8'
      },
      (error: ExecFileException | null, stdout: string, stderr: string) => {
        if (error) {
          const enriched = Object.assign(error, { stdout, stderr })
          reject(enriched)
          return
        }
        resolve({ stdout, stderr })
      }
    )
  })
}

function compareSemverDesc(a: string, b: string): number {
  const pa = a.replace(/^v/, '').split('.').map((n) => Number.parseInt(n, 10) || 0)
  const pb = b.replace(/^v/, '').split('.').map((n) => Number.parseInt(n, 10) || 0)
  for (let i = 0; i < Math.max(pa.length, pb.length); i += 1) {
    const diff = (pb[i] ?? 0) - (pa[i] ?? 0)
    if (diff !== 0) return diff
  }
  return 0
}

export function resolveAgentiaBinary(
  configuredPath: string | undefined,
  deps: Pick<AgentiaClientDeps, 'existsSync' | 'readdirSync' | 'homedir'> = {}
): string {
  const raw = typeof configuredPath === 'string' && configuredPath.trim() ? configuredPath.trim() : 'agentia'
  if (raw !== 'agentia' && (nodeIsAbsolute(raw) || raw.includes('/') || raw.includes('\\'))) {
    return raw
  }

  const exists = deps.existsSync ?? nodeExistsSync
  const readdir = deps.readdirSync ?? nodeReaddirSync
  const home = (deps.homedir ?? nodeHomedir)()

  const candidates = [
    '/opt/homebrew/bin/agentia',
    '/usr/local/bin/agentia',
    nodeJoin(home, '.npm-global', 'bin', 'agentia'),
    nodeJoin(home, '.volta', 'bin', 'agentia'),
    nodeJoin(home, '.local', 'bin', 'agentia')
  ]

  try {
    const nvmDir = nodeJoin(home, '.nvm', 'versions', 'node')
    if (exists(nvmDir)) {
      const versions = readdir(nvmDir).sort(compareSemverDesc)
      for (const version of versions) {
        candidates.push(nodeJoin(nvmDir, version, 'bin', 'agentia'))
      }
    }
  } catch {
    // Ignore unreadable nvm directory.
  }

  for (const candidate of candidates) {
    try {
      if (exists(candidate)) {
        return candidate
      }
    } catch {
      // Continue checking other candidates.
    }
  }

  return raw
}

export function extractJsonFromOutput(stdout: string): unknown {
  const trimmed = stdout.trim()
  if (!trimmed) {
    throw new Error('CLI returned empty output')
  }
  try {
    return JSON.parse(trimmed)
  } catch {
    // Fall back to scanning for the outermost JSON object or array (handles update banners).
  }

  let start = -1
  let openChar = ''
  let closeChar = ''
  for (let i = 0; i < trimmed.length; i += 1) {
    const ch = trimmed[i]
    if (ch === '{' || ch === '[') {
      start = i
      openChar = ch
      closeChar = ch === '{' ? '}' : ']'
      break
    }
  }
  if (start === -1) {
    throw new Error('Could not find JSON payload in CLI output')
  }

  let depth = 0
  let inString = false
  let escaped = false
  for (let i = start; i < trimmed.length; i += 1) {
    const ch = trimmed[i]
    if (inString) {
      if (escaped) {
        escaped = false
      } else if (ch === '\\') {
        escaped = true
      } else if (ch === '"') {
        inString = false
      }
      continue
    }
    if (ch === '"') {
      inString = true
      continue
    }
    if (ch === openChar) {
      depth += 1
    } else if (ch === closeChar) {
      depth -= 1
      if (depth === 0) {
        return JSON.parse(trimmed.slice(start, i + 1))
      }
    }
  }

  throw new Error('Unterminated JSON payload in CLI output')
}

export function classifyCliError(
  error: unknown,
  stdout: string,
  stderr: string,
  command: string
): CopadoError {
  const errObj = typeof error === 'object' && error !== null ? (error as Record<string, unknown>) : {}
  const errCode = typeof errObj.code === 'string' ? errObj.code : ''
  const killed = Boolean(errObj.killed)
  const rawMessage = error instanceof Error ? error.message : String(error)
  const combined = `${stderr}\n${stdout}\n${rawMessage}`.trim()
  const lower = combined.toLowerCase()

  if (errCode === 'ENOENT') {
    return {
      code: 'CLI_NOT_FOUND',
      message: 'Could not find the Agentia CLI executable.',
      hint: 'Install @copado/agentia-cli globally or configure the "Agentia CLI path" setting.',
      command: 'npm install -g @copado/agentia-cli@latest'
    }
  }

  if (killed || errCode === 'ETIMEDOUT' || errCode === 'ABORT_ERR' || lower.includes('timed out')) {
    return {
      code: 'TIMEOUT',
      message: `Agentia command timed out or was cancelled (${command}).`,
      hint: 'Check network/proxy connectivity and try refreshing again.',
      command
    }
  }

  if (
    /\b(401|403)\b/.test(combined) ||
    lower.includes('unauthorized') ||
    lower.includes('unauthenticated') ||
    lower.includes('not authenticated') ||
    lower.includes('missing credential') ||
    lower.includes('no gateway credential') ||
    lower.includes('auth set') ||
    lower.includes('invalid api key') ||
    lower.includes('api key') && lower.includes('missing')
  ) {
    return {
      code: 'AUTH_REQUIRED',
      message: 'Copado Agentia CLI authentication is required or expired.',
      hint: 'Run the command below in a terminal to store your Copado CI/CD API key in the OS keychain.',
      command: 'agentia auth set --cicd <api-key> --region <region>'
    }
  }

  if (
    /\b404\b/.test(combined) ||
    lower.includes('not found') ||
    lower.includes('does not exist') ||
    lower.includes('no user story')
  ) {
    return {
      code: 'STORY_NOT_FOUND',
      message: 'Copado could not find that User Story.',
      hint: 'Verify the US ID in your branch name or manually link the correct story ID.',
      command
    }
  }

  const concise = (stderr || stdout || rawMessage).trim().split('\n').slice(0, 4).join(' ').trim()
  return {
    code: 'CLI_ERROR',
    message: concise || 'Agentia CLI command failed.',
    hint: 'Verify that `agentia` works inside this repository terminal and check your proxy settings if applicable.',
    command
  }
}

function isUnknownFlagError(stderr: string, stdout: string, message: string): boolean {
  const combined = `${stderr}\n${stdout}\n${message}`.toLowerCase()
  return (
    combined.includes('nonexistent flag') ||
    combined.includes('unknown flag') ||
    combined.includes('unexpected argument') ||
    combined.includes('unrecognized flag')
  )
}

function shellQuote(arg: string): string {
  if (/^[A-Za-z0-9_./:-]+$/.test(arg)) {
    return arg
  }
  return `'${arg.replace(/'/g, "'\\''")}'`
}

export function createAgentiaClient(deps: AgentiaClientDeps = {}): AgentiaClient {
  const execFile = deps.execFile ?? defaultExecFile
  const now = deps.now ?? Date.now
  const timeoutMs = deps.timeoutMs ?? DEFAULT_TIMEOUT_MS

  const resolveBinary = (configuredPath?: string): string =>
    configuredPath && configuredPath !== 'agentia'
      ? configuredPath
      : resolveAgentiaBinary(configuredPath, deps)

  const runJsonCommand = async (
    configuredPath: string | undefined,
    args: readonly string[],
    options: { cwd?: string; signal?: AbortSignal }
  ): Promise<{ json: unknown; command: string }> => {
    const primaryBinary = configuredPath?.trim() || 'agentia'
    const resolvedBinary = resolveBinary(primaryBinary)
    const command = `${primaryBinary} ${args.join(' ')}`

    const invoke = async (bin: string): Promise<ExecFileResult> =>
      execFile(bin, args, {
        cwd: options.cwd,
        timeout: timeoutMs,
        maxBuffer: DEFAULT_MAX_BUFFER,
        signal: options.signal
      })

    let result: ExecFileResult
    try {
      result = await invoke(resolvedBinary)
    } catch (firstError) {
      const errObj = firstError as { code?: string; stdout?: string; stderr?: string }
      // Retry with explicit common-location fallback if bare 'agentia' returned ENOENT.
      if (errObj?.code === 'ENOENT' && primaryBinary === 'agentia' && resolvedBinary === 'agentia') {
        const fallback = resolveAgentiaBinary('agentia', deps)
        if (fallback !== 'agentia') {
          try {
            result = await invoke(fallback)
          } catch (fallbackError) {
            const fbObj = fallbackError as { stdout?: string; stderr?: string }
            throw new CopadoCliError(
              classifyCliError(fallbackError, fbObj?.stdout ?? '', fbObj?.stderr ?? '', command)
            )
          }
        } else {
          throw new CopadoCliError(
            classifyCliError(firstError, errObj?.stdout ?? '', errObj?.stderr ?? '', command)
          )
        }
      } else {
        throw new CopadoCliError(
          classifyCliError(firstError, errObj?.stdout ?? '', errObj?.stderr ?? '', command)
        )
      }
    }

    try {
      return { json: extractJsonFromOutput(result.stdout), command }
    } catch (parseErr) {
      const message = parseErr instanceof Error ? parseErr.message : String(parseErr)
      throw new CopadoCliError({
        code: 'INVALID_JSON',
        message: `Failed to parse JSON from Agentia CLI: ${message}`,
        hint: 'Try running the command in a terminal to inspect its raw output.',
        command
      })
    }
  }

  return {
    resolveBinary,

    async getWorkItem(storyId: string, options: GetWorkItemOptions = {}): Promise<CopadoWorkItem> {
      const baseArgs = ['cicd', 'work', 'get', storyId, '--json']
      const optionalArgs: string[] = []
      if (options.includeAheadBehind) optionalArgs.push('--user-stories-ahead-behind')
      if (options.includeTestResult) optionalArgs.push('--test-result')

      let json: unknown
      try {
        const res = await runJsonCommand(options.binary, [...baseArgs, ...optionalArgs], options)
        json = res.json
      } catch (err) {
        if (
          optionalArgs.length > 0 &&
          err instanceof CopadoCliError &&
          err.details.code === 'CLI_ERROR' &&
          isUnknownFlagError('', '', err.details.message)
        ) {
          const retry = await runJsonCommand(options.binary, baseArgs, options)
          json = retry.json
        } else {
          throw err
        }
      }

      try {
        return normalizeWorkItem(json, now())
      } catch (normErr) {
        throw new CopadoCliError({
          code: 'INVALID_JSON',
          message: normErr instanceof Error ? normErr.message : String(normErr),
          command: `agentia cicd work get ${storyId} --json`
        })
      }
    },

    async listWorkItems(options: ListWorkItemsOptions = {}): Promise<CopadoWorkSummary[]> {
      const args = ['cicd', 'work', 'list']
      if (options.assignedToMe !== false) args.push('--assigned-to-me')
      if (options.status?.trim()) args.push('--status', options.status.trim())
      if (options.projectName?.trim()) args.push('--project-name', options.projectName.trim())
      args.push('--json')

      const { json } = await runJsonCommand(options.binary, args, options)
      return normalizeWorkList(json)
    },

    async getWorkStatus(options: GetWorkStatusOptions): Promise<CopadoWorkStatus> {
      const { json } = await runJsonCommand(
        options.binary,
        ['cicd', 'work', 'status', '--json'],
        options
      )
      return normalizeWorkStatus(json, now())
    },

    buildTerminalCommand(action: CliActionKind, configuredPath?: string): string {
      const bin = shellQuote(resolveBinary(configuredPath))
      switch (action) {
        case 'status':
          return `${bin} cicd work status`
        case 'publish-dry-run':
          return `${bin} cicd work publish --dry-run`
        case 'publish':
          return `${bin} cicd work publish`
        case 'test':
          return `${bin} cicd work test`
        case 'submit':
          return `${bin} cicd work submit`
      }
    }
  }
}
