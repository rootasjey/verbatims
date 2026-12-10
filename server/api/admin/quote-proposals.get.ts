import { asc, desc, inArray, lt } from 'drizzle-orm'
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
  const chainIds = [...new Set(proposals.map(proposal => proposal.chainId))]
  const decisions = ids.length ? await db.select().from(schema.quoteProposalDecisions).where(inArray(schema.quoteProposalDecisions.proposalId, ids)).all() : []
  const chainVersions = chainIds.length ? await db.select({ id: schema.quoteProposals.id, chainId: schema.quoteProposals.chainId, version: schema.quoteProposals.version }).from(schema.quoteProposals).where(inArray(schema.quoteProposals.chainId, chainIds)).all() : []
  const latestByChain = new Map<string, number>()
  for (const proposal of chainVersions) {
    const currentId = latestByChain.get(proposal.chainId)
    const current = chainVersions.find(item => item.id === currentId)
    if (!current || proposal.version > current.version || (proposal.version === current.version && proposal.id > current.id)) latestByChain.set(proposal.chainId, proposal.id)
  }
  const authorIds = [...new Set(proposals.flatMap(proposal => (JSON.parse(proposal.payload).attributions ?? []).map((item: any) => item.author_id).filter((id: unknown): id is number => typeof id === 'number' && Number.isSafeInteger(id))))]
  const referenceIds = [...new Set(proposals.flatMap(proposal => (JSON.parse(proposal.payload).attributions ?? []).map((item: any) => item.reference_id).filter((id: unknown): id is number => typeof id === 'number' && Number.isSafeInteger(id))))]
  const authors = authorIds.length ? await db.select({ id: schema.authors.id, name: schema.authors.name }).from(schema.authors).where(inArray(schema.authors.id, authorIds)).all() : []
  const references = referenceIds.length ? await db.select({ id: schema.quoteReferences.id, name: schema.quoteReferences.name }).from(schema.quoteReferences).where(inArray(schema.quoteReferences.id, referenceIds)).all() : []
  const appliedQuoteIds = proposals.map(proposal => proposal.appliedQuoteId).filter((id): id is number => id !== null)
  const appliedQuotes = appliedQuoteIds.length ? await db.select({ id: schema.quotes.id, status: schema.quotes.status }).from(schema.quotes).where(inArray(schema.quotes.id, appliedQuoteIds)).all() : []
  const appliedSources = appliedQuoteIds.length ? await db.select().from(schema.quoteSources).where(inArray(schema.quoteSources.quoteId, appliedQuoteIds)).orderBy(asc(schema.quoteSources.id)).all() : []
  const appliedAttributions = appliedQuoteIds.length ? await db.select().from(schema.quoteAttributions).where(inArray(schema.quoteAttributions.quoteId, appliedQuoteIds)).orderBy(asc(schema.quoteAttributions.id)).all() : []
  const appliedOccurrences = appliedQuoteIds.length ? await db.select().from(schema.quoteOccurrences).where(inArray(schema.quoteOccurrences.quoteId, appliedQuoteIds)).orderBy(asc(schema.quoteOccurrences.id)).all() : []
  return {
    success: true,
    data: proposals.map(proposal => ({
      ...proposal,
      payload: JSON.parse(proposal.payload),
      isLatest: latestByChain.get(proposal.chainId) === proposal.id,
      appliedQuoteStatus: appliedQuotes.find(quote => quote.id === proposal.appliedQuoteId)?.status ?? null,
      currentSources: appliedSources.filter(source => source.quoteId === proposal.appliedQuoteId),
      currentContext: appliedOccurrences.find(occurrence => occurrence.quoteId === proposal.appliedQuoteId)?.context ?? null,
      currentAttributions: appliedAttributions.filter(attribution => attribution.quoteId === proposal.appliedQuoteId).map(item => ({
        ...item,
        authorName: authors.find(author => author.id === item.authorId)?.name ?? null,
        referenceName: references.find(reference => reference.id === item.referenceId)?.name ?? null,
      })),
      attributions: (JSON.parse(proposal.payload).attributions ?? []).map((item: any) => ({
        ...item,
        author_name: authors.find(author => author.id === item.author_id)?.name ?? null,
        reference_name: references.find(reference => reference.id === item.reference_id)?.name ?? null,
      })),
      decisions: decisions.filter(decision => decision.proposalId === proposal.id).sort((a, b) => a.id - b.id),
    })),
    next_before_id: hasMore ? proposals.at(-1)?.id ?? null : null,
  }
})
