import { eq } from 'drizzle-orm'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { createTestDb, seedAuthor, seedUser } from './test-db'
import type { TestDb } from './test-db'
import { getQuoteProposalReviewPreview } from '../../../app/utils/quote-proposal-review'

let testDb: TestDb
let createRoute: (event: any) => Promise<any>
let decisionRoute: (event: any) => Promise<any>
let applyRoute: (event: any) => Promise<any>
let listRoute: (event: any) => Promise<any>
let withdrawRoute: (event: any) => Promise<any>
let attributionUpdateRoute: (event: any) => Promise<any>
let apiAttributionUpdateRoute: (event: any) => Promise<any>
let bulkModerateRoute: (event: any) => Promise<any>
let assertModeratorSeparation: (quoteId: number, moderatorId: number) => Promise<void>
let assertPublicationReady: (quoteId: number) => Promise<void>

vi.mock('hub:db', async () => ({ get db() { return testDb.db }, schema: await import('../../db/schema') }))

beforeAll(async () => {
  vi.stubGlobal('defineEventHandler', (handler: (event: any) => unknown) => handler)
  vi.stubGlobal('defineRouteMeta', () => {})
  vi.stubGlobal('readBody', async (event: any) => event.body)
  vi.stubGlobal('readValidatedBody', async (event: any, parse: (body: unknown) => unknown) => parse(event.body))
  vi.stubGlobal('getQuery', (event: any) => event.query ?? {})
  vi.stubGlobal('setResponseStatus', (event: any, status: number) => { event.statusCode = status })
  vi.stubGlobal('getRouterParam', (event: any, key: string) => event.params?.[key])
  vi.stubGlobal('getHeader', (event: any, name: string) => event.node?.req?.headers?.[name.toLowerCase()])
  vi.stubGlobal('requireModerator', async (event: any) => ({ user: event.moderator }))
  vi.stubGlobal('requireAuth', async (event: any) => ({ user: event.user }))
  vi.stubGlobal('throwServer', (statusCode: number, message: string) => { throw Object.assign(new Error(message), { statusCode }) })
  createRoute = (await import('../../api/v1/quote-proposals/index.post')).default as any
  decisionRoute = (await import('../../api/admin/quote-proposals/[id]/decision.post')).default as any
  applyRoute = (await import('../../api/v1/quote-proposals/[id]/apply.post')).default as any
  listRoute = (await import('../../api/admin/quote-proposals.get')).default as any
  withdrawRoute = (await import('../../api/quotes/[id]/withdraw.post')).default as any
  attributionUpdateRoute = (await import('../../api/admin/quotes/[id]/attributions/[aid].put')).default as any
  apiAttributionUpdateRoute = (await import('../../api/v1/quotes/[id]/attributions/[aid].put')).default as any
  bulkModerateRoute = (await import('../../api/admin/quotes/bulk-moderate.post')).default as any
  assertModeratorSeparation = (await import('../quote-proposal-moderation')).assertQuoteProposalModeratorSeparation
  assertPublicationReady = (await import('../quote-proposal-moderation')).assertQuoteProposalPublicationReady
})

afterAll(() => vi.unstubAllGlobals())
beforeEach(() => { testDb = createTestDb() })

function apiEvent(userId: number, permissions: string[], body?: unknown) {
  return {
    body,
    context: { source: 'api_v1', api: { id: userId + 10, userId, userName: `User ${userId}`, name: 'Agent key', keyPrefix: 'vbt_agent', permissions } },
    params: {}, node: { req: { headers: {} } },
  }
}

describe('agent quote proposal workflow', () => {
  it('creates an immutable proposal, requires a different reviewer, then applies atomically as pending', async () => {
    await seedUser(testDb.db, { id: 1, email: 'proposer@test.cc', name: 'Proposer' })
    await seedUser(testDb.db, { id: 2, email: 'reviewer@test.cc', name: 'Reviewer', role: 'moderator' })
    await seedUser(testDb.db, { id: 3, email: 'applier@test.cc', name: 'Applier' })
    await seedUser(testDb.db, { id: 4, email: 'publisher@test.cc', name: 'Publisher', role: 'moderator' })
    await seedAuthor(testDb.db, { id: 1, name: 'A. Writer' })

    const body = {
      name: 'A carefully sourced quotation.',
      language: 'en',
      context: 'The surrounding passage explains the claim.',
      attributions: [{ author_id: 1, reference_id: null, is_primary: true, status: 'unverified' }],
      sources: [
        { source_type: 'primary', source_medium: 'book', source_url: 'https://example.test/edition', label: 'Edition 2', locator_status: 'unknown' },
        { source_type: 'primary', source_medium: 'book', source_url: 'https://example.test/second-edition', label: 'Second edition', locator_type: 'page', locator_value: '12', locator_status: 'located' },
      ],
    }
    const proposalEvent = apiEvent(1, ['propose:quotes'], body)
    const proposed = await createRoute(proposalEvent)
    expect(proposalEvent.statusCode).toBe(201)
    expect(proposed.data.version).toBe(1)
    expect(proposed.data.payload.source_locators).toEqual([
      { status: 'unknown', reason: null, role: 'witness' },
      { status: 'located', reason: null, role: 'witness' },
    ])
    const listing = await listRoute({ query: {}, moderator: { id: 2, role: 'moderator' } })
    expect(listing.data[0].payload).toMatchObject({ name: body.name, language: 'en', context: body.context })
    expect(listing.data[0].payload.quote).toBeUndefined()
    expect(listing.data[0].payload.sources[0]).toMatchObject({ source_url: body.sources[0].source_url })
    expect(getQuoteProposalReviewPreview(listing.data[0])).toMatchObject({ name: body.name, language: 'en', context: body.context })

    const selfReview = { ...apiEvent(1, []), params: { id: String(proposed.data.id) }, moderator: { id: 1, role: 'moderator' }, body: { decision: 'approved', review_checks: { witness: true, text: true, context: true, attribution: true, translation: true } } }
    await expect(decisionRoute(selfReview)).rejects.toThrow('cannot approve their own proposal')
    const missingChecks = { ...selfReview, moderator: { id: 2, role: 'moderator' }, body: { decision: 'approved' } }
    await expect(decisionRoute(missingChecks)).rejects.toThrow('requires confirming the witness')
    const approval = await decisionRoute({ ...selfReview, moderator: { id: 2, role: 'moderator' } })
    expect(approval.data.expires_at.getTime() - approval.data.decided_at.getTime()).toBe(72 * 60 * 60 * 1000)

    const applyEvent = apiEvent(3, ['apply:quote-proposals'])
    applyEvent.params.id = String(proposed.data.id)
    const concurrentApplications = await Promise.all([applyRoute(applyEvent), applyRoute(applyEvent)])
    const applied = concurrentApplications.find(result => result.result === 'applied') ?? concurrentApplications[0]
    expect(concurrentApplications.map(result => result.quote_id)).toEqual([applied.quote_id, applied.quote_id])
    expect(applied).toMatchObject({ success: true, result: 'applied', status: 'pending' })
    const quote = await testDb.db.select().from(testDb.schema.quotes).where(eq(testDb.schema.quotes.id, applied.quote_id)).get()
    expect(quote).toMatchObject({ name: body.name, status: 'pending', userId: 1 })
    const sources = await testDb.db.select().from(testDb.schema.quoteSources).where(eq(testDb.schema.quoteSources.quoteId, applied.quote_id)).orderBy(testDb.schema.quoteSources.id).all()
    const source = sources[0]
    expect(source).toMatchObject({ locatorType: null, locatorValue: null, verificationStatus: 'unverified' })
    expect(sources[1]).toMatchObject({ locatorType: 'page', locatorValue: '12', verificationStatus: 'unverified' })

    const proposal = await testDb.db.select().from(testDb.schema.quoteProposals).where(eq(testDb.schema.quoteProposals.id, proposed.data.id)).get()
    expect(proposal?.appliedQuoteId).toBe(applied.quote_id)
    await expect(createRoute(apiEvent(1, ['propose:quotes'], { ...body, previous_proposal_id: proposed.data.id }))).rejects.toThrow('cannot be revised')
    await expect(assertModeratorSeparation(applied.quote_id, 2)).rejects.toThrow('different moderator')
    await expect(assertModeratorSeparation(applied.quote_id, 3)).resolves.toBeUndefined()
    expect(proposal?.payload).toContain(body.context)
    const occurrence = await testDb.db.select().from(testDb.schema.quoteOccurrences).where(eq(testDb.schema.quoteOccurrences.quoteId, applied.quote_id)).get()
    expect(occurrence?.context).toBe(body.context)
    const currentListing = await listRoute({ query: {}, moderator: { id: 2, role: 'moderator' } })
    expect(currentListing.data[0].currentContext).toBe(body.context)
    await expect(withdrawRoute({ params: { id: String(applied.quote_id) }, user: { id: 1 }, node: { req: { headers: {} } } })).rejects.toMatchObject({ statusCode: 409 })
    await expect(testDb.db.update(testDb.schema.quotes).set({ status: 'draft' }).where(eq(testDb.schema.quotes.id, applied.quote_id))).rejects.toThrow()
    await expect(testDb.db.update(testDb.schema.quoteSources).set({ sourceUrl: 'https://changed.example/witness' }).where(eq(testDb.schema.quoteSources.quoteId, applied.quote_id))).rejects.toThrow()
    await expect(testDb.db.update(testDb.schema.quoteAttributions).set({ authorId: null }).where(eq(testDb.schema.quoteAttributions.quoteId, applied.quote_id))).rejects.toThrow()
    await expect(testDb.db.update(testDb.schema.quoteSources).set({ locatorType: 'page', locatorValue: '99' }).where(eq(testDb.schema.quoteSources.id, sources[1]!.id))).rejects.toThrow()
    await expect(testDb.db.update(testDb.schema.quoteOccurrences).set({ context: 'Altered context' }).where(eq(testDb.schema.quoteOccurrences.quoteId, applied.quote_id))).rejects.toThrow()
    await expect(testDb.db.delete(testDb.schema.quoteOccurrences).where(eq(testDb.schema.quoteOccurrences.quoteId, applied.quote_id))).rejects.toThrow()
    const retry = await applyRoute(applyEvent)
    expect(retry).toMatchObject({ result: 'already_applied', quote_id: applied.quote_id })
    expect(await testDb.db.select().from(testDb.schema.quotes).all()).toHaveLength(1)

    await expect(assertPublicationReady(applied.quote_id)).rejects.toThrow('verify every proposed source')
    await testDb.db.update(testDb.schema.quoteSources).set({ verificationStatus: 'manually_verified' }).where(eq(testDb.schema.quoteSources.quoteId, applied.quote_id))
    const primaryAttribution = await testDb.db.select().from(testDb.schema.quoteAttributions).where(eq(testDb.schema.quoteAttributions.quoteId, applied.quote_id)).get()
    await attributionUpdateRoute({
      params: { id: String(applied.quote_id), aid: String(primaryAttribution!.id) },
      moderator: { id: 2, role: 'moderator' },
      body: { author_id: 1, status: 'manually_verified', is_primary: true },
      node: { req: { headers: {} } },
    })
    expect((await testDb.db.select().from(testDb.schema.quoteAttributions).where(eq(testDb.schema.quoteAttributions.id, primaryAttribution!.id)).get())?.isPrimary).toBe(true)
    const apiAttributionEvent = apiEvent(2, ['write:attributions'], { author_id: 1, status: 'externally_verified', is_primary: true })
    apiAttributionEvent.context.api.userRole = 'moderator'
    apiAttributionEvent.params = { id: String(applied.quote_id), aid: String(primaryAttribution!.id) }
    await apiAttributionUpdateRoute(apiAttributionEvent)
    expect((await testDb.db.select().from(testDb.schema.quoteAttributions).where(eq(testDb.schema.quoteAttributions.id, primaryAttribution!.id)).get())).toMatchObject({ isPrimary: true, status: 'externally_verified' })
    await expect(assertPublicationReady(applied.quote_id)).rejects.toThrow('Resolve unknown locators')
    await testDb.db.update(testDb.schema.quoteSources).set({ locatorType: 'page', locatorValue: '18' }).where(eq(testDb.schema.quoteSources.id, source!.id))
    await expect(assertPublicationReady(applied.quote_id)).resolves.toBeUndefined()
    await expect(testDb.db.update(testDb.schema.quotes).set({ name: 'Altered approved wording' }).where(eq(testDb.schema.quotes.id, applied.quote_id))).rejects.toThrow()
    const checks = { witness: true, text: true, context: true, attribution: true, translation: true }
    await expect(testDb.db.update(testDb.schema.quotes).set({ status: 'approved', moderatorId: 4 }).where(eq(testDb.schema.quotes.id, applied.quote_id))).rejects.toThrow()
    await testDb.db.insert(testDb.schema.quotes).values({ id: 20, name: 'Ordinary pending quotation.', language: 'en', status: 'pending', userId: 1 })
    const bulkEvent = {
      moderator: { id: 4, role: 'moderator' },
      body: { quote_ids: [String(applied.quote_id), '20'], action: 'approve', review_checks: {} },
      context: { source: 'admin_ui' },
      node: { req: { headers: {} } },
    }
    await expect(bulkModerateRoute(bulkEvent)).rejects.toThrow('explicit final checks')
    expect((await testDb.db.select().from(testDb.schema.quotes).all()).filter(item => item.status === 'pending')).toHaveLength(2)
    const bulkResult = await bulkModerateRoute({
      moderator: { id: 4, role: 'moderator' },
      body: { quote_ids: [String(applied.quote_id), '20'], action: 'approve', review_checks: checks },
      context: { source: 'admin_ui' },
      node: { req: { headers: {} } },
    })
    expect(bulkResult.data.processed_count).toBe(2)
    expect((await testDb.db.select().from(testDb.schema.quotes).all()).filter(item => item.status === 'approved')).toHaveLength(2)
    expect(await testDb.db.select().from(testDb.schema.quoteProposalPublicationReviews).all()).toHaveLength(1)
  })

  it('requires an explained non-applicable locator', async () => {
    await seedUser(testDb.db, { id: 1, email: 'locator@test.cc' })
    await seedAuthor(testDb.db, { id: 1 })
    await expect(createRoute(apiEvent(1, ['propose:quotes'], {
      name: 'A quotation.', attributions: [{ author_id: 1, is_primary: true }],
      sources: [{ source_url: 'https://example.test/source', locator_status: 'not_applicable' }],
    }))).rejects.toThrow('needs a reason when its locator is not applicable')
  })

  it('lets a moderator revoke an active approval and serializes revocation against application', async () => {
    await seedUser(testDb.db, { id: 1, email: 'revoke-proposer@test.cc' })
    await seedUser(testDb.db, { id: 2, email: 'revoke-reviewer@test.cc', role: 'moderator' })
    await seedUser(testDb.db, { id: 3, email: 'revoke-applier@test.cc' })
    await seedUser(testDb.db, { id: 4, email: 'revoke-final-reviewer@test.cc', role: 'moderator' })
    await seedAuthor(testDb.db, { id: 1 })
    const body = {
      name: 'A quotation with a revocable approval.',
      language: 'en',
      attributions: [{ author_id: 1, is_primary: true }],
      sources: [{ source_url: 'https://example.test/revocation', locator_status: 'unknown' }],
    }
    const checks = { witness: true, text: true, context: true, attribution: true, translation: true }
    const revokeProposal = await createRoute(apiEvent(1, ['propose:quotes'], body))
    const revokeDecision = { ...apiEvent(1, []), params: { id: String(revokeProposal.data.id) }, moderator: { id: 2, role: 'moderator' }, body: { decision: 'approved', review_checks: checks } }
    await decisionRoute(revokeDecision)
    const rejection = await decisionRoute({ ...revokeDecision, moderator: { id: 4, role: 'moderator' }, body: { decision: 'rejected', reason: 'The witness does not support the wording.' } })
    expect(rejection.data).toMatchObject({ decision: 'rejected', reason: 'The witness does not support the wording.', expires_at: null })
    const decisions = await testDb.db.select().from(testDb.schema.quoteProposalDecisions).where(eq(testDb.schema.quoteProposalDecisions.proposalId, revokeProposal.data.id)).all()
    expect(decisions.map(item => item.decision)).toEqual(['approved', 'rejected'])
    expect(decisions[1]).toMatchObject({ decidedBy: 4, reason: 'The witness does not support the wording.' })
    expect(decisions[1]?.decidedAt).toBeInstanceOf(Date)
    const revokeApplyEvent = apiEvent(3, ['apply:quote-proposals'])
    revokeApplyEvent.params.id = String(revokeProposal.data.id)
    await expect(applyRoute(revokeApplyEvent)).rejects.toThrow('proposal state changed before application')
    expect(await testDb.db.select().from(testDb.schema.quotes).all()).toHaveLength(0)

    const raceProposal = await createRoute(apiEvent(1, ['propose:quotes'], { ...body, name: 'A quotation with a concurrent decision.' }))
    const raceDecision = { ...revokeDecision, params: { id: String(raceProposal.data.id) } }
    await decisionRoute(raceDecision)
    const raceApplyEvent = apiEvent(3, ['apply:quote-proposals'])
    raceApplyEvent.params.id = String(raceProposal.data.id)
    const raceResults = await Promise.allSettled([
      applyRoute(raceApplyEvent),
      decisionRoute({ ...raceDecision, moderator: { id: 4, role: 'moderator' }, body: { decision: 'rejected', reason: 'A concurrent source check failed.' } }),
    ])
    const racedProposal = await testDb.db.select().from(testDb.schema.quoteProposals).where(eq(testDb.schema.quoteProposals.id, raceProposal.data.id)).get()
    const racedDecisions = await testDb.db.select().from(testDb.schema.quoteProposalDecisions).where(eq(testDb.schema.quoteProposalDecisions.proposalId, raceProposal.data.id)).all()
    if (racedProposal?.appliedAt) {
      expect(racedDecisions.map(item => item.decision)).toEqual(['approved'])
      expect(raceResults.some(result => result.status === 'fulfilled' && (result.value as any).result === 'applied')).toBe(true)
    } else {
      expect(racedDecisions.map(item => item.decision)).toEqual(['approved', 'rejected'])
      expect(raceResults.some(result => result.status === 'fulfilled' && (result.value as any).data?.decision === 'rejected')).toBe(true)
      expect(await testDb.db.select().from(testDb.schema.quotes).all()).toHaveLength(0)
    }
  })

  it('rolls back application when a dependent record fails inside the audited batch', async () => {
    await seedUser(testDb.db, { id: 1, email: 'rollback-proposer@test.cc' })
    await seedUser(testDb.db, { id: 2, email: 'rollback-reviewer@test.cc', role: 'moderator' })
    await seedUser(testDb.db, { id: 3, email: 'rollback-applier@test.cc' })
    await seedAuthor(testDb.db, { id: 1 })
    await testDb.db.insert(testDb.schema.tags).values({ id: 9999, name: 'temporary-rollback-tag', color: '#000000' })
    const proposed = await createRoute(apiEvent(1, ['propose:quotes'], {
      name: 'A quotation whose application must roll back.',
      language: 'en',
      attributions: [{ author_id: 1, is_primary: true }],
      sources: [{ source_url: 'https://example.test/rollback', locator_status: 'unknown' }],
      tags: [9999],
    }))
    const checks = { witness: true, text: true, context: true, attribution: true, translation: true }
    await decisionRoute({ ...apiEvent(1, []), params: { id: String(proposed.data.id) }, moderator: { id: 2, role: 'moderator' }, body: { decision: 'approved', review_checks: checks } })
    const applyEvent = apiEvent(3, ['apply:quote-proposals'])
    applyEvent.params.id = String(proposed.data.id)
    await testDb.db.delete(testDb.schema.tags).where(eq(testDb.schema.tags.id, 9999))
    await expect(applyRoute(applyEvent)).rejects.toThrow()
    expect(await testDb.db.select().from(testDb.schema.quotes).all()).toHaveLength(0)
    expect(await testDb.db.select().from(testDb.schema.quoteCreationRequests).all()).toHaveLength(0)
    const unchangedProposal = await testDb.db.select().from(testDb.schema.quoteProposals).where(eq(testDb.schema.quoteProposals.id, proposed.data.id)).get()
    expect(unchangedProposal?.appliedAt).toBeNull()
    expect(unchangedProposal?.appliedQuoteId).toBeNull()
  })

  it('requires an explicit language and rejects expired or finally rejected approvals', async () => {
    await seedUser(testDb.db, { id: 1, email: 'expiry-proposer@test.cc' })
    await seedUser(testDb.db, { id: 2, email: 'expiry-reviewer@test.cc', role: 'moderator' })
    await seedUser(testDb.db, { id: 3, email: 'expiry-applier@test.cc' })
    await seedAuthor(testDb.db, { id: 1 })
    const body = { name: 'A reviewed quotation.', attributions: [{ author_id: 1, is_primary: true }], sources: [{ source_url: 'https://example.test/witness', locator_status: 'unknown' }] }
    await expect(createRoute(apiEvent(1, ['propose:quotes'], body))).rejects.toThrow('language must be specified')
    const checks = { witness: true, text: true, context: true, attribution: true, translation: true }
    const expired = await createRoute(apiEvent(1, ['propose:quotes'], { ...body, language: 'en' }))
    await decisionRoute({ ...apiEvent(1, []), params: { id: String(expired.data.id) }, moderator: { id: 2, role: 'moderator' }, body: { decision: 'approved', review_checks: checks } })
    const now = Date.now()
    vi.setSystemTime(new Date(now + 73 * 60 * 60 * 1000))
    const expiredApply = apiEvent(3, ['apply:quote-proposals'])
    expiredApply.params.id = String(expired.data.id)
    await expect(applyRoute(expiredApply)).rejects.toThrow('current human approval is required')
    vi.setSystemTime(new Date(now))

    const rejected = await createRoute(apiEvent(1, ['propose:quotes'], { ...body, language: 'en', name: 'A separately rejected quotation.' }))
    const rejectEvent = { ...apiEvent(1, []), params: { id: String(rejected.data.id) }, moderator: { id: 2, role: 'moderator' }, body: { decision: 'rejected', reason: 'Source does not support this wording.' } }
    await decisionRoute(rejectEvent)
    await expect(decisionRoute({ ...rejectEvent, body: { decision: 'approved', review_checks: checks } })).rejects.toThrow('Rejected proposals cannot be decided again')
  })

  it('requires separate original and translated witnesses when a translation is indicated', async () => {
    await seedUser(testDb.db, { id: 1, email: 'translation@test.cc' })
    await seedAuthor(testDb.db, { id: 1 })
    await expect(createRoute(apiEvent(1, ['propose:quotes'], {
      name: 'A translated quotation.', language: 'en', attributions: [{ author_id: 1, is_primary: true }],
      sources: [{ source_url: 'https://example.test/translation', translator_name: 'Translator', locator_status: 'unknown' }],
    }))).rejects.toThrow('separate original and translation witnesses')
  })

  it('only allows the latest proposal version to receive approval', async () => {
    await seedUser(testDb.db, { id: 1, email: 'version-proposer@test.cc' })
    await seedUser(testDb.db, { id: 2, email: 'version-reviewer@test.cc', role: 'moderator' })
    await seedAuthor(testDb.db, { id: 1 })
    const body = {
      name: 'A versioned quotation.', language: 'en', attributions: [{ author_id: 1, is_primary: true }],
      sources: [{ source_url: 'https://example.test/edition', locator_status: 'unknown' }],
    }
    const first = await createRoute(apiEvent(1, ['propose:quotes'], body))
    const second = await createRoute(apiEvent(1, ['propose:quotes'], { ...body, previous_proposal_id: first.data.id }))
    expect(second.data.version).toBe(2)
    await expect(decisionRoute({
      ...apiEvent(1, []), params: { id: String(first.data.id) }, moderator: { id: 2, role: 'moderator' },
      body: { decision: 'approved', review_checks: { witness: true, text: true, context: true, attribution: true, translation: true } },
    })).rejects.toThrow('Only the latest proposal version in its chain can be approved')
  })

  it('keeps unrelated proposals in independent version chains', async () => {
    await seedUser(testDb.db, { id: 1, email: 'chain-proposer@test.cc' })
    await seedAuthor(testDb.db, { id: 1 })
    const body = { name: 'An independent quotation.', language: 'en', attributions: [{ author_id: 1, is_primary: true }], sources: [{ source_url: 'https://example.test/witness', locator_status: 'unknown' }] }
    const first = await createRoute(apiEvent(1, ['propose:quotes'], body))
    const second = await createRoute(apiEvent(1, ['propose:quotes'], { ...body, name: 'Another independent quotation.' }))
    expect(first.data.version).toBe(1)
    expect(second.data.version).toBe(1)
    expect(first.data.chain_id).not.toBe(second.data.chain_id)
    const newestPage = await listRoute({ query: { limit: '1' }, moderator: { id: 2, role: 'moderator' } })
    expect(newestPage.data).toHaveLength(1)
    expect(newestPage.next_before_id).toBe(second.data.id)
    const olderPage = await listRoute({ query: { limit: '1', before_id: newestPage.next_before_id }, moderator: { id: 2, role: 'moderator' } })
    expect(olderPage.data[0].id).toBe(first.data.id)
  })
})
