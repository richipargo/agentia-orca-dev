import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { htmlToMarkdown } from '../worker/html-to-markdown.ts'
import { SAMPLE_STORY_JSON } from './fixtures.ts'

describe('htmlToMarkdown', () => {
  test('converts real Copado functionalRequirements HTML cleanly', () => {
    const md = htmlToMarkdown(SAMPLE_STORY_JSON.result.functionalRequirements)
    assert.ok(md)
    assert.match(md, /## Summary/)
    assert.match(md, /### 1\. Request code/)
    assert.match(md, /`copado__Org__c`/)
    assert.match(md, /```\n\{ "username": "dev\.user@example\.com", "sandbox": false, "eca": false \}\n```/)
    assert.match(md, /- `username` is required/)
    assert.match(md, /## Out of scope/)
    assert.doesNotMatch(md, /<\/?(h2|h3|p|ul|li|pre|code|strong)>/i)
    assert.doesNotMatch(md, /&quot;/)
  })

  test('converts real Copado technicalSpecifications HTML cleanly', () => {
    const md = htmlToMarkdown(SAMPLE_STORY_JSON.result.technicalSpecifications)
    assert.ok(md)
    assert.match(md, /## Implementation/)
    assert.match(md, /\*\*Router:\*\*/)
    assert.match(md, /`domains\/corpus\/v1\/environments`/)
    assert.match(md, /## Tests/)
    assert.doesNotMatch(md, /<\/?(h2|p|ul|li|code|strong)>/i)
  })

  test('strips unsafe schemes and script tags', () => {
    const md = htmlToMarkdown(
      '<script>alert(1)</script><p><a href="javascript:alert(1)">Bad</a> and <a href="https://copado.com">Good</a></p>'
    )
    assert.equal(md, 'Bad and [Good](https://copado.com)')
  })

  test('returns null for empty input', () => {
    assert.equal(htmlToMarkdown(''), null)
    assert.equal(htmlToMarkdown('   '), null)
    assert.equal(htmlToMarkdown(null), null)
  })
})
