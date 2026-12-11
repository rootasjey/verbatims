import { vi, describe, it, expect, beforeEach } from 'vitest'
import { createTestDb, seedUser, seedApiKey } from './test-db'

let currentDb: ReturnType<typeof createTestDb>

vi.mock('hub:db', () => ({
  get db() { return currentDb.db },
  get schema() { return currentDb.schema },
}))

beforeEach(() => {
  currentDb = createTestDb()
})

describe('hashApiKey', () => {
  it('returns consistent hash for same input', async () => {
    const { hashApiKey } = await import('../api-key')
    const hash1 = hashApiKey('vbt_testkey123')
    const hash2 = hashApiKey('vbt_testkey123')
    expect(hash1).toBe(hash2)
  })

  it('returns different hash for different inputs', async () => {
    const { hashApiKey } = await import('../api-key')
    const hash1 = hashApiKey('vbt_key_one')
    const hash2 = hashApiKey('vbt_key_two')
    expect(hash1).not.toBe(hash2)
  })

  it('returns a hex string', async () => {
    const { hashApiKey } = await import('../api-key')
    const hash = hashApiKey('vbt_anykey')
    expect(hash).toMatch(/^[0-9a-f]+$/)
  })
})

describe('theme proposal permissions', () => {
  it('keeps audit read, proposal, application, and administrative theme scopes distinct', async () => {
    const { hasApiPermission, validateApiKeyPermissions } = await import('../api-key')
    const key = {
      id: 1, userId: 7, name: 'Theme audit', keyPrefix: 'vbt_test', permissions: ['read:themes'],
      readRateLimit: 100, readWindowSec: 60, writeRateLimit: 100, writeWindowSec: 60,
      isActive: true, userRole: 'user', userName: 'Standard user',
    }

    expect(validateApiKeyPermissions(['read:themes', 'propose:theme-proposals', 'apply:approved-theme-proposals']))
      .toEqual(['read:themes', 'propose:theme-proposals', 'apply:approved-theme-proposals'])
    expect(hasApiPermission(key, 'read:themes')).toBe(true)
    expect(hasApiPermission(key, 'admin:themes')).toBe(false)
    expect(hasApiPermission(key, 'apply:approved-theme-proposals')).toBe(false)
  })

  it('lets moderators grant application to a dedicated standard-user key, but not self-service users', async () => {
    const { validateSelfManagedApiKeyPermissions } = await import('../api-key')
    expect(validateSelfManagedApiKeyPermissions(['apply:approved-theme-proposals'], 'moderator'))
      .toEqual(['apply:approved-theme-proposals'])
    expect(validateSelfManagedApiKeyPermissions(['apply:approved-theme-proposals'], 'admin'))
      .toEqual(['apply:approved-theme-proposals'])
    expect(() => validateSelfManagedApiKeyPermissions(['apply:approved-theme-proposals'], 'user')).toThrow()
    expect(() => validateSelfManagedApiKeyPermissions(['*'], 'user')).toThrow()
  })

  it.each([
    ['create', ['apply:approved-theme-proposals']],
    ['create', ['*']],
    ['update', ['apply:approved-theme-proposals']],
    ['update', ['*']],
  ] as const)('blocks standard-user API key %s from granting %s', async (operation, permissions) => {
    const { seedUser, seedApiKey } = await import('./test-db')
    await seedUser(currentDb.db, { id: 42, role: 'user' })
    vi.stubGlobal('defineEventHandler', (handler: (event: any) => unknown) => handler)
    vi.stubGlobal('requireAuth', async () => ({ user: { id: 42, role: 'user' } }))
    vi.stubGlobal('readBody', async (event: any) => event.body)
    vi.stubGlobal('getRouterParam', (event: any) => event.params?.id)
    vi.stubGlobal('throwServer', (statusCode: number, message: string) => { throw Object.assign(new Error(message), { statusCode }) })
    let route: (event: any) => Promise<any>
    let keyId = 0
    if (operation === 'create') {
      route = (await import('../../api/user/api-keys/index.post')).default as any
    } else {
      keyId = (await seedApiKey(currentDb.db, { userId: 42 }).returning({ id: currentDb.schema.apiKeys.id }).get())!.id
      route = (await import('../../api/user/api-keys/[id].put')).default as any
    }
    try {
      await expect(route({ body: { name: 'Self managed', permissions }, params: { id: String(keyId) } }))
        .rejects.toMatchObject({ statusCode: 403 })
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('requires an explicit application grant even when a key has wildcard access', async () => {
    const { requireExplicitApiPermission } = await import('../api-key')
    const wildcardKey = { id: 1, userId: 2, name: '', keyPrefix: '', permissions: ['*'], readRateLimit: 1,
      readWindowSec: 1, writeRateLimit: 1, writeWindowSec: 1, isActive: true, userRole: 'user', userName: null }
    expect(() => requireExplicitApiPermission(wildcardKey, 'apply:approved-theme-proposals')).toThrow()
    expect(() => requireExplicitApiPermission({ ...wildcardKey, permissions: ['apply:approved-theme-proposals'] },
      'apply:approved-theme-proposals')).not.toThrow()
  })
})

describe('generateApiKey', () => {
  it('returns object with plainKey, keyHash, keyPrefix', async () => {
    const { generateApiKey } = await import('../api-key')
    const result = generateApiKey()
    expect(result).toHaveProperty('plainKey')
    expect(result).toHaveProperty('keyHash')
    expect(result).toHaveProperty('keyPrefix')
  })

  it('generates key starting with vbt_', async () => {
    const { generateApiKey } = await import('../api-key')
    const { plainKey } = generateApiKey()
    expect(plainKey).toMatch(/^vbt_[0-9a-f]{64}$/)
  })

  it('keyPrefix is first 10 characters of plainKey', async () => {
    const { generateApiKey } = await import('../api-key')
    const { plainKey, keyPrefix } = generateApiKey()
    expect(keyPrefix).toBe(plainKey.slice(0, 10))
  })

  it('hashApiKey(plainKey) matches keyHash', async () => {
    const { generateApiKey, hashApiKey } = await import('../api-key')
    const { plainKey, keyHash } = generateApiKey()
    expect(hashApiKey(plainKey)).toBe(keyHash)
  })
})

describe('validateApiKey', () => {
  it('returns null for non-vbt_ prefixed key', async () => {
    const { validateApiKey } = await import('../api-key')
    const result = await validateApiKey('invalid-key')
    expect(result).toBeNull()
  })

  it('returns null for non-existent key', async () => {
    const { validateApiKey } = await import('../api-key')
    const result = await validateApiKey('vbt_nonexistent00000000000000000000000')
    expect(result).toBeNull()
  })

  it('returns ApiKeyData for valid key', async () => {
    const { validateApiKey, hashApiKey } = await import('../api-key')

    const key = 'vbt_validkey00000000000000000000000000'
    const hash = hashApiKey(key)

    await seedUser(currentDb.db, { id: 42, email: 'dev@test.cc', name: 'Dev' })
    await seedApiKey(currentDb.db, {
      userId: 42,
      name: 'Test Key',
      keyHash: hash,
      keyPrefix: 'vbt_validk',
      permissions: '["read","write"]',
    })

    const result = await validateApiKey(key)
    expect(result).not.toBeNull()
    expect(result!.name).toBe('Test Key')
    expect(result!.permissions).toEqual(['read', 'write'])
    expect(result!.userId).toBe(42)
    expect(result!.userRole).toBe('user')
  })

  it('returns null for inactive key', async () => {
    const { validateApiKey, hashApiKey } = await import('../api-key')

    seedUser(currentDb.db, { id: 7, email: 'inactive@test.cc', name: 'Inactive' })
    seedApiKey(currentDb.db, {
      userId: 7,
      name: 'Inactive Key',
      keyHash: hashApiKey('vbt_inactivekey00000000000000000000000'),
      keyPrefix: 'vbt_inacti',
      isActive: false,
    })

    const result = await validateApiKey('vbt_inactivekey00000000000000000000000')
    expect(result).toBeNull()
  })

  it('returns null for expired key', async () => {
    const { validateApiKey, hashApiKey } = await import('../api-key')

    seedUser(currentDb.db, { id: 8, email: 'expired@test.cc', name: 'Expired' })
    seedApiKey(currentDb.db, {
      userId: 8,
      name: 'Expired Key',
      keyHash: hashApiKey('vbt_expiredkey000000000000000000000000'),
      keyPrefix: 'vbt_expire',
      expiresAt: new Date('2020-01-01'),
    })

    const result = await validateApiKey('vbt_expiredkey000000000000000000000000')
    expect(result).toBeNull()
  })
})

describe('requireApiPermission', () => {
  it('passes when permission is in the list', async () => {
    const { requireApiPermission } = await import('../api-key')
    const apiKey = {
      id: 1, userId: 1, name: '', keyPrefix: '',
      permissions: ['read', 'write', 'delete'],
      rateLimit: 1000, windowSec: 3600, isActive: true, userRole: 'user',
    }
    expect(() => requireApiPermission(apiKey, 'read')).not.toThrow()
  })

  it('passes when permissions include wildcard', async () => {
    const { requireApiPermission } = await import('../api-key')
    const apiKey = {
      id: 1, userId: 1, name: '', keyPrefix: '',
      permissions: ['*'],
      rateLimit: 1000, windowSec: 3600, isActive: true, userRole: 'user',
    }
    expect(() => requireApiPermission(apiKey, 'anything')).not.toThrow()
  })

  it('accepts the quote correction proposal and apply permissions', async () => {
    const { validateApiKeyPermissions } = await import('../api-key')
    expect(validateApiKeyPermissions(['propose:quote-corrections', 'apply:quote-corrections'])).toEqual([
      'propose:quote-corrections', 'apply:quote-corrections',
    ])
  })

  it('accepts dedicated quote proposal permissions without quote write access', async () => {
    const { validateApiKeyPermissions, requireApiPermission } = await import('../api-key')
    const permissions = validateApiKeyPermissions(['propose:quotes', 'apply:quote-proposals'])
    expect(permissions).toEqual(['propose:quotes', 'apply:quote-proposals'])
    const key = { id: 1, userId: 1, name: '', keyPrefix: '', permissions, readRateLimit: 100, readWindowSec: 60, writeRateLimit: 100, writeWindowSec: 60, isActive: true, userRole: 'user', userName: 'Agent' }
    expect(() => requireApiPermission(key, 'propose:quotes')).not.toThrow()
    expect(() => requireApiPermission(key, 'write:quotes')).toThrow()
  })

  it('throws 403 when permission is missing', async () => {
    const { requireApiPermission } = await import('../api-key')
    const apiKey = {
      id: 1, userId: 1, name: '', keyPrefix: '',
      permissions: ['read'],
      rateLimit: 1000, windowSec: 3600, isActive: true, userRole: 'user',
    }
    expect(() => requireApiPermission(apiKey, 'admin')).toThrow()
  })

  it('keeps write and delete permissions independent', async () => {
    const { requireApiPermission } = await import('../api-key')
    const writeOnlyKey = {
      id: 1, userId: 1, name: '', keyPrefix: '',
      permissions: ['write:quotes'],
      readRateLimit: 1000, readWindowSec: 3600, writeRateLimit: 1000, writeWindowSec: 3600,
      isActive: true, userRole: 'user',
    }
    const deleteOnlyKey = { ...writeOnlyKey, permissions: ['delete:quotes'] }

    expect(() => requireApiPermission(writeOnlyKey, 'write:quotes')).not.toThrow()
    expect(() => requireApiPermission(writeOnlyKey, 'delete:quotes')).toThrow()
    expect(() => requireApiPermission(deleteOnlyKey, 'delete:quotes')).not.toThrow()
    expect(() => requireApiPermission(deleteOnlyKey, 'write:quotes')).toThrow()
  })
})

describe('validateApiKeyPermissions', () => {
  it('accepts the new delete scopes', async () => {
    const { validateApiKeyPermissions } = await import('../api-key')
    expect(validateApiKeyPermissions(['write:quotes', 'delete:quotes', 'social:delete'])).toEqual([
      'write:quotes',
      'delete:quotes',
      'social:delete',
    ])
  })

  it('rejects unknown permissions', async () => {
    const { validateApiKeyPermissions } = await import('../api-key')
    expect(() => validateApiKeyPermissions(['delete:everything'])).toThrow()
  })
})
