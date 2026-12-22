import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { buildRawPreview, normalizeWorkItem, normalizeWorkList, normalizeWorkStatus } from '../worker/normalize.ts'
import { SAMPLE_STORY_JSON, SAMPLE_WORK_LIST_JSON, SAMPLE_WORK_STATUS_JSON } from './fixtures.ts'

describe('normalize', () => {
  test('normalizes real US-0635828 payload and filters empty customFields', () => {
    const item = normalizeWorkItem(SAMPLE_STORY_JSON, 1700000000000)
    assert.equal(item.id, 'a16P70000072TzZIAU')
    assert.equal(item.name, 'US-0635828')
    assert.equal(item.title, '[Gateway] Authorize dev org credentials with JWT and emailed code')
    assert.equal(item.status, 'Released')
    assert.equal(item.projectName, 'CICD Gateway')
    assert.equal(item.teamName, 'Copado Labs')
    assert.equal(item.assigneeName, 'Ricardo Tapia Mancera')
    assert.equal(item.releaseName, 'CICD 3.0 Services 1.49 08-Dec-2026 🇪🇸🇮🇳🇺🇸')
    assert.equal(item.fetchedAt, 1700000000000)
    assert.equal(item.highlights.Lead_Time__c, '13.73')
    assert.equal(item.highlights.Date_Released__c, '2026-12-09')
    assert.equal(item.highlights.Type_of_resolution__c, 'Draft')
    assert.ok(item.functionalRequirementsMarkdown?.includes('## Summary'))
    assert.ok(item.technicalSpecificationsMarkdown?.includes('## Implementation'))

    // Null fields omitted; populated fields kept.
    assert.ok(!item.customFields.some((f) => f.apiName === 'Documentation__c'))
    assert.ok(!item.customFields.some((f) => f.apiName === 'Documentation_Completed__c'))
    assert.ok(item.customFields.some((f) => f.apiName === 'Lead_Time__c' && f.value === '13.73'))
    assert.ok(item.customFields.some((f) => f.apiName === 'Reproduced_in_Test_Org__c' && f.value === 'No'))

    // Preview omits picklist `options`.
    assert.doesNotMatch(item.rawPreview, /"options"/)
  })

  test('redacts sensitive fields and truncates large previews', () => {
    const preview = buildRawPreview({
      id: '1',
      oauthSignature: 'super-secret-sig',
      nested: { accessToken: 'tok-123', big: 'x'.repeat(2000) }
    }, 512)
    assert.match(preview, /\[REDACTED\]/)
    assert.doesNotMatch(preview, /super-secret-sig/)
    assert.match(preview, /truncated/)
  })

  test('normalizes work list and work status envelopes', () => {
    const list = normalizeWorkList(SAMPLE_WORK_LIST_JSON)
    assert.equal(list.length, 2)
    assert.equal(list[0].name, 'US-0635828')
    assert.equal(list[1].name, 'US-0636100')

    const status = normalizeWorkStatus(SAMPLE_WORK_STATUS_JSON, 123)
    assert.equal(status.state, 'Completed')
    assert.equal(status.executionId, 'exec-12345')
    assert.match(status.summary, /Completed/)
    assert.equal(status.fetchedAt, 123)
  })
})
