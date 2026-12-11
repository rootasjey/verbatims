import { desc, eq, inArray } from 'drizzle-orm'
import { db, schema } from 'hub:db'
import { createV1QuoteSchema } from '~~/server/validation/schemas'
import { requireApiPermission } from '~~/server/utils/api-key'
import { hashQuoteCreationPayload } from '~~/server/utils/quote-creation'

export default defineEventHandler(async (event) => {
  const api = event.context.api
  requireApiPermission(api, 'propose:quotes')
  const input = await readBody<Record<string, unknown>>(event)
  const previousId = input?.previous_proposal_id == null ? null : Number(input.previous_proposal_id)
  if (previousId !== null && (!Number.isSafeInteger(previousId) || previousId < 1)) throwServer(400, 'Invalid previous_proposal_id')

  const sourcesInput = Array.isArray(input?.sources) ? input.sources : []
  if (!sourcesInput.length) throwServer(400, 'At least one source witness is required')
  const locatorEvidence = sourcesInput.map((source, index) => {
    if (!source || typeof source !== 'object') throwServer(400, `Invalid source at index ${index}`)
    const item = source as Record<string, unknown>
    const locatorStatus = item.locator_status
    const locatorReason = typeof item.locator_reason === 'string' ? item.locator_reason.trim() : ''
    const sourceRole = item.source_role ?? 'witness'
    if (!['located', 'unknown', 'not_applicable'].includes(String(locatorStatus))) throwServer(400, `Source ${index} needs an explicit locator_status`)
    if (!['witness', 'original', 'translation'].includes(String(sourceRole))) throwServer(400, `Source ${index} has an invalid source_role`)
    if (locatorStatus === 'not_applicable' && !locatorReason) throwServer(400, `Source ${index} needs a reason when its locator is not applicable`)
    if (locatorStatus === 'located' && (!item.locator_type || !item.locator_value)) throwServer(400, `Source ${index} needs a locator type and value`)
    if (locatorStatus !== 'located' && (item.locator_type || item.locator_value)) throwServer(400, `Source ${index} must omit locator fields unless its status is located`)
    return { status: locatorStatus, reason: locatorReason || null, role: sourceRole }
  })

  const contextInput = input.context
  if (contextInput !== undefined && (typeof contextInput !== 'string' || contextInput.trim().length > 5000)) {
    throwServer(400, 'Context must be text of at most 5000 characters')
  }
  const { previous_proposal_id: _previous, sources: _sources, context: _context, ...quoteInput } = input
  const payload = createV1QuoteSchema.parse({
    ...quoteInput,
    sources: sourcesInput.map((source) => {
      const { locator_status: _status, locator_reason: _reason, source_role: _role, ...fields } = source as Record<string, unknown>
      return fields
    }),
  })
  if (!payload.language) throwServer(400, 'Quote language must be specified and reviewed in the proposal')
  if (payload.new_author || payload.new_reference) throwServer(400, 'Quote proposals must reference existing authors and works')
  if (payload.attributions.some(attribution => attribution.status !== 'unverified')) {
    throwServer(400, 'Proposed attributions must remain unverified until editorial review')
  }
  for (const attribution of payload.attributions) {
    if (attribution.author_id != null && !await db.select({ id: schema.authors.id }).from(schema.authors).where(eq(schema.authors.id, attribution.author_id)).get()) throwServer(400, 'Invalid author_id')
    if (attribution.reference_id != null && !await db.select({ id: schema.quoteReferences.id }).from(schema.quoteReferences).where(eq(schema.quoteReferences.id, attribution.reference_id)).get()) throwServer(400, 'Invalid reference_id')
  }
  const referenceIds = [...new Set(payload.attributions.map(item => item.reference_id).filter((id): id is number => id != null))]
  const references = referenceIds.length
    ? await db.select({ id: schema.quoteReferences.id, originalLanguage: schema.quoteReferences.originalLanguage })
      .from(schema.quoteReferences).where(inArray(schema.quoteReferences.id, referenceIds)).all()
    : []
  const sourceRoles = new Set(locatorEvidence.map(item => item.role))
  const translationIndicated = (payload.sources ?? []).some(source => Boolean(source.translator_name))
    || references.some(reference => Boolean(reference.originalLanguage && payload.language && reference.originalLanguage !== payload.language))
  if (translationIndicated && (!sourceRoles.has('original') || !sourceRoles.has('translation'))) {
    throwServer(400, 'Translated quotations need separate original and translation witnesses')
  }
  const tagIds = [...new Set((payload.tags ?? []).map(Number).filter(Number.isSafeInteger))]
  if (payload.tags?.length) {
    if (tagIds.length !== payload.tags.length) throwServer(400, 'One or more tag IDs are invalid')
    const knownTags = await db.select({ id: schema.tags.id }).from(schema.tags).where(inArray(schema.tags.id, tagIds)).all()
    if (knownTags.length !== tagIds.length) throwServer(400, 'One or more tag IDs are invalid')
  }

  const previous = previousId === null
    ? undefined
    : await db.select().from(schema.quoteProposals).where(eq(schema.quoteProposals.id, previousId)).get()
  if (previousId !== null && !previous) throwServer(404, 'Previous proposal not found')
  if (previous?.appliedAt) throwServer(409, 'An applied proposal version cannot be revised')
  const chainId = previous?.chainId ?? crypto.randomUUID()
  const latest = await db.select().from(schema.quoteProposals).where(eq(schema.quoteProposals.chainId, chainId))
    .orderBy(desc(schema.quoteProposals.version), desc(schema.quoteProposals.id)).get()
  if ((!latest && previousId !== null) || (latest && previousId !== latest.id)) throwServer(409, 'A new proposal version must link to the latest proposal in its chain')
  const version = (latest?.version ?? 0) + 1
  const immutablePayload = { ...payload, context: typeof contextInput === 'string' ? contextInput.trim() || null : null, source_locators: locatorEvidence }
  const fingerprint = await hashQuoteCreationPayload({ chain_id: chainId, version, previous_proposal_id: previousId, payload: immutablePayload })

  let created: { id: number } | undefined
  try {
    [created] = await db.insert(schema.quoteProposals).values({
      chainId, version, previousProposalId: previousId, payload: JSON.stringify(immutablePayload), fingerprint, proposedBy: api.userId,
    }).returning({ id: schema.quoteProposals.id })
  } catch (error) {
    if (String((error as Error)?.message).includes('version chain is no longer current')) throwServer(409, 'A concurrent proposal changed the version chain; retry using its latest proposal')
    throw error
  }
  setResponseStatus(event, 201)
  return { success: true, data: { id: created!.id, chain_id: chainId, version, previous_proposal_id: previousId, payload: immutablePayload, fingerprint, proposed_by: api.userId } }
})
