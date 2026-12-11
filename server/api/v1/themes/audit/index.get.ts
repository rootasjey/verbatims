import { count, desc, eq, sql } from 'drizzle-orm'
import { db, schema } from 'hub:db'
import { requireApiPermission } from '~~/server/utils/api-key'
import { digestCanonical, readPublicHomeCopy, safeDateIso, toPublicThemeSnapshot, type ThemeProposalSnapshot } from '~~/server/utils/theme-proposal'
import { requestAuditId, writeThemeProposalAudit } from '~~/server/utils/theme-proposal-audit'

defineRouteMeta({ openAPI: { summary: 'List theme audit data', tags: ['Themes'], security: [{ apiKey: ['read:themes'] }] } })

export default defineEventHandler(async (event) => {
  const api = event.context.api
  requireApiPermission(api, 'read:themes')
  const query = getQuery(event)
  const page = Math.max(1, Number.parseInt(String(query.page ?? '1'), 10) || 1)
  const limit = Math.min(100, Math.max(1, Number.parseInt(String(query.limit ?? '50'), 10) || 50))

  const [themes, totals] = await Promise.all([
    db.select({
      id: schema.themes.id, slug: schema.themes.slug, name: schema.themes.name,
      description: schema.themes.description, language: schema.themes.language,
      publicationStatus: schema.themes.publicationStatus, homeIsActive: schema.themes.homeIsActive,
      socialIsActive: schema.themes.socialIsActive, isDefault: schema.themes.isDefault,
      scheduledStartRaw: sql<number | string | null>`${schema.themes.scheduledStart}`.as('scheduledStartRaw'),
      scheduledEndRaw: sql<number | string | null>`${schema.themes.scheduledEnd}`.as('scheduledEndRaw'),
      priority: schema.themes.priority, updatedAtRaw: sql<number | string | null>`${schema.themes.updatedAt}`.as('updatedAtRaw'),
    }).from(schema.themes).orderBy(desc(schema.themes.id)).limit(limit).offset((page - 1) * limit).all(),
    db.select({ total: count() }).from(schema.themes).get(),
  ])

  const data = await Promise.all(themes.map(async (theme) => {
    const [translations, filters] = await Promise.all([
      db.select({ language: schema.themeTranslations.language, name: schema.themeTranslations.name,
        description: schema.themeTranslations.description, homeCopy: schema.themeTranslations.homeCopy })
        .from(schema.themeTranslations).where(eq(schema.themeTranslations.themeId, theme.id)).all(),
      db.select({ type: schema.themeContentFilters.type, value: schema.themeContentFilters.value,
        matchMode: schema.themeContentFilters.matchMode })
        .from(schema.themeContentFilters).where(eq(schema.themeContentFilters.themeId, theme.id)).all(),
    ])
    const snapshot: ThemeProposalSnapshot = {
      theme: {
        id: theme.id, slug: theme.slug, name: theme.name, description: theme.description,
        language: theme.language, publicationStatus: theme.publicationStatus,
        homeIsActive: theme.homeIsActive, socialIsActive: theme.socialIsActive, isDefault: theme.isDefault,
        scheduledStart: safeDateIso(theme.scheduledStartRaw), scheduledStartRaw: theme.scheduledStartRaw,
        scheduledEnd: safeDateIso(theme.scheduledEndRaw), scheduledEndRaw: theme.scheduledEndRaw,
        priority: theme.priority, updatedAt: safeDateIso(theme.updatedAtRaw), updatedAtRaw: theme.updatedAtRaw,
      },
      translations: translations.map(({ homeCopy, ...translation }) => ({ ...translation, homeCopyRaw: homeCopy })),
      filters,
    }
    return {
      id: theme.id, slug: theme.slug, name: theme.name, description: theme.description,
      language: theme.language, publication_status: theme.publicationStatus,
      home_is_active: theme.homeIsActive, social_is_active: theme.socialIsActive,
      is_default: theme.isDefault, scheduled_start: safeDateIso(theme.scheduledStartRaw),
      scheduled_end: safeDateIso(theme.scheduledEndRaw), priority: theme.priority, updated_at: safeDateIso(theme.updatedAtRaw),
      translations: translations.map(({ homeCopy, ...translation }) => ({ ...translation, home_copy: readPublicHomeCopy(homeCopy) })),
      filters: filters.map(({ matchMode, ...filter }) => ({ ...filter, match_mode: matchMode })),
      base_digest: digestCanonical(toPublicThemeSnapshot(snapshot)),
    }
  }))

  await writeThemeProposalAudit({ action: 'read_themes', outcome: 'succeeded', actorUserId: api.userId,
    apiKeyId: api.id, requestId: requestAuditId(event) })

  const total = Number(totals?.total ?? 0)
  return { success: true, data, pagination: { page, limit, total, has_more: page * limit < total } }
})
