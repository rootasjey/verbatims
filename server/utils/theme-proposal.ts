import { z } from 'zod'
import { sha256 } from '@noble/hashes/sha2.js'
import { eq, sql, type SQL } from 'drizzle-orm'
import { db, schema } from 'hub:db'

export const themeLanguages = ['en', 'fr', 'es', 'de', 'it', 'pt', 'ru', 'ja', 'zh', 'la'] as const
export const homeCopyKeys = [
  'editorialLabel', 'editorialTitle', 'editorialDescription', 'richQuotesTitle',
  'richQuotesDescription', 'authorsDescription', 'referencesDescription',
] as const

const languageSchema = z.enum(themeLanguages).nullable()
const homeCopySchema = z.object({
  editorialLabel: z.string().max(500).optional(),
  editorialTitle: z.string().max(500).optional(),
  editorialDescription: z.string().max(2000).optional(),
  richQuotesTitle: z.string().max(500).optional(),
  richQuotesDescription: z.string().max(2000).optional(),
  authorsDescription: z.string().max(2000).optional(),
  referencesDescription: z.string().max(2000).optional(),
}).strict().nullable()

const translationSchema = z.object({
  language: z.enum(themeLanguages),
  name: z.string().trim().min(1).max(120),
  description: z.string().trim().max(1000).nullable(),
  home_copy: homeCopySchema,
}).strict()

const filterSchema = z.object({
  type: z.enum(['keyword', 'tag_name', 'author_name', 'reference_name', 'author_id', 'reference_id', 'language']),
  value: z.string().trim().min(1).max(200),
  match_mode: z.enum(['any', 'all']),
}).strict().superRefine((filter, context) => {
  if ((filter.type === 'author_id' || filter.type === 'reference_id')
    && (!/^[1-9]\d*$/.test(filter.value) || !Number.isSafeInteger(Number(filter.value)))) {
    context.addIssue({ code: 'custom', path: ['value'], message: 'Filter IDs must be positive safe integers' })
  }
  if (filter.type === 'language' && !themeLanguages.includes(filter.value as typeof themeLanguages[number])) {
    context.addIssue({ code: 'custom', path: ['value'], message: 'Language filters must use a supported theme language' })
  }
})

const contentSchema = z.object({
  name: z.string().trim().min(1).max(120),
  description: z.string().trim().max(1000).nullable(),
  language: languageSchema,
  translations: z.array(translationSchema).max(20),
  filters: z.array(filterSchema).max(80),
}).strict().superRefine((content, context) => {
  const languages = new Set<string>()
  for (const [index, translation] of content.translations.entries()) {
    if (languages.has(translation.language)) {
      context.addIssue({ code: 'custom', path: ['translations', index, 'language'], message: 'Duplicate translation language' })
    }
    languages.add(translation.language)
  }

  const filters = new Set<string>()
  for (const [index, filter] of content.filters.entries()) {
    const key = `${filter.type}:${filter.value.toLowerCase()}`
    if (filters.has(key)) {
      context.addIssue({ code: 'custom', path: ['filters', index], message: 'Duplicate filter' })
    }
    filters.add(key)
  }

  if (content.filters.length + content.translations.length > 94) {
    context.addIssue({ code: 'custom', path: ['filters'], message: 'A proposal may contain at most 94 filters and translations combined' })
  }
})

const referenceSchema = z.object({
  title: z.string().trim().min(1).max(200),
  url: z.url().max(2048).refine(isHttpUrl, 'URL must use HTTP or HTTPS'),
  locator: z.string().trim().min(1).max(500),
}).strict()

const evidenceSchema = z.object({
  claim: z.string().trim().min(1).max(500),
  url: z.url().max(2048).refine(isHttpUrl, 'URL must use HTTP or HTTPS'),
  locator: z.string().trim().min(1).max(500),
  excerpt: z.string().trim().min(1).max(2000),
}).strict()

const sharedProposalSchema = z.object({
  content: contentSchema,
  rationale: z.string().trim().min(10).max(2000),
  references: z.array(referenceSchema).min(1).max(20),
  evidence: z.array(evidenceSchema).min(1).max(20),
  supersedes_id: z.number().int().positive().nullable().optional(),
}).strict()

export const createThemeProposalSchema = sharedProposalSchema.extend({
  operation: z.literal('create'),
  target: z.object({ slug: z.string().trim().min(2).max(80).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/) }).strict(),
}).strict()

export const updateThemeProposalSchema = sharedProposalSchema.extend({
  operation: z.literal('update'),
  target: z.object({
    theme_id: z.number().int().positive().optional(),
    slug: z.string().trim().min(2).max(80).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).optional(),
    base_digest: z.string().regex(/^[0-9a-f]{64}$/),
  }).strict().superRefine((target, context) => {
    if ((target.theme_id == null) === (target.slug == null)) {
      context.addIssue({ code: 'custom', message: 'Provide exactly one of theme_id or slug' })
    }
  }),
}).strict()

export const themeProposalSchema = z.discriminatedUnion('operation', [createThemeProposalSchema, updateThemeProposalSchema])
export type ThemeProposalInput = z.output<typeof themeProposalSchema>
export type ThemeProposalContent = z.output<typeof contentSchema>

export type ThemeProposalSnapshot = {
  theme: {
    id: number
    slug: string
    name: string
    description: string | null
    language: typeof themeLanguages[number] | null
    publicationStatus: 'draft' | 'published'
    homeIsActive: boolean
    socialIsActive: boolean
    isDefault: boolean | null
    scheduledStart: string | null
    scheduledStartRaw: number | string | null
    scheduledEnd: string | null
    scheduledEndRaw: number | string | null
    priority: number | null
    updatedAt: string | null
    updatedAtRaw: number | string | null
  }
  translations: Array<{ language: string; name: string; description: string | null; homeCopyRaw: string | null }>
  filters: Array<{ type: string; value: string; matchMode: string | null }>
}

export function canonicalJson(value: unknown): string {
  return JSON.stringify(sortCanonical(value))
}

function sortCanonical(value: unknown): unknown {
  if (value instanceof Date) return value.toISOString()
  if (Array.isArray(value)) return value.map(sortCanonical)
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value)
      .filter(([, item]) => item !== undefined)
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([key, item]) => [key, sortCanonical(item)]))
  }
  return value
}

export function digestCanonical(value: unknown): string {
  const bytes = sha256(new TextEncoder().encode(canonicalJson(value)))
  return Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('')
}

export function safeDateIso(value: Date | number | string | null | undefined): string | null {
  if (value == null) return null
  if (value instanceof Date && !Number.isFinite(value.getTime())) return null
  const timestamp = typeof value === 'number'
    ? (value < 100_000_000_000 ? value * 1000 : value)
    : value instanceof Date ? value.getTime() : Date.parse(value)
  return Number.isFinite(timestamp) ? new Date(timestamp).toISOString() : String(value)
}

export function normalizeContent(content: ThemeProposalContent): ThemeProposalContent {
  return {
    ...content,
    translations: [...content.translations].sort((a, b) => a.language.localeCompare(b.language)),
    filters: [...content.filters].sort((a, b) => `${a.type}:${a.value.toLowerCase()}`.localeCompare(`${b.type}:${b.value.toLowerCase()}`)),
  }
}

export function buildThemeProposalDiff(snapshot: ThemeProposalSnapshot | null, content: ThemeProposalContent) {
  const before = snapshot ? toPublicThemeSnapshot(snapshot) : null
  return {
    theme: {
      before: before ? { name: before.name, description: before.description, language: before.language } : null,
      after: { name: content.name, description: content.description, language: content.language },
    },
    translations: { before: before?.translations ?? [], after: content.translations },
    filters: { before: before?.filters ?? [], after: content.filters },
  }
}

export function readPublicHomeCopy(raw: string | null): Record<string, string> | null {
  if (!raw) return null
  let value: unknown
  try { value = JSON.parse(raw) } catch { return null }
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const safe = Object.fromEntries(homeCopyKeys.flatMap((key) => {
    const entry = (value as Record<string, unknown>)[key]
    return typeof entry === 'string' ? [[key, entry]] : []
  }))
  return Object.keys(safe).length ? safe : null
}

export function toPublicThemeSnapshot(snapshot: ThemeProposalSnapshot) {
  return {
    id: snapshot.theme.id,
    slug: snapshot.theme.slug,
    name: snapshot.theme.name,
    description: snapshot.theme.description,
    language: snapshot.theme.language,
    publication_status: snapshot.theme.publicationStatus,
    home_is_active: snapshot.theme.homeIsActive,
    social_is_active: snapshot.theme.socialIsActive,
    is_default: snapshot.theme.isDefault,
    scheduled_start: snapshot.theme.scheduledStart,
    scheduled_end: snapshot.theme.scheduledEnd,
    priority: snapshot.theme.priority,
    updated_at: snapshot.theme.updatedAt,
    translations: [...snapshot.translations].sort((a, b) => a.language.localeCompare(b.language)).map(({ language, name, description, homeCopyRaw }) => ({
      language, name, description, home_copy: readPublicHomeCopy(homeCopyRaw),
    })),
    filters: [...snapshot.filters].sort((a, b) => `${a.type}:${a.value.toLowerCase()}`.localeCompare(`${b.type}:${b.value.toLowerCase()}`))
      .map(({ type, value, matchMode }) => ({ type, value, match_mode: matchMode })),
  }
}

export function themeSnapshotCasCondition(themeId: number, snapshot: SQL, requireDraft = false) {
  return sql`EXISTS (SELECT 1 FROM themes t WHERE t.id = ${themeId}
    AND t.slug IS json_extract(${snapshot}, '$.theme.slug')
    AND t.name IS json_extract(${snapshot}, '$.theme.name')
    AND t.description IS json_extract(${snapshot}, '$.theme.description')
    AND t.language IS json_extract(${snapshot}, '$.theme.language')
    AND ${requireDraft ? sql`t.publication_status IS 'draft'` : sql`t.publication_status IS json_extract(${snapshot}, '$.theme.publicationStatus')`}
    AND t.home_is_active IS json_extract(${snapshot}, '$.theme.homeIsActive')
    AND t.social_is_active IS json_extract(${snapshot}, '$.theme.socialIsActive')
    AND t.is_default IS json_extract(${snapshot}, '$.theme.isDefault')
    AND t.scheduled_start IS json_extract(${snapshot}, '$.theme.scheduledStartRaw')
    AND t.scheduled_end IS json_extract(${snapshot}, '$.theme.scheduledEndRaw')
    AND t.priority IS json_extract(${snapshot}, '$.theme.priority')
    AND t.updated_at IS json_extract(${snapshot}, '$.theme.updatedAtRaw')
    AND (SELECT count(*) FROM theme_content_filters WHERE theme_id = ${themeId})
      = json_array_length(json_extract(${snapshot}, '$.filters'))
    AND NOT EXISTS (
      SELECT 1 FROM (
        SELECT json_extract(expected.value, '$.type') AS type,
          json_extract(expected.value, '$.value') AS value,
          json_extract(expected.value, '$.matchMode') AS match_mode,
          count(*) AS expected_count
        FROM json_each(json_extract(${snapshot}, '$.filters')) expected
        GROUP BY type, value, match_mode
      ) expected_group
      WHERE expected_group.expected_count != (
        SELECT count(*) FROM theme_content_filters f WHERE f.theme_id = ${themeId}
          AND f.type IS expected_group.type AND f.value IS expected_group.value
          AND f.match_mode IS expected_group.match_mode)
    )
    AND (SELECT count(*) FROM theme_translations WHERE theme_id = ${themeId})
      = json_array_length(json_extract(${snapshot}, '$.translations'))
    AND NOT EXISTS (
      SELECT 1 FROM json_each(json_extract(${snapshot}, '$.translations')) expected
      WHERE NOT EXISTS (SELECT 1 FROM theme_translations tr WHERE tr.theme_id = ${themeId}
        AND tr.language IS json_extract(expected.value, '$.language')
        AND tr.name IS json_extract(expected.value, '$.name')
        AND tr.description IS json_extract(expected.value, '$.description')
        AND tr.home_copy IS json_extract(expected.value, '$.homeCopyRaw'))
    )
  )`
}

export async function readThemeProposalSnapshot(themeId: number): Promise<ThemeProposalSnapshot | null> {
  const theme = await db.select({
    id: schema.themes.id,
    slug: schema.themes.slug,
    name: schema.themes.name,
    description: schema.themes.description,
    language: schema.themes.language,
    publicationStatus: schema.themes.publicationStatus,
    homeIsActive: schema.themes.homeIsActive,
    socialIsActive: schema.themes.socialIsActive,
    isDefault: schema.themes.isDefault,
    scheduledStartRaw: sql<number | string | null>`${schema.themes.scheduledStart}`.as('scheduledStartRaw'),
    scheduledEndRaw: sql<number | string | null>`${schema.themes.scheduledEnd}`.as('scheduledEndRaw'),
    priority: schema.themes.priority,
    updatedAtRaw: sql<number | string | null>`${schema.themes.updatedAt}`.as('updatedAtRaw'),
  }).from(schema.themes).where(eq(schema.themes.id, themeId)).get()
  if (!theme) return null

  const [translations, filters] = await Promise.all([
    db.select({ language: schema.themeTranslations.language, name: schema.themeTranslations.name,
      description: schema.themeTranslations.description, homeCopyRaw: schema.themeTranslations.homeCopy })
      .from(schema.themeTranslations).where(eq(schema.themeTranslations.themeId, themeId)).all(),
    db.select({ type: schema.themeContentFilters.type, value: schema.themeContentFilters.value,
      matchMode: schema.themeContentFilters.matchMode })
      .from(schema.themeContentFilters).where(eq(schema.themeContentFilters.themeId, themeId)).all(),
  ])

  return {
    theme: {
      ...theme,
      scheduledStart: safeDateIso(theme.scheduledStartRaw),
      scheduledStartRaw: theme.scheduledStartRaw,
      scheduledEnd: safeDateIso(theme.scheduledEndRaw),
      scheduledEndRaw: theme.scheduledEndRaw,
      updatedAt: safeDateIso(theme.updatedAtRaw),
      updatedAtRaw: theme.updatedAtRaw,
    },
    translations: [...translations].sort((a, b) => a.language.localeCompare(b.language)),
    filters: [...filters].sort((a, b) => `${a.type}:${a.value.toLowerCase()}`.localeCompare(`${b.type}:${b.value.toLowerCase()}`)),
  }
}

export async function findThemeId(target: { theme_id?: number; slug?: string }): Promise<number | null> {
  const row = await db.select({ id: schema.themes.id }).from(schema.themes)
    .where(target.theme_id ? eq(schema.themes.id, target.theme_id) : eq(schema.themes.slug, target.slug!)).get()
  return row?.id ?? null
}

function isHttpUrl(value: string): boolean {
  try { return ['http:', 'https:'].includes(new URL(value).protocol) } catch { return false }
}
