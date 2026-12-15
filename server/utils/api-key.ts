import { db, schema } from 'hub:db'
import { eq } from 'drizzle-orm'
import { sha256 } from '@noble/hashes/sha2.js'

const API_KEY_PREFIX = 'vbt_'

export const API_KEY_PERMISSIONS = [
  'read',
  'write:quotes',
  'delete:quotes',
  // Legacy quote writes are upgraded by migration 0057; new keys can grant each
  // provenance capability independently, including author/reference assignment.
  'read:provenance',
  'write:sources',
  'delete:sources',
  'write:occurrences',
  'delete:occurrences',
  'write:attributions',
  'delete:attributions',
  'assign:authors',
  'assign:references',
  'write:authors',
  'delete:authors',
  'write:references',
  'delete:references',
  'write:collections',
  'delete:collections',
  'social:read',
  'social:write',
  'social:delete',
  'admin:themes',
  'read:themes',
  'propose:theme-proposals',
  'apply:approved-theme-proposals',
  'delete:themes',
  'propose:quote-corrections',
  'apply:quote-corrections',
  'propose:quotes',
  'apply:quote-proposals',
  '*',
] as const

export function validateApiKeyPermissions(permissions: unknown): string[] {
  if (!Array.isArray(permissions)) {
    throwServer(400, 'Permissions must be an array')
  }

  const invalid = permissions.filter(permission => typeof permission !== 'string' || !API_KEY_PERMISSIONS.includes(permission as typeof API_KEY_PERMISSIONS[number]))
  if (invalid.length > 0) {
    throwServer(400, `Invalid permissions: ${invalid.join(', ')}`)
  }

  return permissions as string[]
}

export function validateSelfManagedApiKeyPermissions(permissions: unknown, userRole: string): string[] {
  const validated = validateApiKeyPermissions(permissions)
  if (!['moderator', 'admin'].includes(userRole)
    && validated.some(permission => permission === '*' || permission === 'apply:approved-theme-proposals')) {
    throwServer(403, 'Only moderators or admins can grant wildcard or theme application permissions')
  }
  return validated
}

export function generateApiKey(): { plainKey: string; keyHash: string; keyPrefix: string } {
  const bytes = new Uint8Array(32)
  crypto.getRandomValues(bytes)
  const hex = Array.from(bytes).map((b: number) => b.toString(16).padStart(2, '0')).join('')
  const plainKey = `${API_KEY_PREFIX}${hex}`
  const keyHash = hashApiKey(plainKey)
  const keyPrefix = plainKey.slice(0, 10)
  return { plainKey, keyHash, keyPrefix }
}

export function hashApiKey(key: string): string {
  const hash = sha256(new TextEncoder().encode(key))
  return Array.from(hash).map((b: number) => b.toString(16).padStart(2, '0')).join('')
}

export interface ApiKeyData {
  id: number
  userId: number
  name: string
  keyPrefix: string
  permissions: string[]
  readRateLimit: number
  readWindowSec: number
  writeRateLimit: number
  writeWindowSec: number
  isActive: boolean
  userRole: string
  userName: string | null
}

export async function validateApiKey(key: string): Promise<ApiKeyData | null> {
  if (!key.startsWith(API_KEY_PREFIX)) return null

  const keyHash = hashApiKey(key)

  const result = await db
    .select({
      id: schema.apiKeys.id,
      userId: schema.apiKeys.userId,
      name: schema.apiKeys.name,
      keyPrefix: schema.apiKeys.keyPrefix,
      permissions: schema.apiKeys.permissions,
      readRateLimit: schema.apiKeys.readRateLimit,
      readWindowSec: schema.apiKeys.readWindowSec,
      writeRateLimit: schema.apiKeys.writeRateLimit,
      writeWindowSec: schema.apiKeys.writeWindowSec,
      isActive: schema.apiKeys.isActive,
      expiresAt: schema.apiKeys.expiresAt,
      userRole: schema.users.role,
      userName: schema.users.name,
    })
    .from(schema.apiKeys)
    .innerJoin(schema.users, eq(schema.apiKeys.userId, schema.users.id))
    .where(eq(schema.apiKeys.keyHash, keyHash))
    .get()

  if (!result) return null
  if (!result.isActive) return null
  if (result.expiresAt && new Date(result.expiresAt).getTime() < Date.now()) return null

  db.update(schema.apiKeys)
    .set({ lastUsedAt: new Date() })
    .where(eq(schema.apiKeys.id, result.id))
    .run()
    .catch(() => {})

  return {
    id: result.id,
    userId: result.userId,
    name: result.name,
    keyPrefix: result.keyPrefix,
    permissions: JSON.parse(result.permissions!) as string[],
    readRateLimit: result.readRateLimit,
    readWindowSec: result.readWindowSec,
    writeRateLimit: result.writeRateLimit,
    writeWindowSec: result.writeWindowSec,
    isActive: result.isActive,
    userRole: result.userRole!,
    userName: result.userName,
  }
}

export function requireApiPermission(apiKey: ApiKeyData, permission: string): void {
  if (!hasApiPermission(apiKey, permission)) {
    throwServer(403, `API key missing required permission: ${permission}`)
  }
}

export function requireExplicitApiPermission(apiKey: ApiKeyData, permission: string): void {
  if (!apiKey.permissions.includes(permission)) {
    throwServer(403, `API key must have the explicit ${permission} permission`)
  }
}

export function hasApiPermission(apiKey: ApiKeyData, permission: string): boolean {
  return apiKey.permissions.includes('*') || apiKey.permissions.includes(permission)
}

export function requireApiKeyRole(apiKey: ApiKeyData, ...roles: string[]): void {
  if (!roles.includes(apiKey.userRole)) {
    throwServer(403, `API key requires one of these roles: ${roles.join(', ')}`)
  }
}
