import { desc, lt } from 'drizzle-orm'
import { db, schema } from 'hub:db'
import { requestAuditId, writeThemeProposalAudit } from '~~/server/utils/theme-proposal-audit'

export default defineEventHandler(async (event) => {
  const { user } = await requireModerator(event)
  if (user.role !== 'moderator' && user.role !== 'admin') throwServer(403, 'Moderator or admin access required')

  const query = getQuery(event)
  const limit = Math.min(100, Math.max(1, Number.parseInt(String(query.limit ?? '50'), 10) || 50))
  const before = query.before == null ? null : Number.parseInt(String(query.before), 10)
  if (before != null && (!Number.isSafeInteger(before) || before < 1)) throwServer(400, 'Invalid audit cursor')
  const events = await db.select().from(schema.themeProposalAudit)
    .where(before == null ? undefined : lt(schema.themeProposalAudit.id, before))
    .orderBy(desc(schema.themeProposalAudit.id)).limit(limit + 1).all()

  await writeThemeProposalAudit({ action: 'read_audit', outcome: 'succeeded', actorUserId: user.id,
    requestId: requestAuditId(event) })

  return {
    success: true,
    data: events.slice(0, limit).map(item => ({
      id: item.id,
      proposal_id: item.proposalId,
      action: item.action,
      outcome: item.outcome,
      digest: item.digest,
      actor_user_id: item.actorUserId,
      api_key_id: item.apiKeyId,
      request_id: item.requestId,
      application_id: item.applicationId,
      reason: item.reason,
      occurred_at: item.occurredAt,
    })),
    pagination: {
      limit,
      has_more: events.length > limit,
      next_cursor: events.length > limit ? events[limit - 1]?.id ?? null : null,
    },
  }
})
