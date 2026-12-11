import { and, desc, eq, isNotNull } from 'drizzle-orm'
import { db, schema } from 'hub:db'

export async function assertQuoteProposalModeratorSeparation(quoteId: number, moderatorId: number) {
  const approval = await db.select({ decidedBy: schema.quoteProposalDecisions.decidedBy })
    .from(schema.quoteProposals)
    .innerJoin(schema.quoteProposalDecisions, and(
      eq(schema.quoteProposalDecisions.id, schema.quoteProposals.appliedDecisionId),
      eq(schema.quoteProposalDecisions.proposalId, schema.quoteProposals.id),
      eq(schema.quoteProposalDecisions.fingerprint, schema.quoteProposals.fingerprint),
      eq(schema.quoteProposalDecisions.decision, 'approved'),
    ))
    .where(and(
      eq(schema.quoteProposals.appliedQuoteId, quoteId),
      isNotNull(schema.quoteProposals.appliedAt),
    ))
    .orderBy(desc(schema.quoteProposalDecisions.id))
    .get()

  if (approval?.decidedBy === moderatorId) {
    throwServer(403, 'A different moderator must review an agent-proposed quote before publication')
  }
}

export async function assertQuoteProposalPublicationReady(quoteId: number) {
  const proposal = await db.select({ payload: schema.quoteProposals.payload })
    .from(schema.quoteProposals)
    .where(and(eq(schema.quoteProposals.appliedQuoteId, quoteId), isNotNull(schema.quoteProposals.appliedAt)))
    .get()
  if (!proposal) return

  const payload = JSON.parse(proposal.payload) as { source_locators?: Array<{ status: string; reason?: string | null }> }
  const sources = await db.select().from(schema.quoteSources).where(eq(schema.quoteSources.quoteId, quoteId)).all()
  const attributions = await db.select().from(schema.quoteAttributions).where(eq(schema.quoteAttributions.quoteId, quoteId)).all()
  const statuses = payload.source_locators ?? []
  if (!sources.length || sources.length !== statuses.length || !attributions.length) {
    throwServer(409, 'Proposal provenance is incomplete; the quote cannot be published')
  }

  const verified = (status: string) => status === 'manually_verified' || status === 'externally_verified'
  if (sources.some((source, index) => !verified(source.verificationStatus)
    || (statuses[index]?.status === 'unknown' && (!source.locatorType || !source.locatorValue))
    || (statuses[index]?.status === 'located' && (!source.locatorType || !source.locatorValue))
    || (statuses[index]?.status === 'not_applicable' && !statuses[index]?.reason))) {
    throwServer(409, 'Resolve unknown locators and verify every proposed source before publication')
  }
  if (attributions.some(attribution => !verified(attribution.status))) {
    throwServer(409, 'Verify every proposed attribution before publication')
  }
}

export async function buildQuoteProposalPublicationReview(
  quoteId: number,
  reviewerId: number,
  reviewChecks?: Record<string, unknown>,
) {
  const proposal = await db.select({ id: schema.quoteProposals.id, fingerprint: schema.quoteProposals.fingerprint })
    .from(schema.quoteProposals)
    .where(and(eq(schema.quoteProposals.appliedQuoteId, quoteId), isNotNull(schema.quoteProposals.appliedAt)))
    .get()
  if (!proposal) return null
  if (!reviewChecks || ['witness', 'text', 'context', 'attribution', 'translation'].some(key => reviewChecks[key] !== true)) {
    throwServer(400, 'Agent proposals need explicit final checks for witness, exact text, context, attribution, and translation')
  }
  const recordedChecks = Object.fromEntries(['witness', 'text', 'context', 'attribution', 'translation'].map(key => [key, true]))
  return {
    proposalId: proposal.id,
    quoteId,
    fingerprint: proposal.fingerprint,
    reviewedBy: reviewerId,
    reviewChecks: JSON.stringify(recordedChecks),
  }
}
