import { and, desc, eq, isNotNull } from 'drizzle-orm'
import { db, schema } from 'hub:db'

export async function assertQuoteProposalModeratorSeparation(quoteId: number, moderatorId: number) {
  const approval = await db.select({ decidedBy: schema.quoteProposalDecisions.decidedBy })
    .from(schema.quoteProposals)
    .innerJoin(schema.quoteProposalDecisions, and(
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
