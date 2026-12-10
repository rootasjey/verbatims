import { desc, inArray, lt } from 'drizzle-orm'
import { db, schema } from 'hub:db'

export default defineEventHandler(async (event) => {
  await requireModerator(event)
  const query = getQuery(event)
  const requestedLimit = query.limit === undefined ? 50 : Number(query.limit)
  const beforeId = query.before_id === undefined ? undefined : Number(query.before_id)
  if (!Number.isInteger(requestedLimit) || requestedLimit < 1) throwServer(400, 'Invalid limit')
  if (beforeId !== undefined && (!Number.isSafeInteger(beforeId) || beforeId < 1)) throwServer(400, 'Invalid before_id')
  const limit = Math.min(requestedLimit, 100)
  const proposals = await db.select().from(schema.quoteProposals)
    .where(beforeId ? lt(schema.quoteProposals.id, beforeId) : undefined)
    .orderBy(desc(schema.quoteProposals.id)).limit(limit + 1).all()
  const hasMore = proposals.length > limit
  if (hasMore) proposals.pop()
  const ids = proposals.map(proposal => proposal.id)
  const decisions = ids.length ? await db.select().from(schema.quoteProposalDecisions).where(inArray(schema.quoteProposalDecisions.proposalId, ids)).all() : []
  return {
    success: true,
    data: proposals.map(proposal => ({ ...proposal, payload: JSON.parse(proposal.payload), decisions: decisions.filter(decision => decision.proposalId === proposal.id) })),
    next_before_id: hasMore ? proposals.at(-1)?.id ?? null : null,
  }
})
