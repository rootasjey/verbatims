import { db, schema } from 'hub:db'
import { eq } from 'drizzle-orm'
import { generateApiKey, validateApiKeyPermissions } from '~~/server/utils/api-key'

export default defineEventHandler(async (event) => {
  const { user } = await requireAdmin(event)

  const body = await readBody<{ name: string; user_id?: number; tier?: string; permissions?: string[]; readRateLimit?: number; readWindowSec?: number; writeRateLimit?: number; writeWindowSec?: number }>(event)
  if (!body || typeof body.name !== 'string' || body.name.trim().length === 0) {
    throwServer(400, 'Name is required')
  }

  const name = body.name.trim()
  const ownerId = body.user_id === undefined ? user.id : Number(body.user_id)
  if (!Number.isSafeInteger(ownerId) || ownerId < 1) throwServer(400, 'Invalid API key owner')
  const owner = await db.select({ id: schema.users.id, isActive: schema.users.isActive }).from(schema.users)
    .where(eq(schema.users.id, ownerId)).get()
  if (!owner) throwServer(404, 'API key owner not found')
  if (!owner.isActive) throwServer(400, 'API key owner must be an active account')
  const tier = body.tier === 'pro' || body.tier === 'enterprise' ? body.tier : 'free'
  const permissions = body.permissions === undefined
    ? ['read']
    : validateApiKeyPermissions(body.permissions)
  const readRateLimit = typeof body.readRateLimit === 'number' ? body.readRateLimit : 1000
  const readWindowSec = typeof body.readWindowSec === 'number' ? body.readWindowSec : 3600
  const writeRateLimit = typeof body.writeRateLimit === 'number' ? body.writeRateLimit : 1000
  const writeWindowSec = typeof body.writeWindowSec === 'number' ? body.writeWindowSec : 3600

  const { plainKey, keyHash, keyPrefix } = generateApiKey()

  const result = await db.insert(schema.apiKeys).values({
    userId: ownerId,
    name,
    keyHash,
    keyPrefix,
    tier,
    permissions: JSON.stringify(permissions),
    readRateLimit,
    readWindowSec,
    writeRateLimit,
    writeWindowSec,
  }).returning().get()

  return {
    success: true,
    data: {
      id: result.id,
      name: result.name,
      keyPrefix: result.keyPrefix,
      tier: result.tier,
      permissions,
      readRateLimit: result.readRateLimit,
      readWindowSec: result.readWindowSec,
      writeRateLimit: result.writeRateLimit,
      writeWindowSec: result.writeWindowSec,
      isActive: result.isActive,
      createdAt: result.createdAt,
      plainKey,
    },
  }
})
