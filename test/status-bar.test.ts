import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { formatStatusBarUpdate, statusToTone } from '../worker/status-bar.ts'
import { normalizeWorkItem } from '../worker/normalize.ts'
import { SAMPLE_STORY_JSON } from './fixtures.ts'

describe('status bar formatter', () => {
  test('maps Copado statuses to Orca tones', () => {
    assert.equal(statusToTone('Released'), 'success')
    assert.equal(statusToTone('Completed'), 'success')
    assert.equal(statusToTone('Development In Progress'), 'accent')
    assert.equal(statusToTone('Ready for Testing'), 'warning')
    assert.equal(statusToTone('Blocked'), 'danger')
    assert.equal(statusToTone('Draft'), 'neutral')
  })

  test('hides status bar when no story is matched', () => {
    assert.deepEqual(formatStatusBarUpdate(null, { storyId: null, source: 'none' }, null), {
      id: 'active-work-item',
      visible: false
    })
  })

  test('formats story within Orca length limits', () => {
    const story = normalizeWorkItem(SAMPLE_STORY_JSON)
    story.status = 'Very Long Custom Status Name That Definitely Exceeds Sixty Four Characters In Total'
    story.title = 'T'.repeat(300)
    const update = formatStatusBarUpdate(story, { storyId: story.name, source: 'branch' }, null)
    assert.equal(update.visible, true)
    assert.ok((update.text?.length ?? 0) <= 64)
    assert.ok((update.tooltip?.length ?? 0) <= 256)
  })
})
