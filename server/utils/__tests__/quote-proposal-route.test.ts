import { eq } from 'drizzle-orm'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { createTestDb, seedAuthor, seedUser } from './test-db'
import type { TestDb } from './test-db'

let testDb: TestDb
let createRoute: (event: any) => Promise<any>
let decisionRoute: (event: any) => Promise<any>
let applyRoute: (event: any) => Promise<any>
let assertModeratorSeparation: (quoteId: number, moderatorId: number) => Promise<void>

vi.mock('hub:db', async () => ({ get db() { return testDb.db }, schema: await import('../../db/schema') }))

beforeAll(async () => {
  vi.stubGlobal('defineEventHandler', (handler: (event: any) => unknown) => handler)
  vi.stubGlobal('readBody', async (event: any) => event.body)
  vi.stubGlobal('setResponseStatus', (event: any, status: number) => { event.statusCode = status })
  vi.stubGlobal('getRouterParam', (event: any, key: string) => event.params?.[key])
  vi.stubGlobal('getHeader', (event: any, name: string) => event.node?.req?.headers?.[name.toLowerCase()])
  vi.stubGlobal('requireModerator', async (event: any) => ({ user: event.moderator }))
  vi.stubGlobal('throwServer', (statusCode: number, message: string) => { throw Object.assign(new Error(message), { statusCode }) })
  createRoute = (await import('../../api/v1/quote-proposals/index.post')).default as any
  decisionRoute = (await import('../../api/admin/quote-proposals/[id]/decision.post')).default as any
  applyRoute = (await import('../../api/v1/quote-proposals/[id]/apply.post')).default as any
  assertModeratorSeparation = (await import('../quote-proposal-moderation')).assertQuoteProposalModeratorSeparation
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
    await seedAuthor(testDb.db, { id: 1, name: 'A. Writer' })

    const body = {
      name: 'A carefully sourced quotation.',
      language: 'en',
      attributions: [{ author_id: 1, reference_id: null, is_primary: true, status: 'unverified' }],
      sources: [{ source_type: 'primary', source_medium: 'book', source_url: 'https://example.test/edition', label: 'Edition 2', locator_type: 'page', locator_value: '18', locator_status: 'located' }],
    }
    const proposalEvent = apiEvent(1, ['propose:quotes'], body)
    const proposed = await createRoute(proposalEvent)
    expect(proposalEvent.statusCode).toBe(201)
    expect(proposed.data.version).toBe(1)
    expect(proposed.data.payload.source_locators).toEqual([{ status: 'located', reason: null, role: 'witness' }])

    const selfReview = { ...apiEvent(1, []), params: { id: String(proposed.data.id) }, moderator: { id: 1, role: 'moderator' }, body: { decision: 'approved', review_checks: { witness: true, text: true, context: true, attribution: true, translation: true } } }
    await expect(decisionRoute(selfReview)).rejects.toThrow('cannot approve their own proposal')
    const missingChecks = { ...selfReview, moderator: { id: 2, role: 'moderator' }, body: { decision: 'approved' } }
    await expect(decisionRoute(missingChecks)).rejects.toThrow('requires confirming the witness')
    const approval = await decisionRoute({ ...selfReview, moderator: { id: 2, role: 'moderator' } })
    expect(approval.data.expires_at.getTime() - approval.data.decided_at.getTime()).toBe(72 * 60 * 60 * 1000)

    const applyEvent = apiEvent(3, ['apply:quote-proposals'])
    applyEvent.params.id = String(proposed.data.id)
    const applied = await applyRoute(applyEvent)
    expect(applied).toMatchObject({ success: true, result: 'applied', status: 'pending' })
    const quote = await testDb.db.select().from(testDb.schema.quotes).where(eq(testDb.schema.quotes.id, applied.quote_id)).get()
    expect(quote).toMatchObject({ name: body.name, status: 'pending', userId: 1 })
    const source = await testDb.db.select().from(testDb.schema.quoteSources).where(eq(testDb.schema.quoteSources.quoteId, applied.quote_id)).get()
    expect(source).toMatchObject({ locatorType: 'page', locatorValue: '18', verificationStatus: 'unverified' })

    const proposal = await testDb.db.select().from(testDb.schema.quoteProposals).where(eq(testDb.schema.quoteProposals.id, proposed.data.id)).get()
    expect(proposal?.appliedQuoteId).toBe(applied.quote_id)
    await expect(assertModeratorSeparation(applied.quote_id, 2)).rejects.toThrow('different moderator')
    await expect(assertModeratorSeparation(applied.quote_id, 3)).resolves.toBeUndefined()
    const retry = await applyRoute(applyEvent)
    expect(retry).toMatchObject({ result: 'already_applied', quote_id: applied.quote_id })
    expect(await testDb.db.select().from(testDb.schema.quotes).all()).toHaveLength(1)
  })

  it('requires an explained non-applicable locator', async () => {
    await seedUser(testDb.db, { id: 1, email: 'locator@test.cc' })
    await seedAuthor(testDb.db, { id: 1 })
    await expect(createRoute(apiEvent(1, ['propose:quotes'], {
      name: 'A quotation.', attributions: [{ author_id: 1, is_primary: true }],
      sources: [{ source_url: 'https://example.test/source', locator_status: 'not_applicable' }],
    }))).rejects.toThrow('needs a reason when its locator is not applicable')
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
      name: 'A versioned quotation.', attributions: [{ author_id: 1, is_primary: true }],
      sources: [{ source_url: 'https://example.test/edition', locator_status: 'unknown' }],
    }
    const first = await createRoute(apiEvent(1, ['propose:quotes'], body))
    const second = await createRoute(apiEvent(1, ['propose:quotes'], { ...body, previous_proposal_id: first.data.id }))
    expect(second.data.version).toBe(2)
    await expect(decisionRoute({
      ...apiEvent(1, []), params: { id: String(first.data.id) }, moderator: { id: 2, role: 'moderator' },
      body: { decision: 'approved', review_checks: { witness: true, text: true, context: true, attribution: true, translation: true } },
    })).rejects.toThrow('Only the latest proposal version can be approved')
  })
})
