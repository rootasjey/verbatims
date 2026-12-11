import { and, desc, eq, inArray, lt } from 'drizzle-orm'
import { db, schema } from 'hub:db'
import { requestAuditId, writeThemeProposalAudit } from '~~/server/utils/theme-proposal-audit'
import { toPublicThemeSnapshot } from '~~/server/utils/theme-proposal'

const proposalStatuses = ['pending', 'approved', 'rejected', 'expired', 'revoked', 'conflicted', 'applied', 'failed'] as const

export default defineEventHandler(async (event) => {
  const { user } = await requireModerator(event)
  if (user.role !== 'moderator' && user.role !== 'admin') throwServer(403, 'Moderator or admin access required')

  const query = getQuery(event)
  const limit = Math.min(100, Math.max(1, Number.parseInt(String(query.limit ?? '50'), 10) || 50))
  const before = query.before == null ? null : Number.parseInt(String(query.before), 10)
  if (before != null && (!Number.isSafeInteger(before) || before < 1 || String(before) !== String(query.before))) {
    throwServer(400, 'Invalid proposal cursor')
  }
  const requestedStatus = String(query.status ?? 'active')
  if (requestedStatus !== 'all' && requestedStatus !== 'active' && !proposalStatuses.includes(requestedStatus as typeof proposalStatuses[number])) {
    throwServer(400, 'Invalid proposal status filter')
  }

  const conditions = []
  if (before != null) conditions.push(lt(schema.themeProposals.id, before))
  if (requestedStatus === 'active') conditions.push(inArray(schema.themeProposals.status, ['pending', 'approved']))
  else if (requestedStatus !== 'all') conditions.push(eq(schema.themeProposals.status, requestedStatus as typeof proposalStatuses[number]))
  const proposals = await db.select().from(schema.themeProposals)
    .where(conditions.length ? and(...conditions) : undefined)
    .orderBy(desc(schema.themeProposals.id)).limit(limit + 1).all()
  const page = proposals.slice(0, limit)
  const ids = page.map(proposal => proposal.id)
  const audits = ids.length
    ? await db.select().from(schema.themeProposalAudit).where(inArray(schema.themeProposalAudit.proposalId, ids))
      .orderBy(desc(schema.themeProposalAudit.id)).all()
    : []

  await writeThemeProposalAudit({ action: 'read_proposals', outcome: 'succeeded', actorUserId: user.id,
    requestId: requestAuditId(event) })

  return {
    success: true,
    data: page.map((proposal) => {
      const payload = JSON.parse(proposal.payload) as Record<string, any>
      const base = payload.base_snapshot as Parameters<typeof toPublicThemeSnapshot>[0] | null
      return {
        id: proposal.id, operation: proposal.operation, theme_id: proposal.themeId, slug: proposal.slug,
        status: proposal.status, digest: proposal.digest, approval_digest: proposal.approvalDigest,
        proposed_by: proposal.proposedBy, api_key_id: proposal.apiKeyId, created_at: proposal.createdAt,
        expires_at: proposal.expiresAt, approved_by: proposal.approvedBy, approved_at: proposal.approvedAt,
        applied_at: proposal.appliedAt, application_id: proposal.applicationId,
        supersedes_id: proposal.supersedesId, failure_reason: proposal.failureReason,
        review_warning: base?.theme.publicationStatus === 'published'
          ? 'Applying these edits would change public content immediately. Application is blocked pending the owner decision.'
          : null,
        content: payload.content,
        diff: payload.diff,
        base_snapshot: base ? toPublicThemeSnapshot(base) : null,
        rationale: payload.rationale, references: payload.references, evidence: payload.evidence,
        audit: audits.filter(item => item.proposalId === proposal.id).map(item => ({
          action: item.action, outcome: item.outcome, digest: item.digest, actor_user_id: item.actorUserId,
          api_key_id: item.apiKeyId, request_id: item.requestId, reason: item.reason, occurred_at: item.occurredAt,
        })),
      }
    }),
    pagination: {
      limit,
      has_more: proposals.length > limit,
      next_cursor: proposals.length > limit ? page.at(-1)?.id ?? null : null,
    },
  }
})
