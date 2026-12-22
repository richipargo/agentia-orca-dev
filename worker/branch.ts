import type { BranchMatch } from '../src/protocol.ts'

export const DEFAULT_BRANCH_PATTERN = '(?:^|[/\\-_])(US-\\d+)(?:$|[/\\-_])'
export const DEFAULT_BRANCH_PREFIX = 'feature/'
export const STORY_ID_REGEX = /^[A-Z0-9][A-Z0-9_-]{1,63}$/

export type CompiledBranchPattern =
  | { ok: true; regex: RegExp; source: string }
  | { ok: false; error: string; source: string }

export function compileBranchPattern(pattern?: string): CompiledBranchPattern {
  const source = typeof pattern === 'string' && pattern.trim() ? pattern.trim() : DEFAULT_BRANCH_PATTERN
  try {
    return { ok: true, regex: new RegExp(source, 'i'), source }
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    return { ok: false, error: `Invalid branch pattern regex: ${message}`, source }
  }
}

export function normalizeStoryId(input: string | null | undefined): string | null {
  if (typeof input !== 'string') {
    return null
  }
  const normalized = input.trim().toUpperCase()
  if (!STORY_ID_REGEX.test(normalized)) {
    return null
  }
  return normalized
}

export function extractStoryIdFromBranch(
  branch: string | null | undefined,
  pattern?: string
): { storyId: string | null; regexError?: string } {
  if (typeof branch !== 'string' || !branch.trim()) {
    return { storyId: null }
  }
  const compiled = compileBranchPattern(pattern)
  if (!compiled.ok) {
    return { storyId: null, regexError: compiled.error }
  }
  const match = compiled.regex.exec(branch.trim())
  if (!match) {
    return { storyId: null }
  }
  const candidate = match[1] ?? match[0]
  return { storyId: normalizeStoryId(candidate) }
}

export function resolveStoryMatch(
  workspaceId: string | null | undefined,
  branch: string | null | undefined,
  overrides: Readonly<Record<string, string>>,
  pattern?: string
): BranchMatch {
  if (workspaceId && Object.prototype.hasOwnProperty.call(overrides, workspaceId)) {
    const overrideId = normalizeStoryId(overrides[workspaceId])
    if (overrideId) {
      return { storyId: overrideId, source: 'override' }
    }
  }
  const extracted = extractStoryIdFromBranch(branch, pattern)
  if (extracted.regexError) {
    return { storyId: null, source: 'none', regexError: extracted.regexError }
  }
  if (extracted.storyId) {
    return { storyId: extracted.storyId, source: 'branch' }
  }
  return { storyId: null, source: 'none' }
}

export function normalizeBranchPrefix(prefix?: string): string {
  const raw = typeof prefix === 'string' ? prefix.trim() : DEFAULT_BRANCH_PREFIX
  if (!raw) {
    return ''
  }
  const cleaned = raw.replace(/\s+/g, '-').replace(/\/+$/, '')
  return cleaned ? `${cleaned}/` : ''
}

export function sanitizeBranchSlug(slug?: string): string {
  if (typeof slug !== 'string') {
    return ''
  }
  return slug
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48)
    .replace(/-+$/g, '')
}

export function buildFeatureBranchName(
  storyName: string,
  prefix = DEFAULT_BRANCH_PREFIX,
  slug?: string
): string {
  const normalizedStory = normalizeStoryId(storyName)
  if (!normalizedStory) {
    throw new Error(`Invalid Copado story ID: ${storyName}`)
  }
  const normalizedPrefix = normalizeBranchPrefix(prefix)
  const sanitizedSlug = sanitizeBranchSlug(slug)
  const base = `${normalizedPrefix}${normalizedStory}`
  return sanitizedSlug ? `${base}-${sanitizedSlug}` : base
}

export function buildWorkspaceDisplayName(storyName: string, title?: string | null): string {
  const cleanTitle = typeof title === 'string' ? title.replace(/\s+/g, ' ').trim() : ''
  const combined = cleanTitle ? `${storyName}: ${cleanTitle}` : storyName
  if (combined.length <= 80) {
    return combined
  }
  return `${combined.slice(0, 77).trimEnd()}...`
}
