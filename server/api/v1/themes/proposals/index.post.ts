import { and, desc, eq, inArray, sql } from 'drizzle-orm'
import { db, schema } from 'hub:db'
import { requireApiPermission } from '~~/server/utils/api-key'
import { buildThemeProposalDiff, digestCanonical, normalizeContent, readThemeProposalSnapshot, themeProposalSchema, toPublicThemeSnapshot } from '~~/server/utils/theme-proposal'
import { requestAuditId } from '~~/server/utils/theme-proposal-audit'

defineRouteMeta({ openAPI: { summary: 'Create immutable theme proposal', tags: ['Themes'], security: [{ apiKey: ['propose:theme-proposals'] }] } })

export default defineEventHandler(async (event) => {
  const api = event.context.api
  requireApiPermission(api, 'propose:theme-proposals')
  const input = await readValidatedBody(event, themeProposalSchema.parse)
  const content = normalizeContent(input.content)
  let themeId: number | null = null
  let slug: string
  let baseSnapshot: Awaited<ReturnType<typeof readThemeProposalSnapshot>> = null

  if (input.operation === 'create') {
    slug = input.target.slug
    const existing = await db.select({ id: schema.themes.id }).from(schema.themes).where(eq(schema.themes.slug, slug)).get()
    if (existing) throwServer(409, 'Theme slug already exists')
  } else {
    themeId = input.target.theme_id
      ? input.target.theme_id
      : (await db.select({ id: schema.themes.id }).from(schema.themes).where(eq(schema.themes.slug, input.target.slug!)).get())?.id ?? null
    if (!themeId) throwServer(404, 'Theme not found')
    baseSnapshot = await readThemeProposalSnapshot(themeId)
    if (!baseSnapshot) throwServer(404, 'Theme not found')
    slug = baseSnapshot.theme.slug
    if (digestCanonical(toPublicThemeSnapshot(baseSnapshot)) !== input.target.base_digest) {
      throwServer(409, 'Theme changed since the audit snapshot was read')
    }
  }

  const targetCondition = themeId == null
    ? eq(schema.themeProposals.slug, slug)
    : eq(schema.themeProposals.themeId, themeId)
  const latest = await db.select({ id: schema.themeProposals.id }).from(schema.themeProposals)
    .where(and(eq(schema.themeProposals.operation, input.operation), targetCondition))
    .orderBy(desc(schema.themeProposals.id)).get()
  const supersedesId = input.supersedes_id ?? null
  if (latest && latest.id !== supersedesId) throwServer(409, 'A new proposal must supersede the latest proposal for this target')
  if (!latest && supersedesId !== null) throwServer(400, 'supersedes_id does not belong to an existing proposal for this target')
  if (supersedesId !== null) {
    const previous = await db.select({ id: schema.themeProposals.id, operation: schema.themeProposals.operation,
      themeId: schema.themeProposals.themeId, slug: schema.themeProposals.slug })
      .from(schema.themeProposals).where(eq(schema.themeProposals.id, supersedesId)).get()
    if (!previous || previous.operation !== input.operation || previous.themeId !== themeId || previous.slug !== slug) {
      throwServer(400, 'supersedes_id must identify the previous proposal for this target')
    }
  }

  const createdAt = new Date()
  const expiresAt = new Date(createdAt.getTime() + 7 * 24 * 60 * 60 * 1000)
  const payload = {
    schema_version: 1 as const,
    operation: input.operation,
    target: input.operation === 'create' ? { slug } : { theme_id: themeId, slug },
    base_snapshot: baseSnapshot,
    content,
    diff: buildThemeProposalDiff(baseSnapshot, content),
    rationale: input.rationale,
    references: input.references,
    evidence: input.evidence,
    supersedes_id: supersedesId,
    expires_at: expiresAt.toISOString(),
  }
  const digest = digestCanonical(payload)
  const requestId = requestAuditId(event)

  const statements: [any, ...any[]] = [
    db.insert(schema.themeProposals).values({
      operation: input.operation, themeId, slug, supersedesId, baseSnapshot: baseSnapshot ? JSON.stringify(baseSnapshot) : null,
      payload: JSON.stringify(payload), digest, proposedBy: api.userId, apiKeyId: api.id,
      status: 'pending', createdAt, expiresAt,
    }).returning({ id: schema.themeProposals.id }),
  ]
  if (supersedesId !== null) {
    statements.push(db.update(schema.themeProposals).set({ status: 'conflicted', failureReason: 'Superseded by a newer proposal version' })
      .where(and(eq(schema.themeProposals.id, supersedesId), inArray(schema.themeProposals.status, ['pending', 'approved']))))
    statements.push(db.insert(schema.themeProposalAudit).select(sql`SELECT NULL, previous.id, 'proposal_superseded', 'succeeded', previous.digest,
      ${api.userId}, ${api.id}, ${requestId}, NULL, 'Superseded by proposal #' || current.id, unixepoch()
      FROM theme_proposals current JOIN theme_proposals previous ON previous.id = current.supersedes_id
      WHERE current.digest = ${digest} AND current.proposed_by = ${api.userId}
        AND current.supersedes_id = ${supersedesId} ORDER BY current.id DESC LIMIT 1`))
  }
  statements.push(db.insert(schema.themeProposalAudit).select(sql`SELECT NULL, p.id, 'proposal_created', 'succeeded', p.digest,
      ${api.userId}, ${api.id}, ${requestId}, NULL, NULL, unixepoch() FROM theme_proposals p
      WHERE p.digest = ${digest} AND p.proposed_by = ${api.userId} ORDER BY p.id DESC LIMIT 1`))
  const results = await db.batch(statements)

  const created = (results[0] as Array<{ id: number }> | undefined)?.[0]
  if (!created?.id) throwServer(500, 'Theme proposal was not recorded')

  setResponseStatus(event, 201)
  return { success: true, data: { id: created.id, operation: input.operation, slug,
    digest, status: 'pending', created_at: createdAt, expires_at: expiresAt, supersedes_id: supersedesId } }
})
