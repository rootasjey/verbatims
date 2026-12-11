import { desc, eq } from 'drizzle-orm'
import { db, schema } from 'hub:db'

export default defineEventHandler(async (event) => {
  const { user } = await requireModerator(event)
  if (user.role !== 'moderator' && user.role !== 'admin') throwServer(403, 'Moderator or admin access required')
  const proposalId = Number(getRouterParam(event, 'id'))
  if (!Number.isSafeInteger(proposalId) || proposalId < 1) throwServer(400, 'Invalid proposal ID')
  const body = await readBody<{ decision?: unknown, reason?: unknown, review_checks?: Record<string, unknown> }>(event)
  if (body.decision !== 'approved' && body.decision !== 'rejected') throwServer(400, 'Decision must be approved or rejected')
  const proposal = await db.select().from(schema.quoteProposals).where(eq(schema.quoteProposals.id, proposalId)).get()
  if (!proposal) throwServer(404, 'Proposal not found')
  if (proposal.appliedAt) throwServer(409, 'An applied proposal cannot receive another decision')
  if (body.decision === 'approved') {
    const latestProposal = await db.select({ id: schema.quoteProposals.id }).from(schema.quoteProposals)
      .where(eq(schema.quoteProposals.chainId, proposal.chainId))
      .orderBy(desc(schema.quoteProposals.version), desc(schema.quoteProposals.id)).get()
    if (latestProposal?.id !== proposal.id) throwServer(409, 'Only the latest proposal version in its chain can be approved')
  }
  if (body.decision === 'approved' && proposal.proposedBy === user.id) throwServer(403, 'The proposer cannot approve their own proposal')
  const reviewChecks = body.review_checks
  if (body.decision === 'approved' && (!reviewChecks || ['witness', 'text', 'context', 'attribution', 'translation'].some(key => reviewChecks[key] !== true))) {
    throwServer(400, 'Approval requires confirming the witness, exact text, context, attribution, and translation review')
  }
  const recordedReviewChecks = reviewChecks ? Object.fromEntries(['witness', 'text', 'context', 'attribution', 'translation'].map(key => [key, reviewChecks[key] === true])) : null
  const latest = await db.select().from(schema.quoteProposalDecisions).where(eq(schema.quoteProposalDecisions.proposalId, proposalId)).orderBy(desc(schema.quoteProposalDecisions.id)).get()
  if (latest?.decision === 'rejected') throwServer(409, 'Rejected proposals cannot be decided again')
  if (body.decision === 'approved' && latest?.decision === 'approved' && latest.expiresAt && latest.expiresAt.getTime() > Date.now()) throwServer(409, 'Proposal already has a valid approval')
  const reason = typeof body.reason === 'string' ? body.reason.trim().slice(0, 2000) : ''
  if (body.decision === 'rejected' && !reason) throwServer(400, 'A rejection reason is required')
  const decidedAt = new Date()
  const expiresAt = body.decision === 'approved' ? new Date(decidedAt.getTime() + 72 * 60 * 60 * 1000) : null
  let created: { id: number } | undefined
  try {
    [created] = await db.insert(schema.quoteProposalDecisions).values({
      proposalId, fingerprint: proposal.fingerprint, decision: body.decision, decidedBy: user.id,
      decidedAt, expiresAt, reason: body.decision === 'rejected' ? reason : null,
      reviewChecks: body.decision === 'approved' ? JSON.stringify(recordedReviewChecks) : null,
    }).returning({ id: schema.quoteProposalDecisions.id })
  } catch (error) {
    if (String((error as Error)?.message).includes('decision is no longer valid')) throwServer(409, 'A rejection is final or another decision is still active')
    throw error
  }
  return { success: true, data: { id: created!.id, proposal_id: proposalId, fingerprint: proposal.fingerprint, decision: body.decision, decided_at: decidedAt, expires_at: expiresAt, reason: body.decision === 'rejected' ? reason : null, review_checks: body.decision === 'approved' ? recordedReviewChecks : null } }
})
