import type { Tone } from 'orca'

export function statusTone(status: string | null | undefined): Tone {
  const s = (status ?? '').trim().toLowerCase()
  if (!s) return 'neutral'
  if (/(released|completed|complete|done|promoted|deployed|closed|merged|approved)/.test(s)) {
    return 'success'
  }
  if (/(blocked|failed|error|rejected|cancelled|canceled|abort)/.test(s)) {
    return 'danger'
  }
  if (/(testing|test|review|ready|uat|pending|validat|qa|staging)/.test(s)) {
    return 'warning'
  }
  if (/(progress|development|dev|active|working|open)/.test(s)) {
    return 'accent'
  }
  return 'neutral'
}

export function buildSalesforceStoryUrl(baseUrl: string, recordId: string): string | null {
  const trimmed = baseUrl.trim().replace(/\/+$/, '')
  if (!trimmed || !recordId.trim()) {
    return null
  }
  if (!/^https?:\/\//i.test(trimmed)) {
    return null
  }
  return `${trimmed}/${encodeURIComponent(recordId.trim())}`
}

export function formatIsoDate(iso: string | null | undefined): string | null {
  if (!iso) return null
  const ms = Date.parse(iso)
  if (!Number.isFinite(ms)) return iso
  return new Date(ms).toISOString().replace('T', ' ').slice(0, 16) + ' UTC'
}

export function formatHighlightLabel(apiName: string): string {
  const labels: Readonly<Record<string, string>> = {
    Status_Stage__c: 'Stage',
    Sprint_Name__c: 'Sprint',
    JIRA_Key__c: 'JIRA Key',
    Copado_Work_Item_Priority__c: 'Priority',
    Business_Priority__c: 'Business Priority',
    User_Story_Type__c: 'Story Type',
    Size__c: 'Size',
    Technical_Complexity__c: 'Complexity',
    Documentation_Completed__c: 'Docs Status',
    Due_Date__c: 'Due Date',
    Date_Released__c: 'Date Released',
    Planned_Release__c: 'Planned Release',
    Lead_Time__c: 'Lead Time (days)',
    Blocked_by__c: 'Blocked By',
    Compliance_Approval_Status__c: 'Compliance',
    Type_of_resolution__c: 'Resolution Type'
  }
  return labels[apiName] ?? apiName
}

export function sanitizeSlugPreview(slug: string): string {
  return slug
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48)
    .replace(/-+$/g, '')
}

export function previewBranchName(storyName: string, prefix: string, slug: string): string {
  const cleanPrefix = prefix.trim() ? `${prefix.trim().replace(/\s+/g, '-').replace(/\/+$/, '')}/` : ''
  const cleanSlug = sanitizeSlugPreview(slug)
  const base = `${cleanPrefix}${storyName.trim().toUpperCase()}`
  return cleanSlug ? `${base}-${cleanSlug}` : base
}
