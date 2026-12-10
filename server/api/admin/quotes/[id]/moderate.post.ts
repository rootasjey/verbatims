import { db, schema } from 'hub:db'
import { sql, eq, and } from 'drizzle-orm'
import type { CreatedQuoteResult } from '~~/server/types'
import { autoTagQuoteById } from '~~/server/utils/tagging'
import { moderateQuoteSchema } from '../../../../validation/schemas'
import { logActivity } from '~~/server/utils/activity-log'
import { runWebEditorialAuditedBatch } from '~~/server/utils/api-editorial-audit'
import { assertQuoteProposalModeratorSeparation, assertQuoteProposalPublicationReady, buildQuoteProposalPublicationReview } from '~~/server/utils/quote-proposal-moderation'

export default defineEventHandler(async (event) => {
  try {
    const { user } = await requireModerator(event)
    
    const quoteId = getRouterParam(event, 'id')!
    if (!quoteId || isNaN(parseInt(quoteId))) {
      throwServer(400, 'Invalid quote ID')
    }
    
    const body = await readValidatedBody(event, moderateQuoteSchema.parse)
    
    const quote = await db.select()
      .from(schema.quotes)
      .where(and(
        eq(schema.quotes.id, parseInt(quoteId)),
        eq(schema.quotes.status, 'pending')
      ))
      .get()

    if (!quote) throwServer(404, 'Quote not found or not pending moderation')
    const proposalReview = body.action === 'approve'
      ? await buildQuoteProposalPublicationReview(parseInt(quoteId), user.id, body.review_checks)
      : null
    if (proposalReview) {
      await assertQuoteProposalModeratorSeparation(parseInt(quoteId), user.id)
      await assertQuoteProposalPublicationReady(parseInt(quoteId))
    }
    
    // Update quote status
    const newStatus = body.action === 'approve' ? 'approved' : 'rejected'
    
    await runWebEditorialAuditedBatch(event, user.id, [
      ...(proposalReview ? [db.insert(schema.quoteProposalPublicationReviews).values(proposalReview)] : []),
      db.update(schema.quotes)
      .set({
        status: newStatus,
        moderatorId: user.id,
        moderatedAt: new Date(),
        rejectionReason: body.action === 'reject' ? (body.rejection_reason || '').trim() : null,
        updatedAt: new Date()
      })
      .where(eq(schema.quotes.id, parseInt(quoteId)))
      ])

    await logActivity(event, { type: 'quote_moderated', userId: user.id, targetId: parseInt(quoteId), targetType: 'quote', metadata: { new_status: newStatus, previous_status: 'pending', action: body.action, rejection_reason: body.rejection_reason, review_checks: body.review_checks ?? null, name: quote.name } })

    let autoTagResult: { matchedTagNames: string[], attachedCount: number } | null = null
    if (body.action === 'approve') {
      autoTagResult = await autoTagQuoteById(
        quote!.id,
        quote!.name,
        quote!.language || undefined
      )
    }
    
    // Get updated quote with full details
    const updatedQuote = await db.get<CreatedQuoteResult>(sql`
      SELECT 
        q.*,
        qa.author_id,
        qa.reference_id,
        a.name as author_name,
        a.is_fictional as author_is_fictional,
        a.image_url as author_image_url,
        r.name as reference_name,
        r.primary_type as reference_type,
        u.name as user_name,
        u.email as user_email,
        u.avatar_url as user_avatar,
        m.name as moderator_name,
        GROUP_CONCAT(t.name) as tag_names,
        GROUP_CONCAT(t.color) as tag_colors
      FROM quotes q
      LEFT JOIN quote_attributions qa ON qa.quote_id = q.id AND qa.is_primary = 1
      LEFT JOIN authors a ON qa.author_id = a.id
      LEFT JOIN quote_references r ON qa.reference_id = r.id
      LEFT JOIN users u ON q.user_id = u.id
      LEFT JOIN users m ON q.moderator_id = m.id
      LEFT JOIN quote_tags qt ON q.id = qt.quote_id
      LEFT JOIN tags t ON qt.tag_id = t.id
      WHERE q.id = ${parseInt(quoteId!)}
      GROUP BY q.id
    `)

    if (!updatedQuote) {
      throwServer(500, 'Failed to fetch updated quote')
    }
    
    // Process tags
    const processedQuote = {
      ...updatedQuote,
      tags: parseTags(updatedQuote.tag_names, updatedQuote.tag_colors)
    }
    
    return {
      success: true,
      data: {
        quote: processedQuote,
        autoTagging: autoTagResult
      },
      message: `Quote ${body.action === 'approve' ? 'approved' : 'rejected'} successfully`
    }
  } catch (error: any) {
    if ((error as any).statusCode) {
      throw error
    }
    
    console.error('Quote moderation error:', error)
    throwServer(500, 'Failed to moderate quote')
  }
})
