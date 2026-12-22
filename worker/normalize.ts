import type {
  CopadoAheadBehind,
  CopadoCustomFieldValue,
  CopadoRef,
  CopadoTestResult,
  CopadoWorkItem,
  CopadoWorkStatus,
  CopadoWorkSummary
} from '../src/protocol.ts'
import { htmlToMarkdown } from './html-to-markdown.ts'

const MAX_RAW_PREVIEW_BYTES = 40 * 1024

const REDACTED_KEY_PATTERN = /(oauthsignature|accesstoken|refreshtoken|clientsecret|apikey|password|token\d*|secret)/i

const HIGHLIGHT_FIELD_KEYS = [
  'Status_Stage__c',
  'Sprint_Name__c',
  'JIRA_Key__c',
  'Copado_Work_Item_Priority__c',
  'Business_Priority__c',
  'User_Story_Type__c',
  'Size__c',
  'Technical_Complexity__c',
  'Documentation_Completed__c',
  'Due_Date__c',
  'Date_Released__c',
  'Planned_Release__c',
  'Lead_Time__c',
  'Blocked_by__c',
  'Compliance_Approval_Status__c',
  'Type_of_resolution__c'
] as const

type JsonRecord = Record<string, unknown>

function isRecord(value: unknown): value is JsonRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function asString(value: unknown): string | null {
  if (typeof value === 'string') {
    const trimmed = value.trim()
    return trimmed ? trimmed : null
  }
  return null
}

function asNumber(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value
  }
  return null
}

function asBoolean(value: unknown): boolean | null {
  if (typeof value === 'boolean') {
    return value
  }
  return null
}

function parseRef(value: unknown): CopadoRef | null {
  if (!isRecord(value)) {
    return null
  }
  const ref: CopadoRef = {}
  const id = asString(value.id)
  const name = asString(value.name)
  const title = asString(value.title)
  if (id) ref.id = id
  if (name) ref.name = name
  if (title) ref.title = title
  return Object.keys(ref).length > 0 ? ref : null
}

function formatCustomFieldValue(raw: unknown): string | null {
  if (raw === null || raw === undefined) {
    return null
  }
  if (typeof raw === 'string') {
    const trimmed = raw.trim()
    return trimmed ? trimmed : null
  }
  if (typeof raw === 'number') {
    return Number.isFinite(raw) ? String(raw) : null
  }
  if (typeof raw === 'boolean') {
    return raw ? 'Yes' : 'No'
  }
  try {
    const serialized = JSON.stringify(raw)
    return serialized && serialized !== '""' ? serialized : null
  } catch {
    return String(raw)
  }
}

function parseCustomFields(raw: unknown): {
  customFields: CopadoCustomFieldValue[]
  highlights: Record<string, string>
} {
  if (!Array.isArray(raw)) {
    return { customFields: [], highlights: {} }
  }
  const customFields: CopadoCustomFieldValue[] = []
  const byApiName = new Map<string, string>()

  for (const entry of raw) {
    if (!isRecord(entry)) {
      continue
    }
    const apiName = asString(entry.apiName)
    if (!apiName) {
      continue
    }
    const candidate = entry.displayValue !== undefined && entry.displayValue !== null ? entry.displayValue : entry.value
    const formatted = formatCustomFieldValue(candidate)
    if (formatted === null) {
      continue
    }
    const label = asString(entry.label) ?? apiName
    const type = asString(entry.type) ?? 'string'
    customFields.push({ apiName, label, type, value: formatted })
    byApiName.set(apiName, formatted)
  }

  const highlights: Record<string, string> = {}
  for (const apiName of HIGHLIGHT_FIELD_KEYS) {
    const val = byApiName.get(apiName)
    if (val !== undefined) {
      highlights[apiName] = val
    }
  }
  return { customFields, highlights }
}

function parseAheadBehind(record: JsonRecord): CopadoAheadBehind | null {
  const nested = record.userStoriesAheadBehind ?? record.aheadBehind
  if (isRecord(nested)) {
    const ahead = asNumber(nested.ahead ?? nested.userStoriesAhead ?? nested.aheadCount)
    const behind = asNumber(nested.behind ?? nested.userStoriesBehind ?? nested.behindCount)
    const summary =
      ahead !== null || behind !== null
        ? `${ahead ?? '?'} ahead / ${behind ?? '?'} behind`
        : asString(nested.summary) ?? asString(nested.message) ?? 'Available'
    return { ahead, behind, summary }
  }
  const ahead = asNumber(record.userStoriesAhead ?? record.aheadCount)
  const behind = asNumber(record.userStoriesBehind ?? record.behindCount)
  if (ahead !== null || behind !== null) {
    return {
      ahead,
      behind,
      summary: `${ahead ?? '?'} ahead / ${behind ?? '?'} behind`
    }
  }
  return null
}

function parseTestResult(record: JsonRecord): CopadoTestResult | null {
  const raw = record.testResult ?? record.testResults
  if (!raw) {
    return null
  }
  if (Array.isArray(raw)) {
    if (raw.length === 0) {
      return { status: null, passed: 0, failed: 0, total: 0, summary: 'No test results' }
    }
    let passed = 0
    let failed = 0
    for (const item of raw) {
      if (!isRecord(item)) continue
      const status = (asString(item.status) ?? asString(item.result) ?? '').toLowerCase()
      if (status.includes('pass') || status.includes('success')) passed += 1
      else if (status.includes('fail') || status.includes('error')) failed += 1
    }
    const status = failed > 0 ? 'Failed' : passed > 0 ? 'Passed' : null
    return {
      status,
      passed,
      failed,
      total: raw.length,
      summary: `${passed} passed, ${failed} failed (${raw.length} total)`
    }
  }
  if (isRecord(raw)) {
    const status = asString(raw.status) ?? asString(raw.result)
    const passed = asNumber(raw.passed ?? raw.passedCount)
    const failed = asNumber(raw.failed ?? raw.failedCount)
    const total = asNumber(raw.total ?? raw.totalCount)
    const parts: string[] = []
    if (status) parts.push(status)
    if (passed !== null || failed !== null) {
      parts.push(`${passed ?? 0} passed, ${failed ?? 0} failed`)
    } else if (total !== null) {
      parts.push(`${total} tests`)
    }
    return {
      status,
      passed,
      failed,
      total,
      summary: parts.length > 0 ? parts.join(' · ') : 'Test results loaded'
    }
  }
  return null
}

function sanitizeForPreview(value: unknown, depth = 0): unknown {
  if (depth > 8) {
    return '[max-depth]'
  }
  if (value === null || typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
    return value
  }
  if (Array.isArray(value)) {
    return value.map((item) => sanitizeForPreview(item, depth + 1))
  }
  if (isRecord(value)) {
    const out: JsonRecord = {}
    for (const [key, val] of Object.entries(value)) {
      if (REDACTED_KEY_PATTERN.test(key)) {
        out[key] = '[REDACTED]'
        continue
      }
      if (key === 'customFields' && Array.isArray(val)) {
        // Strip null custom fields and picklist `options` arrays so preview stays compact.
        out[key] = val
          .filter((entry) => {
            if (!isRecord(entry)) return false
            const candidate =
              entry.displayValue !== undefined && entry.displayValue !== null
                ? entry.displayValue
                : entry.value
            return formatCustomFieldValue(candidate) !== null
          })
          .map((entry) => {
            if (!isRecord(entry)) return entry
            const copy: JsonRecord = {}
            for (const [ck, cv] of Object.entries(entry)) {
              if (ck === 'options') continue
              copy[ck] = sanitizeForPreview(cv, depth + 2)
            }
            return copy
          })
        continue
      }
      out[key] = sanitizeForPreview(val, depth + 1)
    }
    return out
  }
  return String(value)
}

export function buildRawPreview(raw: unknown, maxBytes = MAX_RAW_PREVIEW_BYTES): string {
  const sanitized = sanitizeForPreview(raw)
  let json = ''
  try {
    json = JSON.stringify(sanitized, null, 2)
  } catch {
    json = String(sanitized)
  }
  if (Buffer.byteLength(json, 'utf8') <= maxBytes) {
    return json
  }
  const suffix = '\n…(truncated)'
  const budget = Math.max(0, maxBytes - Buffer.byteLength(suffix, 'utf8'))
  let end = Math.min(json.length, budget)
  while (end > 0 && Buffer.byteLength(json.slice(0, end), 'utf8') > budget) {
    end -= Math.max(1, Math.floor((Buffer.byteLength(json.slice(0, end), 'utf8') - budget) / 2))
  }
  return `${json.slice(0, end)}${suffix}`
}

function unwrapResultRecord(rawEnvelope: unknown): JsonRecord {
  if (!isRecord(rawEnvelope)) {
    throw new Error('Expected a JSON object from agentia cicd work get')
  }
  if (isRecord(rawEnvelope.result)) {
    return rawEnvelope.result
  }
  return rawEnvelope
}

export function normalizeWorkItem(rawEnvelope: unknown, fetchedAt = Date.now()): CopadoWorkItem {
  const record = unwrapResultRecord(rawEnvelope)
  const id = asString(record.id) ?? asString(record.name) ?? ''
  const name = asString(record.name) ?? id
  if (!name) {
    throw new Error('Copado work item payload is missing both name and id')
  }

  const { customFields, highlights } = parseCustomFields(record.customFields)

  return {
    id: id || name,
    name,
    title: asString(record.title) ?? name,
    status: asString(record.status) ?? 'Unknown',
    recordType: asString(record.recordType),
    externalId: asString(record.externalId),
    project: asString(record.project),
    projectName: asString(record.projectName),
    team: asString(record.team),
    teamName: asString(record.teamName),
    theme: asString(record.theme),
    themeName: asString(record.themeName),
    releaseId: asString(record.releaseId),
    releaseName: asString(record.releaseName),
    releaseBaseBranch: asString(record.releaseBaseBranch),
    releaseProject: asString(record.releaseProject),
    baseBranch: asString(record.baseBranch),
    sourceEnvironment: asString(record.sourceEnvironment),
    pipelineId: asString(record.pipelineId),
    epic: parseRef(record.epic),
    feature: parseRef(record.feature),
    assignee: asString(record.assignee),
    assigneeName: asString(record.assigneeName),
    owner: asString(record.owner),
    ownerId: asString(record.ownerId),
    createdBy: asString(record.createdBy),
    createdDate: asString(record.createdDate),
    lastModifiedBy: asString(record.lastModifiedBy),
    lastModifiedDate: asString(record.lastModifiedDate),
    latestCommitDate: asString(record.latestCommitDate),
    points: asNumber(record.points),
    promotionTestLevel: asString(record.promotionTestLevel),
    promoteChange: asBoolean(record.promoteChange),
    promoteAndDeploy: asBoolean(record.promoteAndDeploy),
    hasApexCode: asBoolean(record.hasApexCode),
    minimumApexCodeCoverage: asNumber(record.minimumApexCodeCoverage),
    pipelineActive: asBoolean(record.pipelineActive),
    pipelineBlockCommits: asBoolean(record.pipelineBlockCommits),
    excludedFromCbm: asBoolean(record.excludedFromCbm),
    acceptanceCriteria: asString(record.acceptanceCriteria),
    functionalRequirementsMarkdown: htmlToMarkdown(asString(record.functionalRequirements)),
    technicalSpecificationsMarkdown: htmlToMarkdown(asString(record.technicalSpecifications)),
    customFields,
    highlights,
    aheadBehind: parseAheadBehind(record),
    testResult: parseTestResult(record),
    rawPreview: buildRawPreview(record),
    fetchedAt
  }
}

export function normalizeWorkList(rawEnvelope: unknown): CopadoWorkSummary[] {
  let rows: unknown[] = []
  if (Array.isArray(rawEnvelope)) {
    rows = rawEnvelope
  } else if (isRecord(rawEnvelope)) {
    const result = rawEnvelope.result
    if (Array.isArray(result)) {
      rows = result
    } else if (isRecord(result)) {
      if (Array.isArray(result.records)) rows = result.records
      else if (Array.isArray(result.items)) rows = result.items
      else if (Array.isArray(result.userStories)) rows = result.userStories
      else if (Array.isArray(result.workItems)) rows = result.workItems
    } else if (Array.isArray(rawEnvelope.records)) {
      rows = rawEnvelope.records
    } else if (Array.isArray(rawEnvelope.items)) {
      rows = rawEnvelope.items
    }
  }

  const summaries: CopadoWorkSummary[] = []
  for (const row of rows) {
    if (!isRecord(row)) continue
    const name = asString(row.name) ?? asString(row.id)
    if (!name) continue
    summaries.push({
      id: asString(row.id) ?? name,
      name,
      title: asString(row.title) ?? name,
      status: asString(row.status) ?? 'Unknown',
      projectName: asString(row.projectName),
      releaseName: asString(row.releaseName),
      assigneeName: asString(row.assigneeName),
      teamName: asString(row.teamName),
      baseBranch: asString(row.baseBranch),
      recordType: asString(row.recordType)
    })
  }
  return summaries
}

export function normalizeWorkStatus(rawEnvelope: unknown, fetchedAt = Date.now()): CopadoWorkStatus {
  const root = isRecord(rawEnvelope) && isRecord(rawEnvelope.result) ? rawEnvelope.result : rawEnvelope
  const record = isRecord(root) ? root : {}
  const state = asString(record.status) ?? asString(record.state)
  const executionId =
    asString(record.executionId) ?? asString(record.jobExecutionId) ?? asString(record.id)
  const summaryParts: string[] = []
  if (state) summaryParts.push(state)
  const msg = asString(record.message) ?? asString(record.summary) ?? asString(record.errorMessage)
  if (msg) summaryParts.push(msg)
  else if (executionId) summaryParts.push(`Execution ${executionId}`)

  return {
    summary: summaryParts.length > 0 ? summaryParts.join(' · ') : 'Status retrieved',
    state,
    executionId,
    rawPreview: buildRawPreview(root, 16 * 1024),
    fetchedAt
  }
}
