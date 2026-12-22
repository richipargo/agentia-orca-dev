import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import {
  CopadoCliError,
  classifyCliError,
  createAgentiaClient,
  extractJsonFromOutput,
  resolveAgentiaBinary
} from '../worker/agentia.ts'
import { SAMPLE_STORY_JSON } from './fixtures.ts'

describe('agentia client', () => {
  test('extracts JSON even when CLI prints update warnings around stdout', () => {
    const noisy = `Warning: A newer version of @copado/agentia-cli is available.\n${JSON.stringify({ result: { ok: true } })}\nDone.\n`
    assert.deepEqual(extractJsonFromOutput(noisy), { result: { ok: true } })
  })

  test('passes expected args and cwd to execFile', async () => {
    const calls: { file: string; args: readonly string[]; cwd?: string }[] = []
    const client = createAgentiaClient({
      existsSync: () => false,
      now: () => 42,
      execFile: async (file, args, opts) => {
        calls.push({ file, args, cwd: opts.cwd })
        return { stdout: JSON.stringify(SAMPLE_STORY_JSON), stderr: '' }
      }
    })

    const item = await client.getWorkItem('US-0635828', {
      cwd: '/repo/cicd-gateway',
      includeAheadBehind: true,
      includeTestResult: true
    })
    assert.equal(item.name, 'US-0635828')
    assert.equal(item.fetchedAt, 42)
    assert.equal(calls.length, 1)
    assert.equal(calls[0].cwd, '/repo/cicd-gateway')
    assert.deepEqual(calls[0].args, [
      'cicd',
      'work',
      'get',
      'US-0635828',
      '--json',
      '--user-stories-ahead-behind',
      '--test-result'
    ])
  })

  test('retries without optional flags when CLI reports unknown flag', async () => {
    const calls: (readonly string[])[] = []
    const client = createAgentiaClient({
      existsSync: () => false,
      execFile: async (_file, args) => {
        calls.push(args)
        if (args.includes('--user-stories-ahead-behind')) {
          throw Object.assign(new Error('Nonexistent flag: --user-stories-ahead-behind'), {
            stderr: 'Nonexistent flag: --user-stories-ahead-behind'
          })
        }
        return { stdout: JSON.stringify(SAMPLE_STORY_JSON), stderr: '' }
      }
    })

    const item = await client.getWorkItem('US-0635828', { includeAheadBehind: true })
    assert.equal(item.name, 'US-0635828')
    assert.equal(calls.length, 2)
    assert.deepEqual(calls[1], ['cicd', 'work', 'get', 'US-0635828', '--json'])
  })

  test('resolves common binary fallback paths', () => {
    const bin = resolveAgentiaBinary('agentia', {
      homedir: () => '/Users/test',
      existsSync: (p) => p === '/opt/homebrew/bin/agentia',
      readdirSync: () => []
    })
    assert.equal(bin, '/opt/homebrew/bin/agentia')
  })

  test('classifies ENOENT, auth, not found, and timeout errors', () => {
    assert.equal(
      classifyCliError(Object.assign(new Error('spawn agentia ENOENT'), { code: 'ENOENT' }), '', '', 'agentia').code,
      'CLI_NOT_FOUND'
    )
    assert.equal(
      classifyCliError(new Error('HTTP 401 Unauthorized'), '', 'Missing credential; run agentia auth set', 'agentia').code,
      'AUTH_REQUIRED'
    )
    assert.equal(
      classifyCliError(new Error('404 Not Found'), '', 'User story not found', 'agentia').code,
      'STORY_NOT_FOUND'
    )
    assert.equal(
      classifyCliError(Object.assign(new Error('killed'), { killed: true }), '', '', 'agentia').code,
      'TIMEOUT'
    )
  })

  test('wraps CLI failures as CopadoCliError', async () => {
    const client = createAgentiaClient({
      existsSync: () => false,
      execFile: async () => {
        throw Object.assign(new Error('401 Unauthorized'), { stderr: '401 Unauthorized' })
      }
    })
    await assert.rejects(
      () => client.getWorkItem('US-0635828'),
      (err: unknown) => err instanceof CopadoCliError && err.details.code === 'AUTH_REQUIRED'
    )
  })
})
