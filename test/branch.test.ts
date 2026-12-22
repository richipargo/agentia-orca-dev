import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import {
  buildFeatureBranchName,
  buildWorkspaceDisplayName,
  extractStoryIdFromBranch,
  normalizeStoryId,
  resolveStoryMatch
} from '../worker/branch.ts'

describe('branch matching', () => {
  test('matches exact and prefixed feature branches', () => {
    assert.deepEqual(extractStoryIdFromBranch('feature/US-0635828'), { storyId: 'US-0635828' })
    assert.deepEqual(extractStoryIdFromBranch('feature/US-0635828-something'), {
      storyId: 'US-0635828'
    })
    assert.deepEqual(extractStoryIdFromBranch('feature/US-0635828_jwt_auth'), {
      storyId: 'US-0635828'
    })
    assert.deepEqual(extractStoryIdFromBranch('feature/us-0635828-lowercase'), {
      storyId: 'US-0635828'
    })
    assert.deepEqual(extractStoryIdFromBranch('origin/feature/US-061234-desc'), {
      storyId: 'US-061234'
    })
    assert.deepEqual(extractStoryIdFromBranch('bugfix/US-061234-hotfix'), {
      storyId: 'US-061234'
    })
    assert.deepEqual(extractStoryIdFromBranch('US-0635828'), { storyId: 'US-0635828' })
  })

  test('ignores non-matching branches', () => {
    assert.deepEqual(extractStoryIdFromBranch('main'), { storyId: null })
    assert.deepEqual(extractStoryIdFromBranch('develop'), { storyId: null })
    assert.deepEqual(extractStoryIdFromBranch('feature/login-page'), { storyId: null })
    assert.deepEqual(extractStoryIdFromBranch('feature/US-abc'), { storyId: null })
    assert.deepEqual(extractStoryIdFromBranch(null), { storyId: null })
  })

  test('supports custom regex and handles invalid regex without throwing', () => {
    assert.deepEqual(
      extractStoryIdFromBranch('work/BUG-42-fix', '(?:^|/)(BUG-\\d+)(?:$|-|/)'),
      { storyId: 'BUG-42' }
    )
    const invalid = extractStoryIdFromBranch('feature/US-0635828', '[unclosed(')
    assert.equal(invalid.storyId, null)
    assert.match(invalid.regexError ?? '', /Invalid branch pattern regex/)
  })

  test('override takes precedence over branch name', () => {
    const match = resolveStoryMatch('wt-1', 'feature/US-0635828', { 'wt-1': 'us-0699999' })
    assert.deepEqual(match, { storyId: 'US-0699999', source: 'override' })
  })

  test('rejects unsafe story IDs', () => {
    assert.equal(normalizeStoryId('US-0635828; rm -rf /'), null)
    assert.equal(normalizeStoryId('$(whoami)'), null)
    assert.equal(normalizeStoryId('a'), null)
    assert.equal(normalizeStoryId('  us-0635828  '), 'US-0635828')
  })

  test('builds feature branch names and workspace display names', () => {
    assert.equal(buildFeatureBranchName('US-0635828'), 'feature/US-0635828')
    assert.equal(buildFeatureBranchName('US-0635828', 'feature', 'JWT Auth!'), 'feature/US-0635828-jwt-auth')
    assert.equal(buildFeatureBranchName('US-0635828', '', 'fix'), 'US-0635828-fix')
    assert.equal(
      buildWorkspaceDisplayName('US-0635828', 'Short title'),
      'US-0635828: Short title'
    )
    const longName = buildWorkspaceDisplayName('US-0635828', 'A'.repeat(120))
    assert.ok(longName.length <= 80)
    assert.ok(longName.endsWith('...'))
  })
})
