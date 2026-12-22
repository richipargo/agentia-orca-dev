import type { BranchMatch, CopadoError, CopadoWorkItem } from '../src/protocol.ts'

export type StatusBarTone = 'neutral' | 'accent' | 'success' | 'warning' | 'danger'

export type StatusBarPayload = {
  id: 'active-work-item'
  text?: string
  icon?: 'branch' | 'check' | 'warning' | 'error' | 'cloud'
  tone?: StatusBarTone
  tooltip?: string
  visible?: boolean
}

const MAX_TEXT_LENGTH = 64
const MAX_TOOLTIP_LENGTH = 256

function truncate(text: string, maxLength: number): string {
  const clean = text.replace(/\s+/g, ' ').trim()
  if (clean.length <= maxLength) {
    return clean
  }
  return `${clean.slice(0, Math.max(0, maxLength - 1)).trimEnd()}…`
}

export function statusToTone(status: string | null | undefined): StatusBarTone {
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

export function formatStatusBarUpdate(
  story: CopadoWorkItem | null,
  match: BranchMatch,
  error: CopadoError | null
): StatusBarPayload {
  if (!match.storyId) {
    return {
      id: 'active-work-item',
      visible: false
    }
  }

  if (story) {
    const tone = statusToTone(story.status)
    const icon = tone === 'success' ? 'check' : tone === 'danger' ? 'error' : 'branch'
    const text = truncate(`${story.name} · ${story.status}`, MAX_TEXT_LENGTH)
    const tooltipLines = [story.title]
    const metaParts: string[] = []
    if (story.projectName) metaParts.push(story.projectName)
    if (story.releaseName) metaParts.push(story.releaseName)
    if (story.aheadBehind?.summary) metaParts.push(story.aheadBehind.summary)
    if (metaParts.length > 0) tooltipLines.push(metaParts.join(' · '))
    return {
      id: 'active-work-item',
      text,
      icon,
      tone,
      tooltip: truncate(tooltipLines.join('\n'), MAX_TOOLTIP_LENGTH),
      visible: true
    }
  }

  if (error) {
    const label =
      error.code === 'AUTH_REQUIRED'
        ? 'Auth needed'
        : error.code === 'CLI_NOT_FOUND'
          ? 'CLI missing'
          : error.code === 'STORY_NOT_FOUND'
            ? 'Not found'
            : 'Error'
    return {
      id: 'active-work-item',
      text: truncate(`${match.storyId} · ${label}`, MAX_TEXT_LENGTH),
      icon: 'warning',
      tone: 'warning',
      tooltip: truncate(error.message, MAX_TOOLTIP_LENGTH),
      visible: true
    }
  }

  return {
    id: 'active-work-item',
    text: truncate(match.storyId, MAX_TEXT_LENGTH),
    icon: 'branch',
    tone: 'neutral',
    tooltip: truncate(`Copado User Story ${match.storyId}`, MAX_TOOLTIP_LENGTH),
    visible: true
  }
}
