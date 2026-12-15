import { and, eq, gt, sql } from 'drizzle-orm'
import { db, schema } from 'hub:db'
import { requestAuditId, writeThemeProposalAudit } from '~~/server/utils/theme-proposal-audit'
import { digestCanonical } from '~~/server/utils/theme-proposal'

export default defineEventHandler(async (event) => {
  const { user } = await requireModerator(event)
  if (user.role !== 'moderator' && user.role !== 'admin') throwServer(403, 'Moderator or admin access required')
  const proposalId = Number(getRouterParam(event, 'id'))
  if (!Number.isSafeInteger(proposalId) || proposalId < 1) throwServer(400, 'Invalid proposal ID')

  const body = await readBody<{ decision?: unknown, digest?: unknown, reason?: unknown }>(event)
  if (!['approved', 'rejected', 'revoked'].includes(String(body?.decision))) {
    throwServer(400, 'Decision must be approved, rejected, or revoked')
  }
  if (typeof body.digest !== 'string' || !/^[0-9a-f]{64}$/.test(body.digest)) {
    throwServer(400, 'The reviewed proposal digest is required')
  }
  const decision = body.decision as 'approved' | 'rejected' | 'revoked'
  const reason = typeof body.reason === 'string' ? body.reason.trim().slice(0, 1000) : ''
  if (decision !== 'approved' && !reason) throwServer(400, 'A reason is required for rejection or revocation')

  const proposal = await db.select().from(schema.themeProposals).where(eq(schema.themeProposals.id, proposalId)).get()
  if (!proposal) throwServer(404, 'Theme proposal not found')
  const successor = await db.select({ id: schema.themeProposals.id }).from(schema.themeProposals)
    .where(eq(schema.themeProposals.supersedesId, proposalId)).get()
  if (successor) {
    await writeThemeProposalAudit({ proposalId, action: 'decision', outcome: 'denied', digest: proposal.digest,
      actorUserId: user.id, requestId: requestAuditId(event), reason: `Proposal was superseded by proposal #${successor.id}` })
    throwServer(409, 'A superseded proposal cannot be decided')
  }
  if (body.digest !== proposal.digest) {
    await writeThemeProposalAudit({ proposalId, action: String(body.decision), outcome: 'denied', digest: proposal.digest,
      actorUserId: user.id, requestId: requestAuditId(event), reason: 'Reviewed digest no longer matches the current proposal' })
    throwServer(409, 'Theme proposal changed after it was reviewed; reload the proposal before deciding')
  }
  try {
    if (digestCanonical(JSON.parse(proposal.payload)) !== proposal.digest) throw new Error('Stored proposal digest mismatch')
  } catch (error) {
    await db.update(schema.themeProposals).set({ status: 'failed', failureReason: 'Stored proposal digest mismatch' })
      .where(and(eq(schema.themeProposals.id, proposalId), eq(schema.themeProposals.status, 'pending'))).run()
    await writeThemeProposalAudit({ proposalId, action: 'failed', outcome: 'refused', digest: proposal.digest,
      actorUserId: user.id, requestId: requestAuditId(event), reason: 'Stored proposal digest mismatch' })
    throwServer(409, error instanceof Error ? error.message : 'Stored proposal digest mismatch')
  }
  if (decision === 'approved' && (proposal.proposedBy === user.id || proposal.apiKeyId == null)) {
    await writeThemeProposalAudit({ proposalId, action: 'approval', outcome: 'denied', digest: proposal.digest,
      actorUserId: user.id, requestId: requestAuditId(event), reason: 'Approver must be distinct from proposal author' })
    throwServer(403, 'The proposer cannot approve their proposal')
  }

  const now = new Date()
  if (proposal.status === 'pending' && proposal.expiresAt.getTime() <= now.getTime()) {
    await db.update(schema.themeProposals).set({ status: 'expired', failureReason: 'Proposal expired before decision' })
      .where(and(eq(schema.themeProposals.id, proposalId), eq(schema.themeProposals.status, 'pending'))).run()
    await writeThemeProposalAudit({ proposalId, action: 'expiration', outcome: 'expired', digest: proposal.digest,
      actorUserId: user.id, requestId: requestAuditId(event), reason: 'Proposal expired before decision' })
    throwServer(409, 'Theme proposal has expired')
  }

  const expectedStatus = decision === 'revoked' ? 'approved' : 'pending'
  const nextStatus = decision === 'approved' ? 'approved' : decision === 'rejected' ? 'rejected' : 'revoked'
  const expiresAt = decision === 'approved' ? proposal.expiresAt : null
  const requestId = requestAuditId(event)
  const expectedExpiry = decision === 'approved' ? sql`AND p.expires_at > unixepoch()` : sql``

  try {
    const results = await db.batch([
      db.insert(schema.themeProposalDecisions).select(sql`SELECT NULL, p.id, p.digest, ${decision},
        ${user.id}, ${Math.floor(now.getTime() / 1000)}, ${expiresAt ? Math.floor(expiresAt.getTime() / 1000) : null},
        ${decision === 'approved' ? null : reason}
        FROM theme_proposals p WHERE p.id = ${proposalId} AND p.status = ${expectedStatus}
          AND p.digest = ${proposal.digest} AND p.proposed_by != ${user.id} ${expectedExpiry}
          AND NOT EXISTS (SELECT 1 FROM theme_proposals newer WHERE newer.supersedes_id = p.id)`)
        .returning({ id: schema.themeProposalDecisions.id }),
      db.update(schema.themeProposals).set({
        status: nextStatus,
        ...(decision === 'approved' ? { approvalDigest: proposal.digest, approvedBy: user.id, approvedAt: now, decisionReason: null } : { decisionReason: reason }),
      }).where(and(eq(schema.themeProposals.id, proposalId), eq(schema.themeProposals.status, expectedStatus), eq(schema.themeProposals.digest, proposal.digest),
        ...(decision === 'approved' ? [gt(schema.themeProposals.expiresAt, now)] : []),
        sql`NOT EXISTS (SELECT 1 FROM theme_proposals newer WHERE newer.supersedes_id = ${proposalId})`)).returning({ id: schema.themeProposals.id }),
      db.insert(schema.themeProposalAudit).select(sql`SELECT NULL, p.id, ${decision}, 'succeeded', p.digest,
        ${user.id}, NULL, ${requestId}, NULL, ${decision === 'approved' ? null : reason}, unixepoch()
        FROM theme_proposals p WHERE p.id = ${proposalId} AND p.status = ${nextStatus} AND p.digest = ${proposal.digest}
          AND changes() = 1`),
    ] as any)
    if (!(results[0] as Array<{ id: number }> | undefined)?.[0]?.id || !(results[1] as Array<{ id: number }> | undefined)?.[0]?.id) {
      throwServer(409, 'Theme proposal state changed before the decision was recorded')
    }
  } catch (error) {
    await writeThemeProposalAudit({ proposalId, action: decision, outcome: 'denied', digest: proposal.digest,
      actorUserId: user.id, requestId, reason: error instanceof Error ? error.message : 'Decision could not be recorded' })
    throw error
  }

  return { success: true, data: { proposal_id: proposalId, decision, digest: proposal.digest,
    decided_by: user.id, decided_at: now, expires_at: expiresAt, reason: decision === 'approved' ? null : reason } }
})
