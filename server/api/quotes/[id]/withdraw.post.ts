import { db, schema } from 'hub:db'
import { eq, and } from 'drizzle-orm'
import { runWebEditorialAuditedBatch } from '~~/server/utils/api-editorial-audit'

export default defineEventHandler(async (event) => {
  try {
    const { user } = await requireAuth(event)

    const idParam = getRouterParam(event, 'id')
    if (!idParam || isNaN(parseInt(idParam))) {
      throwServer(400, 'Invalid quote ID')
    }
    const quoteId = Number(idParam)

    const appliedProposal = await db.select({ id: schema.quoteProposals.id })
      .from(schema.quoteProposals)
      .where(and(
        eq(schema.quoteProposals.appliedQuoteId, quoteId),
        eq(schema.quoteProposals.proposedBy, user.id),
      ))
      .get()
    if (appliedProposal) throwServer(409, 'An applied quote proposal cannot be withdrawn before publication')

    // Ensure the quote exists, belongs to the user, and is currently pending
    const quote = await db.select({ id: schema.quotes.id })
      .from(schema.quotes)
      .where(and(
        eq(schema.quotes.id, quoteId),
        eq(schema.quotes.userId, user.id),
        eq(schema.quotes.status, 'pending')
      ))
      .get()

    if (!quote) {
      throwServer(404, 'Quote not found, not pending, or you do not have permission to withdraw it')
    }

    // Move back to draft and clear moderation fields
    const results = await runWebEditorialAuditedBatch(event, user.id, [db.update(schema.quotes)
      .set({
        status: 'draft',
        moderatorId: null,
        moderatedAt: null,
        rejectionReason: null
      })
      .where(and(
        eq(schema.quotes.id, quoteId),
        eq(schema.quotes.userId, user.id),
        eq(schema.quotes.status, 'pending')
      ))], 'web_user')

    const changes = Number((results[1] as { rowsAffected?: number } | undefined)?.rowsAffected ?? 0)

    return {
      success: true,
      updatedCount: changes,
      updatedIds: [quoteId],
      skippedIds: [] as number[],
      message: 'Quote withdrawn to drafts'
    }
  } catch (error: any) {
    if (error?.statusCode) throw error
    console.error('Withdraw quote error:', error)
    throwServer(500, 'Failed to withdraw quote')
  }
})
