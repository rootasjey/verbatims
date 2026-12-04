import { and, eq, gt, ne, sql } from 'drizzle-orm'
import { db, schema } from 'hub:db'
import { requireExplicitApiPermission } from '~~/server/utils/api-key'
import { requestAuditId, writeThemeProposalAudit } from '~~/server/utils/theme-proposal-audit'
import { digestCanonical, type ThemeProposalContent, type ThemeProposalSnapshot } from '~~/server/utils/theme-proposal'

export default defineEventHandler(async (event) => {
  const api = event.context.api
  requireExplicitApiPermission(api, 'apply:approved-theme-proposals')
  const proposalId = Number(getRouterParam(event, 'id'))
  if (!Number.isSafeInteger(proposalId) || proposalId < 1) throwServer(400, 'Invalid proposal ID')

  const proposal = await db.select().from(schema.themeProposals).where(eq(schema.themeProposals.id, proposalId)).get()
  if (!proposal) throwServer(404, 'Theme proposal not found')
  const requestId = requestAuditId(event)

  if (proposal.status === 'applied') {
    await writeThemeProposalAudit({ proposalId, action: 'apply', outcome: 'already_applied', digest: proposal.digest,
      actorUserId: api.userId, apiKeyId: api.id, requestId, reason: 'Idempotent application request' })
    return { success: true, result: 'already_applied', proposal_id: proposalId, application_id: proposal.applicationId,
      applied_at: proposal.appliedAt }
  }
  const successor = await db.select({ id: schema.themeProposals.id }).from(schema.themeProposals)
    .where(eq(schema.themeProposals.supersedesId, proposalId)).get()
  if (successor) {
    await writeThemeProposalAudit({ proposalId, action: 'apply', outcome: 'refused', digest: proposal.digest,
      actorUserId: api.userId, apiKeyId: api.id, requestId, reason: `Proposal was superseded by proposal #${successor.id}` })
    throwServer(409, 'A superseded proposal cannot be applied')
  }
  if (api.userId === proposal.proposedBy) {
    await writeThemeProposalAudit({ proposalId, action: 'apply', outcome: 'denied', digest: proposal.digest,
      actorUserId: api.userId, apiKeyId: api.id, requestId, reason: 'Application actor must be distinct from proposer' })
    throwServer(403, 'The proposer cannot apply their own proposal')
  }
  let storedPayload: { content: ThemeProposalContent }
  try {
    storedPayload = JSON.parse(proposal.payload)
    if (digestCanonical(JSON.parse(proposal.payload)) !== proposal.digest
      || (proposal.baseSnapshot && digestCanonical(JSON.parse(proposal.baseSnapshot)) !== digestCanonical((JSON.parse(proposal.payload) as { base_snapshot?: unknown }).base_snapshot))) {
      throw new Error('Stored proposal digest does not match immutable payload')
    }
  } catch (error) {
    return markTerminalRefusal(proposal, api.userId, api.id, requestId,
      error instanceof Error ? error.message : 'Stored proposal payload is invalid', 'failed')
  }
  if (proposal.status !== 'approved' || proposal.approvalDigest !== proposal.digest) {
    await writeThemeProposalAudit({ proposalId, action: 'apply', outcome: 'refused', digest: proposal.digest,
      actorUserId: api.userId, apiKeyId: api.id, requestId, reason: `Proposal is ${proposal.status} or approval digest does not match` })
    throwServer(409, 'A current human approval for this exact proposal is required')
  }

  const now = new Date()
  if (proposal.expiresAt.getTime() <= now.getTime()) {
    await db.update(schema.themeProposals).set({ status: 'expired', failureReason: 'Approval expired before application' })
      .where(and(eq(schema.themeProposals.id, proposalId), eq(schema.themeProposals.status, 'approved'))).run()
    await writeThemeProposalAudit({ proposalId, action: 'expiration', outcome: 'expired', digest: proposal.digest,
      actorUserId: api.userId, apiKeyId: api.id, requestId, reason: 'Approval expired before application' })
    throwServer(409, 'Theme proposal approval has expired')
  }

  const content = storedPayload.content
  const snapshot = proposal.baseSnapshot ? JSON.parse(proposal.baseSnapshot) as ThemeProposalSnapshot : null
  if (proposal.operation === 'update' && (!snapshot || snapshot.theme.publicationStatus === 'published')) {
    return markTerminalRefusal(proposal, api.userId, api.id, requestId,
      snapshot?.theme.publicationStatus === 'published'
        ? 'Application to published themes is disabled pending owner decision'
        : 'Proposal base snapshot is missing')
  }

  const applicationId = crypto.randomUUID()
  const appliedAt = new Date()
  const claimConditions = [
    eq(schema.themeProposals.id, proposalId),
    eq(schema.themeProposals.status, 'approved'),
    eq(schema.themeProposals.digest, proposal.digest),
    eq(schema.themeProposals.approvalDigest, proposal.digest),
    gt(schema.themeProposals.expiresAt, appliedAt),
    ne(schema.themeProposals.proposedBy, api.userId),
  ]
  if (proposal.operation === 'create') {
    claimConditions.push(sql`NOT EXISTS (SELECT 1 FROM themes WHERE slug = ${proposal.slug})` as any)
  } else {
    claimConditions.push(snapshotCasCondition(proposalId, proposal.themeId!))
  }
  claimConditions.push(sql`NOT EXISTS (SELECT 1 FROM theme_proposals newer WHERE newer.supersedes_id = ${proposalId})` as any)

  const claim = db.update(schema.themeProposals).set({ applicationId })
    .where(and(...claimConditions)).returning({ id: schema.themeProposals.id })
  const targetMutation = proposal.operation === 'create'
    ? createThemeSelect(proposalId, applicationId, proposal.slug, content, appliedAt)
    : db.update(schema.themes).set({
      name: content.name, description: content.description, language: content.language, updatedAt: appliedAt,
    }).where(and(eq(schema.themes.id, proposal.themeId!), proposalApprovalExists(proposalId, applicationId)))
      .returning({ id: schema.themes.id })

  const childStatements = proposal.operation === 'update'
    ? [
      db.delete(schema.themeContentFilters).where(and(eq(schema.themeContentFilters.themeId, proposal.themeId!),
        proposalThemeWriteGate(proposalId, applicationId, proposal.themeId!, appliedAt))),
      db.delete(schema.themeTranslations).where(and(eq(schema.themeTranslations.themeId, proposal.themeId!),
        proposalThemeWriteGate(proposalId, applicationId, proposal.themeId!, appliedAt))),
      ...content.filters.map(filter => insertFilterSelect(proposalId, applicationId, proposal.themeId!, filter, appliedAt)),
      ...content.translations.map(translation => insertTranslationSelect(proposalId, applicationId, proposal.themeId!, translation, snapshot!, appliedAt)),
    ]
    : [
      ...content.filters.map(filter => insertFilterBySlugSelect(proposalId, applicationId, proposal.slug, filter, appliedAt)),
      ...content.translations.map(translation => insertTranslationBySlugSelect(proposalId, applicationId, proposal.slug, translation, appliedAt)),
    ]

  const appliedAudit = db.insert(schema.themeProposalAudit).select(sql`SELECT NULL, p.id, 'applied', 'succeeded', p.digest,
    ${api.userId}, ${api.id}, ${requestId}, ${applicationId}, NULL, unixepoch()
    FROM theme_proposals p WHERE p.id = ${proposalId} AND p.status = 'approved'
      AND p.application_id = ${applicationId} AND EXISTS (
        SELECT 1 FROM themes t WHERE t.slug = ${proposal.slug} AND t.updated_at = ${Math.floor(appliedAt.getTime() / 1000)}
      )`)
  const markApplied = db.update(schema.themeProposals).set({ status: 'applied', appliedAt })
    .where(and(eq(schema.themeProposals.id, proposalId), eq(schema.themeProposals.status, 'approved'),
      eq(schema.themeProposals.applicationId, applicationId), eq(schema.themeProposals.approvalDigest, proposal.digest)))
    .returning({ id: schema.themeProposals.id })

  try {
    const results = await db.batch([claim, targetMutation, ...childStatements, appliedAudit, markApplied] as any)
    if (!firstRowId(results[0]) || !firstRowId(results[1]) || !firstRowId(results[results.length - 1])) {
      const current = await db.select().from(schema.themeProposals).where(eq(schema.themeProposals.id, proposalId)).get()
      if (current?.status === 'applied') {
        await writeThemeProposalAudit({ proposalId, action: 'apply', outcome: 'already_applied', digest: proposal.digest,
          actorUserId: api.userId, apiKeyId: api.id, requestId, reason: 'Concurrent application succeeded first' })
        return { success: true, result: 'already_applied', proposal_id: proposalId, application_id: current.applicationId,
          applied_at: current.appliedAt }
      }
      return markTerminalRefusal(proposal, api.userId, api.id, requestId, 'Theme state or slug changed before atomic application', 'conflicted')
    }
  } catch (error) {
    const reason = error instanceof Error ? error.message.slice(0, 800) : 'Atomic theme application failed'
    return markTerminalRefusal(proposal, api.userId, api.id, requestId, reason, 'failed')
  }

  return { success: true, result: 'applied', proposal_id: proposalId, application_id: applicationId, applied_at: appliedAt }
})

function proposalApprovalExists(proposalId: number, applicationId: string) {
  return sql`EXISTS (SELECT 1 FROM theme_proposals p WHERE p.id = ${proposalId}
    AND p.status = 'approved' AND p.application_id = ${applicationId} AND p.approval_digest = p.digest AND p.expires_at > unixepoch())`
}

function proposalThemeWriteGate(proposalId: number, applicationId: string, themeId: number, appliedAt: Date) {
  return sql`EXISTS (SELECT 1 FROM theme_proposals p JOIN themes t ON t.id = ${themeId}
    WHERE p.id = ${proposalId} AND p.status = 'approved' AND p.application_id = ${applicationId}
      AND p.approval_digest = p.digest AND p.expires_at > unixepoch()
      AND t.updated_at = ${Math.floor(appliedAt.getTime() / 1000)})`
}

function snapshotCasCondition(proposalId: number, themeId: number) {
  return sql`EXISTS (SELECT 1 FROM themes t WHERE t.id = ${themeId}
    AND t.slug IS json_extract(theme_proposals.base_snapshot, '$.theme.slug')
    AND t.name IS json_extract(theme_proposals.base_snapshot, '$.theme.name')
    AND t.description IS json_extract(theme_proposals.base_snapshot, '$.theme.description')
    AND t.language IS json_extract(theme_proposals.base_snapshot, '$.theme.language')
    AND t.publication_status IS 'draft'
    AND t.home_is_active IS json_extract(theme_proposals.base_snapshot, '$.theme.homeIsActive')
    AND t.social_is_active IS json_extract(theme_proposals.base_snapshot, '$.theme.socialIsActive')
    AND t.is_default IS json_extract(theme_proposals.base_snapshot, '$.theme.isDefault')
    AND t.scheduled_start IS json_extract(theme_proposals.base_snapshot, '$.theme.scheduledStartRaw')
    AND t.scheduled_end IS json_extract(theme_proposals.base_snapshot, '$.theme.scheduledEndRaw')
    AND t.priority IS json_extract(theme_proposals.base_snapshot, '$.theme.priority')
    AND t.updated_at IS json_extract(theme_proposals.base_snapshot, '$.theme.updatedAtRaw')
    AND (SELECT count(*) FROM theme_content_filters WHERE theme_id = ${themeId})
      = json_array_length(json_extract(theme_proposals.base_snapshot, '$.filters'))
    AND NOT EXISTS (
      SELECT 1 FROM (
        SELECT json_extract(expected.value, '$.type') AS type,
          json_extract(expected.value, '$.value') AS value,
          json_extract(expected.value, '$.matchMode') AS match_mode,
          count(*) AS expected_count
        FROM json_each(json_extract(theme_proposals.base_snapshot, '$.filters')) expected
        GROUP BY type, value, match_mode
      ) expected_group
      WHERE expected_group.expected_count != (
        SELECT count(*) FROM theme_content_filters f WHERE f.theme_id = ${themeId}
          AND f.type IS expected_group.type AND f.value IS expected_group.value
          AND f.match_mode IS expected_group.match_mode)
    )
    AND (SELECT count(*) FROM theme_translations WHERE theme_id = ${themeId})
      = json_array_length(json_extract(theme_proposals.base_snapshot, '$.translations'))
    AND NOT EXISTS (
      SELECT 1 FROM json_each(json_extract(theme_proposals.base_snapshot, '$.translations')) expected
      WHERE NOT EXISTS (SELECT 1 FROM theme_translations tr WHERE tr.theme_id = ${themeId}
        AND tr.language IS json_extract(expected.value, '$.language')
        AND tr.name IS json_extract(expected.value, '$.name')
        AND tr.description IS json_extract(expected.value, '$.description')
        AND tr.home_copy IS json_extract(expected.value, '$.homeCopyRaw'))
    )
  ) AND EXISTS (SELECT 1 FROM theme_proposals p WHERE p.id = ${proposalId} AND p.base_snapshot IS NOT NULL)`
}

function createThemeSelect(proposalId: number, applicationId: string, slug: string, content: ThemeProposalContent, appliedAt: Date) {
  const timestamp = Math.floor(appliedAt.getTime() / 1000)
  return db.insert(schema.themes).select(sql`SELECT NULL, ${slug}, ${content.name}, ${content.description},
    NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL,
    ${content.language}, '{}', 0, 0, 'draft', 0, NULL, NULL, 0, ${timestamp}, ${timestamp}
    FROM theme_proposals p WHERE p.id = ${proposalId} AND p.status = 'approved'
      AND p.application_id = ${applicationId} AND p.slug = ${slug}
      AND NOT EXISTS (SELECT 1 FROM themes WHERE slug = ${slug})`)
    .returning({ id: schema.themes.id })
}

function insertFilterSelect(proposalId: number, applicationId: string, themeId: number, filter: ThemeProposalContent['filters'][number], appliedAt: Date) {
  return db.insert(schema.themeContentFilters).select(sql`SELECT NULL, ${themeId}, ${filter.type}, ${filter.value}, ${filter.match_mode}
    WHERE ${proposalThemeWriteGate(proposalId, applicationId, themeId, appliedAt)}`)
}

function insertTranslationSelect(proposalId: number, applicationId: string, themeId: number, translation: ThemeProposalContent['translations'][number], snapshot: ThemeProposalSnapshot, appliedAt: Date) {
  return db.insert(schema.themeTranslations).select(sql`SELECT NULL, ${themeId}, ${translation.language}, ${translation.name},
    ${translation.description}, ${mergedHomeCopy(snapshot.translations.find(item => item.language === translation.language)?.homeCopyRaw ?? null, translation.home_copy)}
    WHERE ${proposalThemeWriteGate(proposalId, applicationId, themeId, appliedAt)}`)
}

function insertFilterBySlugSelect(proposalId: number, applicationId: string, slug: string, filter: ThemeProposalContent['filters'][number], appliedAt: Date) {
  return db.insert(schema.themeContentFilters).select(sql`SELECT NULL, t.id, ${filter.type}, ${filter.value}, ${filter.match_mode}
    FROM themes t WHERE t.slug = ${slug} AND t.updated_at = ${Math.floor(appliedAt.getTime() / 1000)}
      AND EXISTS (SELECT 1 FROM theme_proposals p WHERE p.id = ${proposalId} AND p.status = 'approved' AND p.application_id = ${applicationId})`)
}

function insertTranslationBySlugSelect(proposalId: number, applicationId: string, slug: string, translation: ThemeProposalContent['translations'][number], appliedAt: Date) {
  return db.insert(schema.themeTranslations).select(sql`SELECT NULL, t.id, ${translation.language}, ${translation.name},
    ${translation.description}, ${mergedHomeCopy(null, translation.home_copy)}
    FROM themes t WHERE t.slug = ${slug} AND t.updated_at = ${Math.floor(appliedAt.getTime() / 1000)}
      AND EXISTS (SELECT 1 FROM theme_proposals p WHERE p.id = ${proposalId} AND p.status = 'approved' AND p.application_id = ${applicationId})`)
}

function mergedHomeCopy(raw: string | null, desired: Record<string, string> | null): string | null {
  let existing: Record<string, unknown> = {}
  if (raw) {
    try {
      const parsed = JSON.parse(raw)
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) existing = parsed
    } catch { /* Invalid legacy values are replaced with the approved shape. */ }
  }
  const keys = new Set(['editorialLabel', 'editorialTitle', 'editorialDescription', 'richQuotesTitle',
    'richQuotesDescription', 'authorsDescription', 'referencesDescription'])
  const preserved = Object.fromEntries(Object.entries(existing).filter(([key]) => !keys.has(key)))
  const merged = { ...preserved, ...(desired ?? {}) }
  return Object.keys(merged).length ? JSON.stringify(merged) : null
}

function firstRowId(result: unknown): number | undefined {
  const row = Array.isArray(result) ? result[0] : undefined
  return row && typeof row === 'object' && 'id' in row ? Number((row as { id: unknown }).id) : undefined
}

async function markTerminalRefusal(
  proposal: typeof schema.themeProposals.$inferSelect,
  actorUserId: number,
  apiKeyId: number,
  requestId: string | null,
  reason: string,
  status: 'conflicted' | 'failed' = 'conflicted',
) {
  await db.update(schema.themeProposals).set({ status, failureReason: reason })
    .where(and(eq(schema.themeProposals.id, proposal.id), eq(schema.themeProposals.status, 'approved'))).run()
  await writeThemeProposalAudit({ proposalId: proposal.id, action: status, outcome: 'refused', digest: proposal.digest,
    actorUserId, apiKeyId, requestId, reason })
  throwServer(409, reason)
}
