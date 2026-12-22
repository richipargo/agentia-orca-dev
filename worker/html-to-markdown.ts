const MAX_MARKDOWN_BYTES = 32 * 1024

const NAMED_ENTITIES: Readonly<Record<string, string>> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  rarr: '→',
  larr: '←',
  mdash: '—',
  ndash: '–',
  hellip: '…',
  copy: '©',
  reg: '®'
}

export function decodeHtmlEntities(input: string): string {
  return input.replace(/&(#x[0-9a-fA-F]+|#[0-9]+|[a-zA-Z]+);/g, (full, entity: string) => {
    if (entity.startsWith('#x') || entity.startsWith('#X')) {
      const code = Number.parseInt(entity.slice(2), 16)
      return Number.isFinite(code) ? String.fromCodePoint(code) : full
    }
    if (entity.startsWith('#')) {
      const code = Number.parseInt(entity.slice(1), 10)
      return Number.isFinite(code) ? String.fromCodePoint(code) : full
    }
    return NAMED_ENTITIES[entity.toLowerCase()] ?? full
  })
}

function sanitizeLinkHref(rawHref: string): string | null {
  const href = decodeHtmlEntities(rawHref).trim()
  if (/^(https?:\/\/|mailto:)/i.test(href)) {
    return href
  }
  return null
}

function truncateUtf8(text: string, maxBytes: number): string {
  if (Buffer.byteLength(text, 'utf8') <= maxBytes) {
    return text
  }
  const suffix = '\n\n…(truncated)'
  const budget = Math.max(0, maxBytes - Buffer.byteLength(suffix, 'utf8'))
  let end = Math.min(text.length, budget)
  while (end > 0 && Buffer.byteLength(text.slice(0, end), 'utf8') > budget) {
    end -= Math.max(1, Math.floor((Buffer.byteLength(text.slice(0, end), 'utf8') - budget) / 2))
  }
  return `${text.slice(0, end).trimEnd()}${suffix}`
}

function convertLists(html: string): string {
  // Process lists from innermost outward so nested <ul>/<ol> indent properly.
  let out = html
  const listPattern = /<(ul|ol)\b[^>]*>((?:(?!<(?:ul|ol)\b)[\s\S])*?)<\/\1>/gi
  let depthGuard = 0
  while (listPattern.test(out) && depthGuard < 12) {
    depthGuard += 1
    out = out.replace(listPattern, (_full, tag: string, inner: string) => {
      const ordered = tag.toLowerCase() === 'ol'
      let index = 0
      const converted = inner.replace(
        /<li\b[^>]*>([\s\S]*?)<\/li>/gi,
        (_liFull: string, liBody: string) => {
          index += 1
          const marker = ordered ? `${index}. ` : '- '
          const lines = liBody
            .replace(/^\s+|\s+$/g, '')
            .split('\n')
            .map((line, i) => (i === 0 ? line : line.trim() ? `  ${line}` : ''))
          return `\n${marker}${lines.join('\n')}`
        }
      )
      return `\n${converted}\n\n`
    })
  }
  return out
}

export function htmlToMarkdown(raw: string | null | undefined): string | null {
  if (typeof raw !== 'string') {
    return null
  }
  const trimmed = raw.trim()
  if (!trimmed) {
    return null
  }

  const codeBlocks: string[] = []
  const inlineCodes: string[] = []

  const stashCodeBlock = (codeHtml: string): string => {
    const cleaned = decodeHtmlEntities(codeHtml.replace(/<[^>]+>/g, ''))
      .replace(/\r\n/g, '\n')
      .replace(/^\n+|\n+$/g, '')
    const token = `\u0000CODEBLOCK_${codeBlocks.length}\u0000`
    codeBlocks.push(`\n\n\`\`\`\n${cleaned}\n\`\`\`\n\n`)
    return token
  }

  const stashInlineCode = (codeHtml: string): string => {
    const cleaned = decodeHtmlEntities(codeHtml.replace(/<[^>]+>/g, ''))
      .replace(/\s+/g, ' ')
      .trim()
    const token = `\u0000INLINECODE_${inlineCodes.length}\u0000`
    const fence = cleaned.includes('`') ? '``' : '`'
    inlineCodes.push(`${fence}${cleaned}${fence}`)
    return token
  }

  let text = trimmed
    .replace(/\r\n/g, '\n')
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, '')
    .replace(/<!--[\s\S]*?-->/g, '')

  // Extract <pre><code>...</code></pre> and <pre>...</pre> before inline tags.
  text = text.replace(/<pre\b[^>]*>\s*<code\b[^>]*>([\s\S]*?)<\/code>\s*<\/pre>/gi, (_m, body: string) =>
    stashCodeBlock(body)
  )
  text = text.replace(/<pre\b[^>]*>([\s\S]*?)<\/pre>/gi, (_m, body: string) => stashCodeBlock(body))

  // Extract inline <code>...</code> so inner chars aren't mangled.
  text = text.replace(/<code\b[^>]*>([\s\S]*?)<\/code>/gi, (_m, body: string) => stashInlineCode(body))

  // Links (only safe schemes become Markdown links).
  text = text.replace(
    /<a\b[^>]*\bhref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))[^>]*>([\s\S]*?)<\/a>/gi,
    (_m, dq: string | undefined, sq: string | undefined, uq: string | undefined, label: string) => {
      const href = sanitizeLinkHref(dq ?? sq ?? uq ?? '')
      const cleanLabel = label.replace(/<[^>]+>/g, '').trim()
      if (!href) {
        return cleanLabel
      }
      return `[${cleanLabel || href}](${href})`
    }
  )

  // Headings h1-h6.
  text = text.replace(/<h([1-6])\b[^>]*>([\s\S]*?)<\/h\1>/gi, (_m, level: string, inner: string) => {
    const hashes = '#'.repeat(Math.min(6, Math.max(1, Number.parseInt(level, 10))))
    const content = inner.replace(/<[^>]+>/g, '').trim()
    return `\n\n${hashes} ${content}\n\n`
  })

  // Inline formatting.
  text = text
    .replace(/<(strong|b)\b[^>]*>([\s\S]*?)<\/\1>/gi, '**$2**')
    .replace(/<(em|i)\b[^>]*>([\s\S]*?)<\/\1>/gi, '*$2*')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<hr\s*\/?>/gi, '\n\n---\n\n')
    .replace(/<blockquote\b[^>]*>([\s\S]*?)<\/blockquote>/gi, (_m, inner: string) => {
      const lines = inner
        .replace(/<\/?p\b[^>]*>/gi, '\n')
        .replace(/<[^>]+>/g, '')
        .trim()
        .split('\n')
        .map((line) => `> ${line.trim()}`)
      return `\n\n${lines.join('\n')}\n\n`
    })

  // Lists.
  text = convertLists(text)

  // Block separators.
  text = text
    .replace(/<\/(p|div|section|article|tr)>/gi, '\n\n')
    .replace(/<(p|div|section|article|tr)\b[^>]*>/gi, '')
    .replace(/<\/(td|th)>/gi, ' | ')
    .replace(/<[^>]+>/g, '')

  // Decode entities outside stashed code blocks (code blocks already decoded).
  text = decodeHtmlEntities(text)

  // Restore inline code and fenced code blocks.
  text = text.replace(/\u0000INLINECODE_(\d+)\u0000/g, (_m, idx: string) => inlineCodes[Number(idx)] ?? '')
  text = text.replace(/\u0000CODEBLOCK_(\d+)\u0000/g, (_m, idx: string) => codeBlocks[Number(idx)] ?? '')

  // Clean up whitespace while keeping Markdown line breaks intact.
  const lines = text
    .split('\n')
    .map((line) => line.replace(/[ \t]+$/g, ''))
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()

  if (!lines) {
    return null
  }
  return truncateUtf8(lines, MAX_MARKDOWN_BYTES)
}
