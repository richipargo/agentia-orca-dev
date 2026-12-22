import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { InFlightDeduper, isFresh, runWithConcurrency } from '../worker/cache.ts'

describe('cache utilities', () => {
  test('checks TTL freshness correctly', () => {
    assert.equal(isFresh(1000, 60, 30_000), true)
    assert.equal(isFresh(1000, 60, 62_000), false)
    assert.equal(isFresh(null, 60, 1000), false)
  })

  test('deduplicates concurrent in-flight requests', async () => {
    const deduper = new InFlightDeduper()
    let invocations = 0
    const fn = async () => {
      invocations += 1
      await new Promise((r) => setTimeout(r, 15))
      return 'ok'
    }
    const results = await Promise.all([
      deduper.run('k', fn),
      deduper.run('k', fn),
      deduper.run('k', fn),
      deduper.run('k', fn),
      deduper.run('k', fn)
    ])
    assert.equal(invocations, 1)
    assert.deepEqual(results, ['ok', 'ok', 'ok', 'ok', 'ok'])
    assert.equal(deduper.size, 0)
  })

  test('bounds concurrency', async () => {
    let active = 0
    let maxActive = 0
    const output = await runWithConcurrency([1, 2, 3, 4, 5, 6], 2, async (n) => {
      active += 1
      maxActive = Math.max(maxActive, active)
      await new Promise((r) => setTimeout(r, 10))
      active -= 1
      return n * 10
    })
    assert.equal(maxActive, 2)
    assert.deepEqual(output, [10, 20, 30, 40, 50, 60])
  })
})
