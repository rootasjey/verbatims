import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { compileScript, compileTemplate, parse } from '@vue/compiler-sfc'
import { eq } from 'drizzle-orm'
import { drizzle as drizzleD1 } from 'drizzle-orm/d1'
import { createTestDb, createTestDbWithThemeProposalMigration, seedUser } from './test-db'
import { digestCanonical } from '../theme-proposal'
import type { TestDb } from './test-db'

let testDb: TestDb
let listAuditRoute: (event: any) => Promise<any>
let getAuditRoute: (event: any) => Promise<any>
let createProposalRoute: (event: any) => Promise<any>
let decideProposalRoute: (event: any) => Promise<any>
let applyProposalRoute: (event: any) => Promise<any>
let listThemeAuditRoute: (event: any) => Promise<any>
let listProposalsRoute: (event: any) => Promise<any>
let getProposalRoute: (event: any) => Promise<any>

vi.mock('hub:db', async () => ({
  get db() { return testDb.db },
  schema: await import('../../db/schema'),
}))

beforeAll(async () => {
  vi.stubGlobal('defineEventHandler', (handler: (event: any) => unknown) => handler)
  vi.stubGlobal('defineRouteMeta', () => {})
  vi.stubGlobal('readBody', async (event: any) => event.body)
  vi.stubGlobal('readValidatedBody', async (event: any, parse: (body: unknown) => unknown) => parse(event.body))
  vi.stubGlobal('setResponseStatus', (event: any, status: number) => { event.statusCode = status })
  vi.stubGlobal('getRouterParam', (event: any, key: string) => event.params?.[key])
  vi.stubGlobal('getQuery', (event: any) => event.query ?? {})
  vi.stubGlobal('getHeader', (event: any, name: string) => event.node?.req?.headers?.[name.toLowerCase()])
  vi.stubGlobal('requireModerator', async (event: any) => ({ user: event.context.user }))
  vi.stubGlobal('throwServer', (statusCode: number, message: string) => { throw Object.assign(new Error(message), { statusCode }) })

  listAuditRoute = (await import('../../api/v1/themes/audit/index.get')).default as any
  getAuditRoute = (await import('../../api/v1/themes/audit/[id].get')).default as any
  createProposalRoute = (await import('../../api/v1/themes/proposals/index.post')).default as any
  decideProposalRoute = (await import('../../api/admin/themes/proposals/[id]/decision.post')).default as any
  applyProposalRoute = (await import('../../api/v1/themes/proposals/[id]/apply.post')).default as any
  listThemeAuditRoute = (await import('../../api/admin/themes/audit.get')).default as any
  listProposalsRoute = (await import('../../api/admin/themes/proposals.get')).default as any
  getProposalRoute = (await import('../../api/admin/themes/proposals/[id].get')).default as any
})

afterAll(() => vi.unstubAllGlobals())

beforeEach(() => {
  testDb = createTestDb()
})

function apiEvent(userId: number, permissions: string[], body?: unknown, requestId: string | null = 'test-request-id') {
  return {
    body,
    context: { api: { id: 100 + userId, userId, userName: `User ${userId}`, name: 'Theme proposal test key',
      keyPrefix: 'vbt_test', permissions, userRole: 'user' } },
    params: {}, node: { req: { headers: requestId ? { 'x-request-id': requestId } : {} } },
  }
}

function moderatorEvent(userId: number, role: string, proposalId: number, body: unknown) {
  return { body, params: { id: String(proposalId) }, context: { user: { id: userId, role } }, node: { req: { headers: {} } } }
}

function proposalContent(name: string) {
  return {
    name, description: 'A reviewed description.', language: 'en',
    translations: [{ language: 'fr', name: 'Thème relu', description: null, home_copy: { editorialTitle: 'À la une' } }],
    filters: [{ type: 'keyword', value: 'courage', match_mode: 'any' }],
  }
}

function proposalBody(target: unknown, operation: 'create' | 'update', content: ReturnType<typeof proposalContent>) {
  return {
    operation, target, content, rationale: 'Editorial scope and evidence have been reviewed.',
    references: [{ title: 'Editorial brief', url: 'https://example.org/brief', locator: 'section 2' }],
    evidence: [{ claim: 'The theme fits the campaign.', url: 'https://example.org/source', locator: 'paragraph 3', excerpt: 'A sourced excerpt.' }],
  }
}

async function seedExpiredProposal(themeId: number, slug: string, status: 'pending' | 'approved', expiresAtOverride?: Date) {
  const expiresAt = expiresAtOverride ?? new Date(Date.now() - 60 * 1000)
  const createdAt = new Date(Math.min(Date.now() - 24 * 60 * 60 * 1000, expiresAt.getTime() - 24 * 60 * 60 * 1000))
  const payload = {
    schema_version: 1,
    operation: 'update',
    target: { theme_id: themeId, slug },
    base_snapshot: {},
    content: {},
    diff: {},
    rationale: 'Seeded expired proposal for lifecycle coverage.',
    references: [],
    evidence: [],
    supersedes_id: null,
    expires_at: expiresAt.toISOString(),
  }
  const digest = digestCanonical(payload)
  const [proposal] = await testDb.db.insert(testDb.schema.themeProposals).values({
    operation: 'update', themeId, slug, supersedesId: null, baseSnapshot: '{}', payload: JSON.stringify(payload), digest,
    proposedBy: 1, apiKeyId: 101, status: 'pending', createdAt, expiresAt,
  }).returning({ id: testDb.schema.themeProposals.id })

  if (status === 'approved') {
    const approvedAt = new Date(Date.now() - 12 * 60 * 60 * 1000)
    const decisionExpiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000)
    await testDb.db.insert(testDb.schema.themeProposalDecisions).values({
      proposalId: proposal!.id, digest, decision: 'approved', decidedBy: 2, decidedAt: approvedAt,
      expiresAt: decisionExpiresAt, reason: null,
    }).run()
    await testDb.db.update(testDb.schema.themeProposals).set({
      status: 'approved', approvalDigest: digest, approvedBy: 2, approvedAt,
    }).where(eq(testDb.schema.themeProposals.id, proposal!.id)).run()
  }

  return proposal!.id
}

function d1AdapterWithBatchInterception(beforeFirstBatch?: () => Promise<void>) {
  let intercept = beforeFirstBatch
  return {
    prepare(query: string) {
      let args: unknown[] = []
      const statement = {
        query,
        args,
        bind(...values: unknown[]) { args = values; statement.args = values; return statement },
        async all() {
          const result = await testDb.client.execute({ sql: query, args: args as never[] })
          return { results: result.rows }
        },
        async run() {
          const result = await testDb.client.execute({ sql: query, args: args as never[] })
          return { success: true, results: result.rows, meta: result }
        },
        async raw() {
          const result = await testDb.client.execute({ sql: query, args: args as never[] })
          return result.rows.map(row => Object.values(row))
        },
      }
      return statement
    },
    async batch(statements: Array<{ query: string; args: unknown[] }>) {
      const callback = intercept
      intercept = undefined
      if (callback) await callback()
      const results = await testDb.client.batch(statements.map(statement => ({ sql: statement.query, args: statement.args as never[] })))
      return results.map(result => ({ success: true, results: result.rows, meta: result }))
    },
  }
}

async function approve(proposalId: number, proposerId = 1) {
  const proposal = await testDb.db.select().from(testDb.schema.themeProposals)
    .where(eq(testDb.schema.themeProposals.id, proposalId)).get()
  expect(proposal).toBeDefined()
  expect(proposal?.proposedBy).toBe(proposerId)
  await seedUser(testDb.db, { id: 2, email: 'moderator@test.cc', role: 'moderator' })
  return decideProposalRoute(moderatorEvent(2, 'moderator', proposalId, { decision: 'approved', digest: proposal!.digest }))
}

describe('restricted theme proposal workflow', () => {
  it('compiles the moderator proposal review page template', () => {
    const filename = resolve(process.cwd(), 'app/pages/admin/theme-proposals.vue')
    const { descriptor, errors } = parse(readFileSync(filename, 'utf8'), { filename })
    expect(errors).toEqual([])
    const script = compileScript(descriptor, { id: 'theme-proposal-review' })
    const compiled = compileTemplate({ source: descriptor.template!.content, filename, id: 'theme-proposal-review',
      compilerOptions: { bindingMetadata: script.bindings } })
    expect(compiled.errors).toEqual([])
  })

  it('paginates active proposals and opens older proposals by ID', async () => {
    await seedUser(testDb.db, { id: 1 })
    const create = async (slug: string) => createProposalRoute(apiEvent(1, ['propose:theme-proposals'], proposalBody(
      { slug }, 'create', proposalContent(slug),
    )))
    const older = await create('older-active-proposal')
    const newer = await create('newer-active-proposal')

    const firstPageEvent = moderatorEvent(2, 'moderator', 0, undefined)
    firstPageEvent.query = { limit: '1', status: 'active' }
    const firstPage = await listProposalsRoute(firstPageEvent)
    expect(firstPage.data.map((item: any) => item.id)).toEqual([newer.data.id])
    expect(firstPage.pagination).toMatchObject({ has_more: true, next_cursor: newer.data.id })

    const nextPageEvent = moderatorEvent(2, 'moderator', 0, undefined)
    nextPageEvent.query = { limit: '1', status: 'active', before: String(firstPage.pagination.next_cursor) }
    const nextPage = await listProposalsRoute(nextPageEvent)
    expect(nextPage.data.map((item: any) => item.id)).toEqual([older.data.id])

    const direct = await getProposalRoute(moderatorEvent(2, 'moderator', older.data.id, undefined))
    expect(direct.data).toMatchObject({ id: older.data.id, slug: 'older-active-proposal', status: 'pending' })
  })

  it('rejects wildcard-only credentials on the application endpoint', async () => {
    const event = apiEvent(3, ['*'])
    event.params.id = '1'
    await expect(applyProposalRoute(event)).rejects.toMatchObject({ statusCode: 403 })
  })

  it('lets moderators consult audit reads that are not tied to a proposal', async () => {
    await seedUser(testDb.db, { id: 1 })
    const [theme] = await testDb.db.insert(testDb.schema.themes).values({ slug: 'audited-theme', name: 'Audited' })
      .returning({ id: testDb.schema.themes.id })
    const readEvent = apiEvent(1, ['read:themes'])
    readEvent.params.id = String(theme!.id)
    await getAuditRoute(readEvent)

    const history = await listThemeAuditRoute(moderatorEvent(2, 'moderator', 0, undefined))
    expect(history.data).toEqual(expect.arrayContaining([
      expect.objectContaining({ action: 'read_theme', proposal_id: null, actor_user_id: 1, api_key_id: 101 }),
    ]))
  })

  it('keeps audit pagination stable while audit reads append new records', async () => {
    await testDb.db.insert(testDb.schema.themeProposalAudit).values([
      { action: 'first_event', outcome: 'succeeded' },
      { action: 'second_event', outcome: 'succeeded' },
    ])
    const firstPageEvent = moderatorEvent(2, 'moderator', 0, undefined)
    firstPageEvent.query = { limit: '1' }
    const firstPage = await listThemeAuditRoute(firstPageEvent)
    expect(firstPage.data[0]?.action).toBe('second_event')
    expect(firstPage.pagination).toMatchObject({ has_more: true, next_cursor: firstPage.data[0].id })

    const nextPageEvent = moderatorEvent(2, 'moderator', 0, undefined)
    nextPageEvent.query = { limit: '1', before: String(firstPage.pagination.next_cursor) }
    const nextPage = await listThemeAuditRoute(nextPageEvent)
    expect(nextPage.data[0]?.action).toBe('first_event')
  })

  it('refuses a human decision when the reviewed digest is stale', async () => {
    await seedUser(testDb.db, { id: 1 })
    const created = await createProposalRoute(apiEvent(1, ['propose:theme-proposals'], proposalBody(
      { slug: 'stale-review' }, 'create', proposalContent('Stale review'),
    )))
    await expect(decideProposalRoute(moderatorEvent(2, 'moderator', created.data.id, {
      decision: 'approved', digest: '0'.repeat(64),
    }))).rejects.toThrow('Theme proposal changed after it was reviewed')
    const proposal = await testDb.db.select().from(testDb.schema.themeProposals)
      .where(eq(testDb.schema.themeProposals.id, created.data.id)).get()
    expect(proposal?.status).toBe('pending')
  })

  it.each(['pending', 'approved'] as const)('invalidates a %s proposal when its replacement is created', async (initialStatus) => {
    await seedUser(testDb.db, { id: 1 })
    const original = await createProposalRoute(apiEvent(1, ['propose:theme-proposals'], proposalBody(
      { slug: `superseded-${initialStatus}` }, 'create', proposalContent('Original version'),
    )))
    if (initialStatus === 'approved') await approve(original.data.id)

    const replacement = await createProposalRoute(apiEvent(1, ['propose:theme-proposals'], {
      ...proposalBody({ slug: `superseded-${initialStatus}` }, 'create', proposalContent('Corrected version')),
      supersedes_id: original.data.id,
    }))

    const superseded = await testDb.db.select().from(testDb.schema.themeProposals)
      .where(eq(testDb.schema.themeProposals.id, original.data.id)).get()
    expect(superseded).toMatchObject({ status: 'conflicted', failureReason: 'Superseded by a newer proposal version' })
    await expect(decideProposalRoute(moderatorEvent(2, 'moderator', original.data.id, {
      decision: 'approved', digest: original.data.digest,
    }))).rejects.toMatchObject({ statusCode: 409 })
    const applyEvent = apiEvent(3, ['apply:approved-theme-proposals'])
    applyEvent.params.id = String(original.data.id)
    await expect(applyProposalRoute(applyEvent)).rejects.toMatchObject({ statusCode: 409 })
    expect(await testDb.db.select().from(testDb.schema.themes)
      .where(eq(testDb.schema.themes.slug, `superseded-${initialStatus}`)).all()).toHaveLength(0)
    const supersedeAudit = await testDb.db.select().from(testDb.schema.themeProposalAudit)
      .where(eq(testDb.schema.themeProposalAudit.proposalId, original.data.id)).all()
    expect(supersedeAudit.some(item => item.action === 'proposal_superseded'
      && item.reason === `Superseded by proposal #${replacement.data.id}`)).toBe(true)
  })

  it('prevents another proposer from superseding an approved proposal, including during application', async () => {
    await seedUser(testDb.db, { id: 1 })
    const original = await createProposalRoute(apiEvent(1, ['propose:theme-proposals'], proposalBody(
      { slug: 'owner-protected-proposal' }, 'create', proposalContent('Owner proposal'),
    )))
    await approve(original.data.id)
    let unauthorizedReplacementRejected = false
    const adapter = d1AdapterWithBatchInterception(async () => {
      try {
        await createProposalRoute(apiEvent(3, ['propose:theme-proposals'], {
          ...proposalBody({ slug: 'owner-protected-proposal' }, 'create', proposalContent('Unauthorized replacement')),
          supersedes_id: original.data.id,
        }))
      } catch (error) {
        unauthorizedReplacementRejected = (error as { statusCode?: number }).statusCode === 403
      }
    })
    testDb = { ...testDb, db: drizzleD1(adapter as never, { schema: testDb.schema }) as never }

    const applyEvent = apiEvent(3, ['apply:approved-theme-proposals'])
    applyEvent.params.id = String(original.data.id)
    await expect(applyProposalRoute(applyEvent)).resolves.toMatchObject({ result: 'applied' })
    expect(unauthorizedReplacementRejected).toBe(true)
    const proposals = await testDb.db.select().from(testDb.schema.themeProposals).all()
    expect(proposals).toHaveLength(1)
    expect(proposals[0]?.status).toBe('applied')
  })

  it.each(['rejected', 'expired', 'revoked', 'conflicted', 'applied', 'failed'] as const)(
    'allows a different proposer to submit against the current snapshot after a %s proposal', async (terminalStatus) => {
      testDb = await createTestDbWithThemeProposalMigration()
      await seedUser(testDb.db, { id: 1 })
      await seedUser(testDb.db, { id: 3, email: 'next-proposer@test.cc' })
      await seedUser(testDb.db, { id: 4, email: 'applier@test.cc' })
      if (terminalStatus === 'rejected') await seedUser(testDb.db, { id: 2, email: 'reviewer@test.cc', role: 'moderator' })
      const [theme] = await testDb.db.insert(testDb.schema.themes).values({ slug: `terminal-${terminalStatus}`, name: 'Before' })
        .returning({ id: testDb.schema.themes.id })
      const readBase = async () => {
        const event = apiEvent(3, ['read:themes'])
        event.params.id = String(theme!.id)
        return (await getAuditRoute(event)).data.base_digest as string
      }
      const first = await createProposalRoute(apiEvent(1, ['propose:theme-proposals'], proposalBody(
        { theme_id: theme!.id, base_digest: await readBase() }, 'update', proposalContent('First proposer'),
      )))

      if (terminalStatus === 'rejected') {
        await decideProposalRoute(moderatorEvent(2, 'moderator', first.data.id, {
          decision: 'rejected', digest: first.data.digest, reason: 'Editorial scope declined.',
        }))
      } else if (terminalStatus === 'revoked') {
        await approve(first.data.id)
        await decideProposalRoute(moderatorEvent(2, 'moderator', first.data.id, {
          decision: 'revoked', digest: first.data.digest, reason: 'Approval withdrawn.',
        }))
      } else if (terminalStatus === 'applied') {
        await approve(first.data.id)
        const applyEvent = apiEvent(4, ['apply:approved-theme-proposals'])
        applyEvent.params.id = String(first.data.id)
        await applyProposalRoute(applyEvent)
      } else {
        await testDb.db.update(testDb.schema.themeProposals)
          .set({ status: terminalStatus, failureReason: `Test terminal state: ${terminalStatus}` })
          .where(eq(testDb.schema.themeProposals.id, first.data.id)).run()
      }

      const second = await createProposalRoute(apiEvent(3, ['propose:theme-proposals'], proposalBody(
        { theme_id: theme!.id, base_digest: await readBase() }, 'update', proposalContent('Independent proposal'),
      )))

      expect(second.data).toMatchObject({ status: 'pending', supersedes_id: null })
      const independent = await testDb.db.select().from(testDb.schema.themeProposals)
        .where(eq(testDb.schema.themeProposals.id, second.data.id)).get()
      expect(independent?.proposedBy).toBe(3)
      const original = await testDb.db.select().from(testDb.schema.themeProposals)
        .where(eq(testDb.schema.themeProposals.id, first.data.id)).get()
      expect(original?.status).toBe(terminalStatus)
    },
  )

  it('links a correction to a rejected proposal without changing its terminal state and audits the lineage', async () => {
    testDb = await createTestDbWithThemeProposalMigration()
    await seedUser(testDb.db, { id: 1 })
    await seedUser(testDb.db, { id: 2, email: 'reviewer@test.cc', role: 'moderator' })
    const [theme] = await testDb.db.insert(testDb.schema.themes).values({ slug: 'rejected-correction', name: 'Before' })
      .returning({ id: testDb.schema.themes.id })
    const baseEvent = apiEvent(1, ['read:themes'])
    baseEvent.params.id = String(theme!.id)
    const base = await getAuditRoute(baseEvent)
    const rejected = await createProposalRoute(apiEvent(1, ['propose:theme-proposals'], proposalBody(
      { theme_id: theme!.id, base_digest: base.data.base_digest }, 'update', proposalContent('Initial proposal'),
    )))
    await decideProposalRoute(moderatorEvent(2, 'moderator', rejected.data.id, {
      decision: 'rejected', digest: rejected.data.digest, reason: 'Evidence needs correction.',
    }))

    const correction = await createProposalRoute(apiEvent(1, ['propose:theme-proposals'], {
      ...proposalBody({ theme_id: theme!.id, base_digest: base.data.base_digest }, 'update', proposalContent('Corrected proposal')),
      supersedes_id: rejected.data.id,
    }))

    expect(correction.data).toMatchObject({ status: 'pending', supersedes_id: rejected.data.id })
    const previous = await testDb.db.select().from(testDb.schema.themeProposals)
      .where(eq(testDb.schema.themeProposals.id, rejected.data.id)).get()
    expect(previous?.status).toBe('rejected')
    const audit = await testDb.db.select().from(testDb.schema.themeProposalAudit)
      .where(eq(testDb.schema.themeProposalAudit.proposalId, rejected.data.id)).all()
    expect(audit.some(entry => entry.action === 'proposal_corrected' && entry.outcome === 'succeeded'
      && entry.reason === `Corrected by proposal #${correction.data.id}`)).toBe(true)
  })

  it.each(['pending', 'approved'] as const)(
    'expires an overdue %s proposal before permitting an independent proposal', async (status) => {
      testDb = await createTestDbWithThemeProposalMigration()
      await seedUser(testDb.db, { id: 1 })
      await seedUser(testDb.db, { id: 2, email: 'reviewer@test.cc', role: 'moderator' })
      await seedUser(testDb.db, { id: 3, email: 'independent-proposer@test.cc' })
      const [theme] = await testDb.db.insert(testDb.schema.themes).values({ slug: `expired-${status}`, name: 'Before' })
        .returning({ id: testDb.schema.themes.id })
      const expiredId = await seedExpiredProposal(theme!.id, `expired-${status}`, status)
      const baseEvent = apiEvent(3, ['read:themes'])
      baseEvent.params.id = String(theme!.id)
      const base = await getAuditRoute(baseEvent)

      const independent = await createProposalRoute(apiEvent(3, ['propose:theme-proposals'], proposalBody(
        { theme_id: theme!.id, base_digest: base.data.base_digest }, 'update', proposalContent('New current proposal'),
      )))

      expect(independent.data).toMatchObject({ status: 'pending', supersedes_id: null })
      const expired = await testDb.db.select().from(testDb.schema.themeProposals)
        .where(eq(testDb.schema.themeProposals.id, expiredId)).get()
      expect(expired).toMatchObject({ status: 'expired', failureReason: 'Proposal expired before a new proposal was recorded' })
      const audit = await testDb.db.select().from(testDb.schema.themeProposalAudit)
        .where(eq(testDb.schema.themeProposalAudit.proposalId, expiredId)).all()
      expect(audit).toHaveLength(1)
      expect(audit[0]).toMatchObject({ action: 'expiration', outcome: 'expired', actorUserId: 3 })
    },
  )

  it('uses the database execution time and audits only the proposal actually expired after a delayed batch', async () => {
    testDb = await createTestDbWithThemeProposalMigration()
    await seedUser(testDb.db, { id: 1 })
    await seedUser(testDb.db, { id: 3, email: 'independent-proposer@test.cc' })
    const [theme] = await testDb.db.insert(testDb.schema.themes).values({ slug: 'delayed-expiration', name: 'Before' })
      .returning({ id: testDb.schema.themes.id })
    const expiresAt = new Date((Math.floor(Date.now() / 1000) + 2) * 1000)
    const expiredId = await seedExpiredProposal(theme!.id, 'delayed-expiration', 'pending', expiresAt)
    const baseEvent = apiEvent(3, ['read:themes'])
    baseEvent.params.id = String(theme!.id)
    const base = await getAuditRoute(baseEvent)

    let batchDelayed = false
    let batchStartedBeforeExpiry = false
    const adapter = d1AdapterWithBatchInterception(async () => {
      batchDelayed = true
      const currentTime = await testDb.client.execute('SELECT unixepoch() AS now')
      batchStartedBeforeExpiry = Number(Object.values(currentTime.rows[0] ?? {})[0]) < Math.floor(expiresAt.getTime() / 1000)
      await new Promise(resolve => setTimeout(resolve, 2300))
    })
    testDb = { ...testDb, db: drizzleD1(adapter as never, { schema: testDb.schema }) as never }

    const independent = await createProposalRoute(apiEvent(3, ['propose:theme-proposals'], proposalBody(
      { theme_id: theme!.id, base_digest: base.data.base_digest }, 'update', proposalContent('After delayed expiry'),
    )))

    expect(batchDelayed).toBe(true)
    expect(batchStartedBeforeExpiry).toBe(true)
    expect(independent.data).toMatchObject({ status: 'pending', supersedes_id: null })
    const expired = await testDb.db.select().from(testDb.schema.themeProposals)
      .where(eq(testDb.schema.themeProposals.id, expiredId)).get()
    expect(expired).toMatchObject({ status: 'expired', expirationActorUserId: 3, expirationApiKeyId: 103,
      expirationRequestId: 'test-request-id' })
    const audit = await testDb.db.select().from(testDb.schema.themeProposalAudit)
      .where(eq(testDb.schema.themeProposalAudit.proposalId, expiredId)).all()
    expect(audit).toHaveLength(1)
    expect(audit[0]).toMatchObject({ action: 'expiration', outcome: 'expired', actorUserId: 3,
      apiKeyId: 103, requestId: 'test-request-id' })
  })

  it('generates a request ID and audits expiration when request headers are absent', async () => {
    testDb = await createTestDbWithThemeProposalMigration()
    await seedUser(testDb.db, { id: 1 })
    await seedUser(testDb.db, { id: 3, email: 'independent-proposer@test.cc' })
    const [theme] = await testDb.db.insert(testDb.schema.themes).values({ slug: 'missing-request-id', name: 'Before' })
      .returning({ id: testDb.schema.themes.id })
    const expiredId = await seedExpiredProposal(theme!.id, 'missing-request-id', 'pending')
    const baseEvent = apiEvent(3, ['read:themes'])
    baseEvent.params.id = String(theme!.id)
    const base = await getAuditRoute(baseEvent)

    const created = await createProposalRoute(apiEvent(3, ['propose:theme-proposals'], proposalBody(
      { theme_id: theme!.id, base_digest: base.data.base_digest }, 'update', proposalContent('New current proposal'),
    ), null))

    const expired = await testDb.db.select().from(testDb.schema.themeProposals)
      .where(eq(testDb.schema.themeProposals.id, expiredId)).get()
    expect(expired?.status).toBe('expired')
    expect(expired?.expirationRequestId).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i)
    const audit = await testDb.db.select().from(testDb.schema.themeProposalAudit)
      .where(eq(testDb.schema.themeProposalAudit.proposalId, expiredId)).all()
    expect(audit).toHaveLength(1)
    expect(audit[0]).toMatchObject({ action: 'expiration', outcome: 'expired', actorUserId: 3,
      apiKeyId: 103, requestId: expired?.expirationRequestId })
    const createdAudit = await testDb.db.select().from(testDb.schema.themeProposalAudit)
      .where(eq(testDb.schema.themeProposalAudit.proposalId, created.data.id)).all()
    expect(createdAudit[0]?.requestId).toBe(expired?.expirationRequestId)
  })

  it('serializes an overdue approval against an application attempt and records expiration once', async () => {
    testDb = await createTestDbWithThemeProposalMigration()
    await seedUser(testDb.db, { id: 1 })
    await seedUser(testDb.db, { id: 2, email: 'reviewer@test.cc', role: 'moderator' })
    await seedUser(testDb.db, { id: 3, email: 'independent-proposer@test.cc' })
    const [theme] = await testDb.db.insert(testDb.schema.themes).values({ slug: 'expired-application-race', name: 'Before' })
      .returning({ id: testDb.schema.themes.id })
    const expiredId = await seedExpiredProposal(theme!.id, 'expired-application-race', 'approved')
    const baseEvent = apiEvent(3, ['read:themes'])
    baseEvent.params.id = String(theme!.id)
    const base = await getAuditRoute(baseEvent)

    let applicationRejected = false
    const adapter = d1AdapterWithBatchInterception(async () => {
      const applyEvent = apiEvent(3, ['apply:approved-theme-proposals'])
      applyEvent.params.id = String(expiredId)
      try {
        await applyProposalRoute(applyEvent)
      } catch (error) {
        applicationRejected = (error as { statusCode?: number }).statusCode === 409
      }
    })
    testDb = { ...testDb, db: drizzleD1(adapter as never, { schema: testDb.schema }) as never }

    const independent = await createProposalRoute(apiEvent(3, ['propose:theme-proposals'], proposalBody(
      { theme_id: theme!.id, base_digest: base.data.base_digest }, 'update', proposalContent('After expiry'),
    )))

    expect(applicationRejected).toBe(true)
    expect(independent.data).toMatchObject({ status: 'pending', supersedes_id: null })
    const expired = await testDb.db.select().from(testDb.schema.themeProposals)
      .where(eq(testDb.schema.themeProposals.id, expiredId)).get()
    expect(expired?.status).toBe('expired')
    const audit = await testDb.db.select().from(testDb.schema.themeProposalAudit)
      .where(eq(testDb.schema.themeProposalAudit.proposalId, expiredId)).all()
    expect(audit.filter(entry => entry.action === 'expiration' && entry.outcome === 'expired')).toHaveLength(1)
  })

  it('rejects an independent proposal while an approved proposal is being applied, then permits it on the new snapshot', async () => {
    await seedUser(testDb.db, { id: 1 })
    await seedUser(testDb.db, { id: 3, email: 'independent-proposer@test.cc' })
    const [theme] = await testDb.db.insert(testDb.schema.themes).values({ slug: 'approved-independent-race', name: 'Before' })
      .returning({ id: testDb.schema.themes.id })
    const baseEvent = apiEvent(3, ['read:themes'])
    baseEvent.params.id = String(theme!.id)
    const base = await getAuditRoute(baseEvent)
    const approved = await createProposalRoute(apiEvent(1, ['propose:theme-proposals'], proposalBody(
      { theme_id: theme!.id, base_digest: base.data.base_digest }, 'update', proposalContent('Approved change'),
    )))
    await approve(approved.data.id)

    let independentAttemptRejected = false
    const adapter = d1AdapterWithBatchInterception(async () => {
      try {
        await createProposalRoute(apiEvent(3, ['propose:theme-proposals'], proposalBody(
          { theme_id: theme!.id, base_digest: base.data.base_digest }, 'update', proposalContent('Concurrent change'),
        )))
      } catch (error) {
        independentAttemptRejected = (error as { statusCode?: number }).statusCode === 409
      }
    })
    testDb = { ...testDb, db: drizzleD1(adapter as never, { schema: testDb.schema }) as never }

    const applyEvent = apiEvent(4, ['apply:approved-theme-proposals'])
    applyEvent.params.id = String(approved.data.id)
    await expect(applyProposalRoute(applyEvent)).resolves.toMatchObject({ result: 'applied' })
    expect(independentAttemptRejected).toBe(true)

    const refreshedBase = await getAuditRoute(baseEvent)
    const independent = await createProposalRoute(apiEvent(3, ['propose:theme-proposals'], proposalBody(
      { theme_id: theme!.id, base_digest: refreshedBase.data.base_digest }, 'update', proposalContent('Concurrent change'),
    )))
    expect(independent.data).toMatchObject({ status: 'pending', supersedes_id: null })
    const savedIndependent = await testDb.db.select().from(testDb.schema.themeProposals)
      .where(eq(testDb.schema.themeProposals.id, independent.data.id)).get()
    expect(savedIndependent?.proposedBy).toBe(3)
  })

  it('blocks approval when a replacement is created after the review read but before its batch', async () => {
    await seedUser(testDb.db, { id: 1 })
    await seedUser(testDb.db, { id: 2, email: 'reviewer@test.cc', role: 'moderator' })
    const original = await createProposalRoute(apiEvent(1, ['propose:theme-proposals'], proposalBody(
      { slug: 'decision-replacement-race' }, 'create', proposalContent('Original'),
    )))
    const adapter = d1AdapterWithBatchInterception(async () => {
      await createProposalRoute(apiEvent(1, ['propose:theme-proposals'], {
        ...proposalBody({ slug: 'decision-replacement-race' }, 'create', proposalContent('Replacement')),
        supersedes_id: original.data.id,
      }))
    })
    testDb = { ...testDb, db: drizzleD1(adapter as never, { schema: testDb.schema }) as never }

    await expect(decideProposalRoute(moderatorEvent(2, 'moderator', original.data.id, {
      decision: 'approved', digest: original.data.digest,
    }))).rejects.toMatchObject({ statusCode: 409 })
    const proposal = await testDb.db.select().from(testDb.schema.themeProposals)
      .where(eq(testDb.schema.themeProposals.id, original.data.id)).get()
    expect(proposal?.status).toBe('conflicted')
    const audit = await testDb.db.select().from(testDb.schema.themeProposalAudit)
      .where(eq(testDb.schema.themeProposalAudit.proposalId, original.data.id)).all()
    expect(audit.some(item => item.outcome === 'succeeded' && item.actorUserId === 2)).toBe(false)
  })

  it('blocks application when a replacement is created after approval but before the apply batch', async () => {
    await seedUser(testDb.db, { id: 1 })
    const original = await createProposalRoute(apiEvent(1, ['propose:theme-proposals'], proposalBody(
      { slug: 'apply-replacement-race' }, 'create', proposalContent('Original'),
    )))
    await approve(original.data.id)
    const adapter = d1AdapterWithBatchInterception(async () => {
      await createProposalRoute(apiEvent(1, ['propose:theme-proposals'], {
        ...proposalBody({ slug: 'apply-replacement-race' }, 'create', proposalContent('Replacement')),
        supersedes_id: original.data.id,
      }))
    })
    testDb = { ...testDb, db: drizzleD1(adapter as never, { schema: testDb.schema }) as never }

    const applyEvent = apiEvent(3, ['apply:approved-theme-proposals'])
    applyEvent.params.id = String(original.data.id)
    await expect(applyProposalRoute(applyEvent)).rejects.toMatchObject({ statusCode: 409 })
    const proposal = await testDb.db.select().from(testDb.schema.themeProposals)
      .where(eq(testDb.schema.themeProposals.id, original.data.id)).get()
    expect(proposal?.status).toBe('conflicted')
    expect(await testDb.db.select().from(testDb.schema.themes)
      .where(eq(testDb.schema.themes.slug, 'apply-replacement-race')).all()).toHaveLength(0)
  })

  it('refuses to create an update proposal when a filter changes after the snapshot read', async () => {
    await seedUser(testDb.db, { id: 1 })
    const [theme] = await testDb.db.insert(testDb.schema.themes).values({ slug: 'stale-proposal-base', name: 'Before' })
      .returning({ id: testDb.schema.themes.id })
    await testDb.db.insert(testDb.schema.themeContentFilters).values({ themeId: theme!.id, type: 'keyword', value: 'before' })
    const readEvent = apiEvent(1, ['read:themes'])
    readEvent.params.id = String(theme!.id)
    const base = await getAuditRoute(readEvent)
    const adapter = d1AdapterWithBatchInterception(async () => {
      await testDb.client.execute({
        sql: "UPDATE theme_content_filters SET value = 'concurrent edit' WHERE theme_id = ? AND value = 'before'",
        args: [theme!.id],
      })
    })
    testDb = { ...testDb, db: drizzleD1(adapter as never, { schema: testDb.schema }) as never }

    await expect(createProposalRoute(apiEvent(1, ['propose:theme-proposals'], proposalBody(
      { theme_id: theme!.id, base_digest: base.data.base_digest }, 'update', proposalContent('After'),
    )))).rejects.toMatchObject({ statusCode: 409 })
    expect(await testDb.db.select().from(testDb.schema.themeProposals).all()).toHaveLength(0)
    const filters = await testDb.db.select().from(testDb.schema.themeContentFilters)
      .where(eq(testDb.schema.themeContentFilters.themeId, theme!.id)).all()
    expect(filters.map(filter => filter.value)).toEqual(['concurrent edit'])
  })

  it('does not record a losing concurrent decision as successful', async () => {
    await seedUser(testDb.db, { id: 1 })
    await seedUser(testDb.db, { id: 2, email: 'losing-moderator@test.cc', role: 'moderator' })
    await seedUser(testDb.db, { id: 3, email: 'winning-moderator@test.cc', role: 'moderator' })
    const created = await createProposalRoute(apiEvent(1, ['propose:theme-proposals'], proposalBody(
      { slug: 'concurrent-decision' }, 'create', proposalContent('Concurrent decision'),
    )))
    let injectedConcurrentDecision = false
    const d1 = {
      prepare(query: string) {
        let args: unknown[] = []
        const statement = {
          query,
          args,
          bind(...values: unknown[]) { args = values; statement.args = values; return statement },
          async all() {
            const result = await testDb.client.execute({ sql: query, args: args as never[] })
            return { results: result.rows }
          },
          async run() {
            const result = await testDb.client.execute({ sql: query, args: args as never[] })
            return { success: true, results: result.rows, meta: result }
          },
          async raw() {
            const result = await testDb.client.execute({ sql: query, args: args as never[] })
            return result.rows.map(row => Object.values(row))
          },
        }
        return statement
      },
      async batch(statements: Array<{ query: string; args: unknown[] }>) {
        if (!injectedConcurrentDecision) {
          injectedConcurrentDecision = true
          await testDb.client.execute({
            sql: "INSERT INTO theme_proposal_decisions (proposal_id, digest, decision, decided_by, decided_at, expires_at, reason) SELECT id, digest, 'approved', 3, unixepoch(), expires_at, NULL FROM theme_proposals WHERE id = ? AND status = 'pending'",
            args: [created.data.id],
          })
          await testDb.client.execute({
            sql: "UPDATE theme_proposals SET status = 'approved', approval_digest = digest, approved_by = 3, approved_at = unixepoch() WHERE id = ? AND status = 'pending'",
            args: [created.data.id],
          })
          await testDb.client.execute({
            sql: "INSERT INTO theme_proposal_audit (proposal_id, action, outcome, digest, actor_user_id, request_id, occurred_at) SELECT id, 'approved', 'succeeded', digest, 3, 'winner-request', unixepoch() FROM theme_proposals WHERE id = ?",
            args: [created.data.id],
          })
        }
        const results = await testDb.client.batch(statements.map(statement => ({ sql: statement.query, args: statement.args as never[] })))
        return results.map(result => ({ success: true, results: result.rows, meta: result }))
      },
    }
    testDb = { ...testDb, db: drizzleD1(d1 as never, { schema: testDb.schema }) as never }

    await expect(decideProposalRoute(moderatorEvent(2, 'moderator', created.data.id, {
      decision: 'approved', digest: created.data.digest,
    }))).rejects.toMatchObject({ statusCode: 409 })
    expect(injectedConcurrentDecision).toBe(true)
    const audit = await testDb.db.select().from(testDb.schema.themeProposalAudit)
      .where(eq(testDb.schema.themeProposalAudit.proposalId, created.data.id)).all()
    expect(audit.filter(item => item.outcome === 'succeeded' && item.actorUserId === 2)).toHaveLength(0)
    expect(audit.some(item => item.outcome === 'succeeded' && item.actorUserId === 3 && item.requestId === 'winner-request')).toBe(true)
  })

  it.each(['create', 'update'] as const)('applies %s proposals with the numbered SQLite migration', async (operation) => {
    testDb = await createTestDbWithThemeProposalMigration()
    await seedUser(testDb.db, { id: 1 })

    let target: { slug: string } | { theme_id: number; base_digest: string }
    let slug: string
    if (operation === 'update') {
      const [theme] = await testDb.db.insert(testDb.schema.themes)
        .values({ slug: 'numbered-migration-theme', name: 'Before' })
        .returning({ id: testDb.schema.themes.id })
      const auditEvent = apiEvent(1, ['read:themes'])
      auditEvent.params.id = String(theme!.id)
      const base = await getAuditRoute(auditEvent)
      target = { theme_id: theme!.id, base_digest: base.data.base_digest }
      slug = 'numbered-migration-theme'
    } else {
      target = { slug: 'numbered-migration-theme' }
      slug = target.slug
    }

    const created = await createProposalRoute(apiEvent(1, ['propose:theme-proposals'], proposalBody(
      target, operation, proposalContent('Numbered migration review'),
    )))
    await approve(created.data.id)
    const applyEvent = apiEvent(3, ['apply:approved-theme-proposals'])
    applyEvent.params.id = String(created.data.id)

    await expect(applyProposalRoute(applyEvent)).resolves.toMatchObject({ result: 'applied' })
    const theme = await testDb.db.select().from(testDb.schema.themes).where(eq(testDb.schema.themes.slug, slug)).get()
    const proposal = await testDb.db.select().from(testDb.schema.themeProposals)
      .where(eq(testDb.schema.themeProposals.id, created.data.id)).get()
    const audit = await testDb.db.select().from(testDb.schema.themeProposalAudit)
      .where(eq(testDb.schema.themeProposalAudit.proposalId, created.data.id)).all()

    expect(theme?.name).toBe('Numbered migration review')
    expect(proposal?.status).toBe('applied')
    expect(audit.find(item => item.action === 'applied')?.applicationId).toBe(proposal?.applicationId)
  })

  it('returns only audit fields and a digest usable for a base-state check', async () => {
    await seedUser(testDb.db, { id: 1 })
    await expect(listAuditRoute(apiEvent(1, ['read']))).rejects.toMatchObject({ statusCode: 403 })
    const [theme] = await testDb.db.insert(testDb.schema.themes).values({
      slug: 'public-safe', name: 'Public safe theme', description: 'Description', config: JSON.stringify({ secret: 'private config' }),
    }).returning({ id: testDb.schema.themes.id })

    const event = apiEvent(1, ['read:themes'])
    const list = await listAuditRoute(event)
    expect(list.data[0]).toHaveProperty('base_digest')
    expect(list.data[0]).not.toHaveProperty('config')
    expect(list.data[0]).not.toHaveProperty('pending_suggestions_count')

    event.params.id = String(theme!.id)
    const detail = await getAuditRoute(event)
    expect(detail.data).toHaveProperty('base_digest', list.data[0].base_digest)
    expect(detail.data).not.toHaveProperty('config')
  })

  it('rejects unknown fields and incomplete evidence', async () => {
    const event = apiEvent(1, ['propose:theme-proposals'], proposalBody(
      { slug: 'new-theme' }, 'create', proposalContent('New theme'),
    ))
    ;(event.body as any).content.config = { featured_quote_id: 3 }
    await expect(createProposalRoute(event)).rejects.toThrow()

    const invalid = proposalBody({ slug: 'new-theme' }, 'create', proposalContent('New theme'))
    invalid.evidence = []
    await expect(createProposalRoute(apiEvent(1, ['propose:theme-proposals'], invalid))).rejects.toThrow()

    for (const filter of [
      { type: 'author_id', value: 'abc', match_mode: 'any' },
      { type: 'author_id', value: '12suffix', match_mode: 'any' },
      { type: 'reference_id', value: '0', match_mode: 'all' },
      { type: 'language', value: 'xx', match_mode: 'any' },
    ]) {
      const malformed = proposalBody({ slug: `invalid-${filter.type}` }, 'create', proposalContent('Invalid filter'))
      malformed.content.filters = [filter]
      await expect(createProposalRoute(apiEvent(1, ['propose:theme-proposals'], malformed))).rejects.toThrow()
    }
  })

  it('creates, separately approves, atomically applies, and idempotently returns a new draft theme', async () => {
    await seedUser(testDb.db, { id: 1 })
    const createdEvent = apiEvent(1, ['propose:theme-proposals'], proposalBody(
      { slug: 'quiet-courage' }, 'create', proposalContent('Quiet Courage'),
    ))
    const created = await createProposalRoute(createdEvent)
    expect(createdEvent.statusCode).toBe(201)
    expect(created.data.status).toBe('pending')
    await approve(created.data.id)

    const applyEvent = apiEvent(3, ['apply:approved-theme-proposals'])
    applyEvent.params.id = String(created.data.id)
    const applied = await applyProposalRoute(applyEvent)
    expect(applied).toMatchObject({ success: true, result: 'applied', proposal_id: created.data.id })

    const theme = await testDb.db.select().from(testDb.schema.themes)
      .where(eq(testDb.schema.themes.slug, 'quiet-courage')).get()
    expect(theme).toMatchObject({ publicationStatus: 'draft', homeIsActive: false, socialIsActive: false, isDefault: false })
    expect(theme?.scheduledStart).toBeNull()
    expect(theme?.scheduledEnd).toBeNull()
    expect(await testDb.db.select().from(testDb.schema.themeTranslations).where(eq(testDb.schema.themeTranslations.themeId, theme!.id)).all()).toHaveLength(1)
    expect(await testDb.db.select().from(testDb.schema.themeContentFilters).where(eq(testDb.schema.themeContentFilters.themeId, theme!.id)).all()).toHaveLength(1)

    const repeated = await applyProposalRoute(applyEvent)
    expect(repeated).toMatchObject({ success: true, result: 'already_applied', application_id: applied.application_id })
    expect(await testDb.db.select().from(testDb.schema.themes).where(eq(testDb.schema.themes.slug, 'quiet-courage')).all()).toHaveLength(1)
  })

  it('updates only approved draft fields and reconciles the complete translations and filters', async () => {
    await seedUser(testDb.db, { id: 1 })
    const [theme] = await testDb.db.insert(testDb.schema.themes).values({ slug: 'editable-draft', name: 'Before' })
      .returning({ id: testDb.schema.themes.id })
    await testDb.db.insert(testDb.schema.themeTranslations).values({
      themeId: theme!.id, language: 'en', name: 'Before', homeCopy: JSON.stringify({ legacyCopy: 'preserve', editorialTitle: 'Old title' }),
    })
    await testDb.db.insert(testDb.schema.themeContentFilters).values({ themeId: theme!.id, type: 'keyword', value: 'old' })

    const auditEvent = apiEvent(1, ['read:themes'])
    auditEvent.params.id = String(theme!.id)
    const base = await getAuditRoute(auditEvent)
    const content = {
      ...proposalContent('After'),
      translations: [{ language: 'en', name: 'After', description: null, home_copy: { editorialTitle: 'New title' } }],
      filters: [{ type: 'keyword' as const, value: 'new', match_mode: 'all' as const }],
    }
    const created = await createProposalRoute(apiEvent(1, ['propose:theme-proposals'], proposalBody(
      { theme_id: theme!.id, base_digest: base.data.base_digest }, 'update', content,
    )))
    await approve(created.data.id)
    const applyEvent = apiEvent(3, ['apply:approved-theme-proposals'])
    applyEvent.params.id = String(created.data.id)
    expect(await applyProposalRoute(applyEvent)).toMatchObject({ result: 'applied' })

    const updated = await testDb.db.select().from(testDb.schema.themes).where(eq(testDb.schema.themes.id, theme!.id)).get()
    expect(updated?.name).toBe('After')
    expect(updated?.publicationStatus).toBe('draft')
    expect(await testDb.db.select().from(testDb.schema.themeContentFilters).where(eq(testDb.schema.themeContentFilters.themeId, theme!.id)).all())
      .toMatchObject([{ value: 'new', matchMode: 'all' }])
    const translation = await testDb.db.select().from(testDb.schema.themeTranslations).where(eq(testDb.schema.themeTranslations.themeId, theme!.id)).get()
    expect(JSON.parse(translation!.homeCopy!)).toEqual({ legacyCopy: 'preserve', editorialTitle: 'New title' })
  })

  it('records human revocation and prevents a later application', async () => {
    await seedUser(testDb.db, { id: 1 })
    const created = await createProposalRoute(apiEvent(1, ['propose:theme-proposals'], proposalBody(
      { slug: 'revoked-theme' }, 'create', proposalContent('Revoked theme'),
    )))
    await approve(created.data.id)
    const proposal = await testDb.db.select().from(testDb.schema.themeProposals)
      .where(eq(testDb.schema.themeProposals.id, created.data.id)).get()
    await decideProposalRoute(moderatorEvent(2, 'moderator', created.data.id, {
      decision: 'revoked', digest: proposal!.digest, reason: 'Campaign withdrawn.',
    }))

    const applyEvent = apiEvent(3, ['apply:approved-theme-proposals'])
    applyEvent.params.id = String(created.data.id)
    await expect(applyProposalRoute(applyEvent)).rejects.toThrow('A current human approval for this exact proposal is required')
    const revokedProposal = await testDb.db.select().from(testDb.schema.themeProposals)
      .where(eq(testDb.schema.themeProposals.id, created.data.id)).get()
    expect(revokedProposal?.status).toBe('revoked')
    expect(await testDb.db.select().from(testDb.schema.themes).where(eq(testDb.schema.themes.slug, 'revoked-theme')).all()).toHaveLength(0)
  })

  it('rechecks the full draft snapshot and makes a stale proposal terminal without partial child writes', async () => {
    await seedUser(testDb.db, { id: 1 })
    const [theme] = await testDb.db.insert(testDb.schema.themes).values({ slug: 'draft-theme', name: 'Before' })
      .returning({ id: testDb.schema.themes.id })
    const auditEvent = apiEvent(1, ['read:themes'])
    auditEvent.params.id = String(theme!.id)
    const base = await getAuditRoute(auditEvent)
    const created = await createProposalRoute(apiEvent(1, ['propose:theme-proposals'], proposalBody(
      { theme_id: theme!.id, base_digest: base.data.base_digest }, 'update', proposalContent('After'),
    )))
    await approve(created.data.id)
    await testDb.db.insert(testDb.schema.themeContentFilters).values({ themeId: theme!.id, type: 'keyword', value: 'changed concurrently' })

    const applyEvent = apiEvent(3, ['apply:approved-theme-proposals'])
    applyEvent.params.id = String(created.data.id)
    await expect(applyProposalRoute(applyEvent)).rejects.toThrow('Theme state or slug changed before atomic application')
    const currentTheme = await testDb.db.select().from(testDb.schema.themes).where(eq(testDb.schema.themes.id, theme!.id)).get()
    expect(currentTheme?.name).toBe('Before')
    const proposal = await testDb.db.select().from(testDb.schema.themeProposals)
      .where(eq(testDb.schema.themeProposals.id, created.data.id)).get()
    expect(proposal?.status).toBe('conflicted')
  })

  it('rejects a concurrent draft edit in the D1-prepared atomic batch', async () => {
    await seedUser(testDb.db, { id: 1 })
    const [theme] = await testDb.db.insert(testDb.schema.themes).values({ slug: 'd1-race-theme', name: 'Before' })
      .returning({ id: testDb.schema.themes.id })
    const auditEvent = apiEvent(1, ['read:themes'])
    auditEvent.params.id = String(theme!.id)
    const base = await getAuditRoute(auditEvent)
    const created = await createProposalRoute(apiEvent(1, ['propose:theme-proposals'], proposalBody(
      { theme_id: theme!.id, base_digest: base.data.base_digest }, 'update', proposalContent('Approved name'),
    )))
    await approve(created.data.id)

    const preparedSql: string[] = []
    let injectedConcurrentEdit = false
    const d1 = {
      prepare(query: string) {
        preparedSql.push(query)
        let args: unknown[] = []
        const statement = {
          query,
          args,
          bind(...values: unknown[]) { args = values; statement.args = values; return statement },
          async all() {
            const result = await testDb.client.execute({ sql: query, args: args as never[] })
            return { results: result.rows }
          },
          async run() {
            const result = await testDb.client.execute({ sql: query, args: args as never[] })
            return { success: true, results: result.rows, meta: result }
          },
          async raw() {
            const result = await testDb.client.execute({ sql: query, args: args as never[] })
            return result.rows.map(row => Object.values(row))
          },
        }
        return statement
      },
      async batch(statements: Array<{ query: string; args: unknown[] }>) {
        if (!injectedConcurrentEdit) {
          injectedConcurrentEdit = true
          await testDb.client.execute({
            sql: 'UPDATE themes SET name = ? WHERE id = ?',
            args: ['Concurrent name', theme!.id],
          })
        }
        const results = await testDb.client.batch(statements.map(statement => ({
          sql: statement.query,
          args: statement.args as never[],
        })))
        return results.map(result => ({ success: true, results: result.rows, meta: result }))
      },
    }
    testDb = { ...testDb, db: drizzleD1(d1 as never, { schema: testDb.schema }) as never }

    const applyEvent = apiEvent(3, ['apply:approved-theme-proposals'])
    applyEvent.params.id = String(created.data.id)
    await expect(applyProposalRoute(applyEvent)).rejects.toThrow('Theme state or slug changed before atomic application')
    expect(injectedConcurrentEdit).toBe(true)
    expect(preparedSql.some(query => query.includes('json_each') && query.includes('base_snapshot'))).toBe(true)

    const currentTheme = await testDb.db.select().from(testDb.schema.themes).where(eq(testDb.schema.themes.id, theme!.id)).get()
    expect(currentTheme?.name).toBe('Concurrent name')
    const proposal = await testDb.db.select().from(testDb.schema.themeProposals)
      .where(eq(testDb.schema.themeProposals.id, created.data.id)).get()
    expect(proposal?.status).toBe('conflicted')
    expect(proposal?.applicationId).toBeNull()
  })

  it('detects a concurrent replacement when the base snapshot has duplicate filters', async () => {
    await seedUser(testDb.db, { id: 1 })
    const [theme] = await testDb.db.insert(testDb.schema.themes).values({ slug: 'duplicate-filter-cas', name: 'Before' })
      .returning({ id: testDb.schema.themes.id })
    await testDb.db.insert(testDb.schema.themeContentFilters).values([
      { themeId: theme!.id, type: 'keyword', value: 'same', matchMode: 'any' },
      { themeId: theme!.id, type: 'keyword', value: 'same', matchMode: 'any' },
    ])
    const auditEvent = apiEvent(1, ['read:themes'])
    auditEvent.params.id = String(theme!.id)
    const base = await getAuditRoute(auditEvent)
    const content = { ...proposalContent('After'), filters: [{ type: 'keyword' as const, value: 'replacement', match_mode: 'any' as const }] }
    const created = await createProposalRoute(apiEvent(1, ['propose:theme-proposals'], proposalBody(
      { theme_id: theme!.id, base_digest: base.data.base_digest }, 'update', content,
    )))
    await approve(created.data.id)

    let injectedConcurrentReplacement = false
    const d1 = {
      prepare(query: string) {
        let args: unknown[] = []
        const statement = {
          query,
          args,
          bind(...values: unknown[]) { args = values; statement.args = values; return statement },
          async all() {
            const result = await testDb.client.execute({ sql: query, args: args as never[] })
            return { results: result.rows }
          },
          async run() {
            const result = await testDb.client.execute({ sql: query, args: args as never[] })
            return { success: true, results: result.rows, meta: result }
          },
          async raw() {
            const result = await testDb.client.execute({ sql: query, args: args as never[] })
            return result.rows.map(row => Object.values(row))
          },
        }
        return statement
      },
      async batch(statements: Array<{ query: string; args: unknown[] }>) {
        if (!injectedConcurrentReplacement) {
          injectedConcurrentReplacement = true
          const duplicate = await testDb.client.execute({
            sql: "SELECT id FROM theme_content_filters WHERE theme_id = ? AND type = 'keyword' AND value = 'same' LIMIT 1",
            args: [theme!.id],
          })
          await testDb.client.execute({ sql: 'DELETE FROM theme_content_filters WHERE id = ?', args: [duplicate.rows[0]!.id as number] })
          await testDb.client.execute({
            sql: "INSERT INTO theme_content_filters (theme_id, type, value, match_mode) VALUES (?, 'keyword', 'concurrent', 'any')",
            args: [theme!.id],
          })
        }
        const results = await testDb.client.batch(statements.map(statement => ({ sql: statement.query, args: statement.args as never[] })))
        return results.map(result => ({ success: true, results: result.rows, meta: result }))
      },
    }
    testDb = { ...testDb, db: drizzleD1(d1 as never, { schema: testDb.schema }) as never }

    const applyEvent = apiEvent(3, ['apply:approved-theme-proposals'])
    applyEvent.params.id = String(created.data.id)
    await expect(applyProposalRoute(applyEvent)).rejects.toMatchObject({ statusCode: 409 })
    expect(injectedConcurrentReplacement).toBe(true)
    const filters = await testDb.db.select().from(testDb.schema.themeContentFilters)
      .where(eq(testDb.schema.themeContentFilters.themeId, theme!.id)).all()
    expect(filters.map(filter => filter.value).sort()).toEqual(['concurrent', 'same'])
    const proposal = await testDb.db.select().from(testDb.schema.themeProposals)
      .where(eq(testDb.schema.themeProposals.id, created.data.id)).get()
    expect(proposal?.status).toBe('conflicted')
  })

  it('refuses applications to published themes with an auditable terminal conflict', async () => {
    await seedUser(testDb.db, { id: 1 })
    const [theme] = await testDb.db.insert(testDb.schema.themes).values({
      slug: 'published-theme', name: 'Published', publicationStatus: 'published',
    }).returning({ id: testDb.schema.themes.id })
    const event = apiEvent(1, ['read:themes'])
    event.params.id = String(theme!.id)
    const base = await getAuditRoute(event)
    const created = await createProposalRoute(apiEvent(1, ['propose:theme-proposals'], proposalBody(
      { theme_id: theme!.id, base_digest: base.data.base_digest }, 'update', proposalContent('Public update'),
    )))
    await approve(created.data.id)
    const applyEvent = apiEvent(3, ['apply:approved-theme-proposals'])
    applyEvent.params.id = String(created.data.id)
    await expect(applyProposalRoute(applyEvent)).rejects.toThrow('Application to published themes is disabled pending owner decision')
    const proposal = await testDb.db.select().from(testDb.schema.themeProposals)
      .where(eq(testDb.schema.themeProposals.id, created.data.id)).get()
    expect(proposal?.status).toBe('conflicted')
  })
})
