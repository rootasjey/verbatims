import { getHeader, type H3Event } from 'h3'
import { db, schema } from 'hub:db'

export type ThemeProposalAuditInput = {
  proposalId?: number | null
  action: string
  outcome: string
  digest?: string | null
  actorUserId?: number | null
  apiKeyId?: number | null
  requestId?: string | null
  applicationId?: string | null
  reason?: string | null
}

export function requestAuditId(event: H3Event): string {
  const value = getHeader(event, 'x-request-id') || getHeader(event, 'cf-ray')
  const requestId = typeof value === 'string' ? value.trim().replace(/[\r\n\0]/g, '').slice(0, 200) : ''
  return requestId || crypto.randomUUID()
}

export async function writeThemeProposalAudit(input: ThemeProposalAuditInput) {
  await db.insert(schema.themeProposalAudit).values({
    proposalId: input.proposalId ?? null,
    action: input.action,
    outcome: input.outcome,
    digest: input.digest ?? null,
    actorUserId: input.actorUserId ?? null,
    apiKeyId: input.apiKeyId ?? null,
    requestId: input.requestId ?? null,
    applicationId: input.applicationId ?? null,
    reason: input.reason?.slice(0, 1000) ?? null,
  }).run()
}
