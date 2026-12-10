import { and, desc, eq, isNull, sql } from 'drizzle-orm'
import { db, schema } from 'hub:db'
import { requireApiPermission } from '~~/server/utils/api-key'
import { getAuditedBatchRow, runApiAuditedBatch } from '~~/server/utils/api-editorial-audit'
import { buildQuoteCreationStatements, hashQuoteCreationPayload, isQuoteNameConflictError } from '~~/server/utils/quote-creation'
import type { CreateQuoteSourceData } from '~~/shared/types/quote'

export default defineEventHandler(async (event) => {
  const api = event.context.api
  requireApiPermission(api, 'apply:quote-proposals')
  const proposalId = Number(getRouterParam(event, 'id'))
  if (!Number.isSafeInteger(proposalId) || proposalId < 1) throwServer(400, 'Invalid proposal ID')
  const proposal = await db.select().from(schema.quoteProposals).where(eq(schema.quoteProposals.id, proposalId)).get()
  if (!proposal) throwServer(404, 'Proposal not found')
  if (proposal.appliedAt && proposal.appliedQuoteId) return { success: true, result: 'already_applied', proposal_id: proposalId, quote_id: proposal.appliedQuoteId }
  const latestProposal = await db.select({ id: schema.quoteProposals.id }).from(schema.quoteProposals)
    .where(eq(schema.quoteProposals.chainId, proposal.chainId))
    .orderBy(desc(schema.quoteProposals.version), desc(schema.quoteProposals.id)).get()
  if (latestProposal?.id !== proposal.id) throwServer(409, 'Only the latest proposal version in its chain can be applied')

  const decision = await db.select().from(schema.quoteProposalDecisions)
    .where(and(eq(schema.quoteProposalDecisions.proposalId, proposalId), eq(schema.quoteProposalDecisions.fingerprint, proposal.fingerprint), eq(schema.quoteProposalDecisions.decision, 'approved')))
    .orderBy(desc(schema.quoteProposalDecisions.id)).get()
  if (!decision?.expiresAt || decision.expiresAt.getTime() <= Date.now()) throwServer(409, 'A current human approval is required')
  if (decision.decidedBy === api.userId || proposal.proposedBy === api.userId) throwServer(403, 'The application principal must differ from the proposer and approver')

  const payload = JSON.parse(proposal.payload) as {
    name: string
    language: string
    context?: string | null
    attributions: Array<{ author_id: number | null; reference_id: number | null; is_primary: boolean; notes?: string | null }>
    sources: Array<{ source_type?: string; source_medium?: string | null; source_url?: string | null; label?: string | null; locator_type?: string | null; locator_value?: string | null; translator_name?: string | null; notes?: string | null }>
    tags?: number[]
  }
  const primary = payload.attributions.find(item => item.is_primary)
  if (!primary || (primary.author_id == null && primary.reference_id == null)) throwServer(409, 'The approved proposal has no complete primary attribution')
  const payloadHash = await hashQuoteCreationPayload({ proposal_id: proposal.id, fingerprint: proposal.fingerprint })
  const requestKey = `quote-proposal-${proposal.id}-${proposal.fingerprint.slice(0, 24)}`
  const creation = buildQuoteCreationStatements({
    requestKey,
    userId: proposal.proposedBy,
    payloadHash,
    quote: { name: payload.name, language: payload.language, status: 'pending' },
    authorId: primary.author_id,
    referenceId: primary.reference_id,
    primaryAttribution: { status: 'unverified', notes: primary.notes ?? null },
    additionalAttributions: payload.attributions.filter(item => !item.is_primary).map(item => ({
      authorId: item.author_id, referenceId: item.reference_id, status: 'unverified', notes: item.notes ?? null,
    })),
    sources: payload.sources as CreateQuoteSourceData[],
    tagIds: payload.tags ?? [],
    activitySource: 'agent_quote_proposal',
  })
  if (payload.context) {
    creation.statements.push(db.insert(schema.quoteOccurrences).values({
      quoteId: sql`(SELECT quote_id FROM quote_creation_requests WHERE request_key = ${requestKey})`,
      attributionId: sql`(SELECT primary_attribution_id FROM quote_creation_requests WHERE request_key = ${requestKey})`,
      authorId: primary.author_id,
      referenceId: primary.reference_id,
      occurrenceType: 'quotation',
      context: payload.context,
      createdBy: proposal.proposedBy,
    }))
  }
  const applicationId = crypto.randomUUID()
  const appliedAt = new Date()
  const markApplied = db.update(schema.quoteProposals).set({
    appliedAt,
    applicationId,
    appliedQuoteId: sql`(SELECT quote_id FROM quote_creation_requests WHERE request_key = ${requestKey})`,
    appliedDecisionId: decision.id,
    appliedBy: api.userId,
  }).where(and(
    eq(schema.quoteProposals.id, proposalId),
    eq(schema.quoteProposals.fingerprint, proposal.fingerprint),
    isNull(schema.quoteProposals.appliedAt),
    sql`EXISTS (SELECT 1 FROM quote_proposal_decisions WHERE proposal_id = ${proposalId} AND fingerprint = ${proposal.fingerprint} AND decision = 'approved' AND expires_at > unixepoch())`,
    sql`EXISTS (SELECT 1 FROM quote_proposal_decisions WHERE id = ${decision.id} AND decided_by != ${api.userId})`,
    sql`NOT EXISTS (SELECT 1 FROM quote_proposal_decisions WHERE proposal_id = ${proposalId} AND decision = 'rejected')`,
    sql`EXISTS (SELECT 1 FROM quote_proposals current JOIN quote_proposals latest ON latest.chain_id = current.chain_id WHERE current.id = ${proposalId} AND latest.id = current.id AND latest.version = (SELECT MAX(version) FROM quote_proposals WHERE chain_id = current.chain_id))`,
  )).returning({ id: schema.quoteProposals.id })

  try {
    const results = await runApiAuditedBatch(event, api, [...creation.statements, markApplied], applicationId)
    const quote = getAuditedBatchRow<{ quoteId: number }>(results, creation.quoteIdResultIndex + 1)
    getAuditedBatchRow<{ id: number }>(results, results.length - 2)
    const applied = await db.select({ appliedQuoteId: schema.quoteProposals.appliedQuoteId }).from(schema.quoteProposals).where(eq(schema.quoteProposals.id, proposalId)).get()
    if (!applied?.appliedQuoteId || applied.appliedQuoteId !== quote.quoteId) throwServer(500, 'Proposal application did not persist its quote ID')
    return { success: true, result: 'applied', proposal_id: proposalId, quote_id: applied.appliedQuoteId, status: 'pending' }
  } catch (error) {
    const current = await db.select({ appliedQuoteId: schema.quoteProposals.appliedQuoteId }).from(schema.quoteProposals).where(eq(schema.quoteProposals.id, proposalId)).get()
    if (current?.appliedQuoteId) return { success: true, result: 'already_applied', proposal_id: proposalId, quote_id: current.appliedQuoteId }
    const message = String((error as Error)?.message ?? '')
    if (message.includes('approval without rejection') || message.includes('must create a pending quote')
      || message.includes('Audited batch did not return a row')) throwServer(409, 'Approval expired or proposal state changed before application')
    if (isQuoteNameConflictError(error)) throwServer(409, 'A similar quote already exists')
    throw error
  }
})
