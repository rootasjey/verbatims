import { z } from 'zod'
import { isTroncheAvatarUrl } from '../utils/avatar'
import { normalizeTimecode } from '../../shared/utils/timecode'

export const validLanguages = [
  'en', 'fr', 'es', 'de', 'it', 'pt', 'ru', 'ja', 'zh', 'la', 'ar', 'ko',
] as const

const nullablePositiveInt = z.preprocess((val) => {
  if (val === null || val === undefined) return null
  const n = typeof val === 'number' ? val : Number(val)
  return Number.isFinite(n) && n > 0 ? n : null
}, z.number().int().positive().nullable())

const positiveInt = z.preprocess((val) => {
  const n = typeof val === 'number' ? val : Number(val)
  return Number.isFinite(n) && n > 0 ? n : undefined
}, z.number().int().positive())

const imageUrlField = z.string().refine(
  (val) => {
    if (val.startsWith('/blob/')) return true
    try { new URL(val); return true } catch { return false }
  },
  { message: 'Must be a valid URL or a /blob/ path' },
).optional().nullable()

const imageAttributionFields = {
  image_alt: z.string().max(500).trim().optional().nullable(),
  image_credit: z.string().max(500).trim().optional().nullable(),
  image_source_url: z.string().url().optional().nullable(),
  image_license: z.string().max(250).trim().optional().nullable(),
  image_date: z.string().max(100).trim().optional().nullable(),
  image_location: z.string().max(200).trim().optional().nullable(),
}

const imageAttributionStatusFields = {
  image_credit_status: z.enum(['creator_known', 'source_known', 'unknown']).optional().nullable(),
  image_license_status: z.enum(['documented', 'undocumented', 'territory_limited']).optional().nullable(),
}

const provenanceStatus = z.enum(['unverified', 'manually_verified', 'externally_verified', 'disputed'])

const quoteAttributionsPayloadSchema = z.array(z.object({
  author_id: nullablePositiveInt.optional().default(null),
  reference_id: nullablePositiveInt.optional().default(null),
  is_primary: z.boolean().optional().default(false),
  status: provenanceStatus.optional(),
  notes: z.string().max(5000).trim().optional().nullable(),
})).min(1).refine(
  attributions => attributions.filter(attribution => attribution.is_primary).length === 1,
  { message: 'A quote requires exactly one primary attribution' },
)

const quoteAttributionsUpdatePayloadSchema = z.array(z.object({
  author_id: nullablePositiveInt.optional(),
  reference_id: nullablePositiveInt.optional(),
  is_primary: z.boolean().optional().default(false),
  status: provenanceStatus.optional(),
  notes: z.string().max(5000).trim().optional().nullable(),
})).min(1).refine(
  attributions => attributions.filter(attribution => attribution.is_primary).length === 1,
  { message: 'A quote requires exactly one primary attribution' },
)

const quoteSourceFieldsSchema = z.object({
  source_type: z.string().max(100).trim().optional().default('manual'),
  source_medium: z.enum(['book', 'web_page', 'transcript', 'audio', 'audiovisual', 'document', 'other']).optional().nullable(),
  source_url: z.string().url().optional().nullable(),
  label: z.string().max(200).trim().optional().nullable(),
  translator_name: z.string().max(200).trim().optional().nullable(),
  locator_type: z.enum(['page', 'chapter', 'timecode']).optional().nullable(),
  locator_value: z.string().max(250).trim().optional().nullable(),
  notes: z.string().max(5000).trim().optional().nullable(),
})

const quoteSourceSnapshotSchema = z.object({
  id: positiveInt,
  attribution_id: nullablePositiveInt,
  occurrence_id: nullablePositiveInt,
  source_type: z.string().max(100),
  source_medium: z.enum(['book', 'web_page', 'transcript', 'audio', 'audiovisual', 'document', 'other']).nullable(),
  source_url: z.string().nullable(),
  label: z.string().nullable(),
  locator_type: z.enum(['page', 'chapter', 'timecode']).nullable(),
  locator_value: z.string().nullable(),
  translator_name: z.string().nullable(),
  verification_status: provenanceStatus,
  verified_by: nullablePositiveInt,
  verified_at: z.string().datetime().nullable(),
  notes: z.string().nullable(),
  is_primary: z.boolean(),
})

const quoteSourceInputSchema = quoteSourceFieldsSchema.superRefine((source, context) => {
  if (!source.source_url && !source.label) {
    context.addIssue({ code: 'custom', message: 'A source requires a URL or label', path: ['source_url'] })
  }

  if (Boolean(source.locator_type) !== Boolean(source.locator_value)) {
    context.addIssue({ code: 'custom', message: 'A locator requires both a type and value', path: ['locator_value'] })
  }

  if (source.locator_type === 'timecode' && source.locator_value && !normalizeTimecode(source.locator_value)) {
    context.addIssue({ code: 'custom', message: 'Use MM:SS or HH:MM:SS with seconds below 60', path: ['locator_value'] })
  }
}).transform((source) => ({
  ...source,
  label: source.label || null,
  source_url: source.source_url || null,
  translator_name: source.translator_name || null,
  locator_value: source.locator_type === 'timecode' && source.locator_value
    ? normalizeTimecode(source.locator_value)
    : source.locator_value || null,
  notes: source.notes || null,
}))

const attributionOrInlineEntity = (data: { attributions: Array<{ author_id?: number | null, reference_id?: number | null }>, new_author?: unknown, new_reference?: unknown }, allowUnspecifiedIds = false) =>
  data.attributions.every(attribution => attribution.author_id != null || attribution.reference_id != null
    || (allowUnspecifiedIds && (attribution.author_id === undefined || attribution.reference_id === undefined)))
    || !!data.new_author
    || !!data.new_reference

export const createQuoteSchema = z.object({
  name: z.string().min(2).max(4000).trim(),
  language: z.enum(validLanguages).optional(),
  attributions: quoteAttributionsPayloadSchema.transform(attributions => attributions.map(attribution => ({ ...attribution, status: attribution.status ?? 'unverified' }))),
  sources: z.array(quoteSourceInputSchema).max(10).optional(),
  new_author: z.object({
    name: z.string().min(1).max(200).trim(),
    is_fictional: z.boolean().optional().default(false),
    job: z.string().max(200).trim().optional().nullable(),
    description: z.string().max(5000).trim().optional().nullable(),
  }).optional(),
  new_reference: z.object({
    name: z.string().min(1).max(200).trim(),
    primary_type: z.string().min(1).max(100).trim().optional().default('other'),
    original_language: z.string().min(1).max(10).trim().optional().default('en'),
    description: z.string().max(5000).trim().optional().nullable(),
    release_date: z.string().max(50).trim().optional().nullable(),
  }).optional(),
  tags: z.array(z.union([z.number(), z.string()])).max(20).optional(),
}).strict().refine(attributionOrInlineEntity, { message: 'An attribution requires an author or reference' })

export const updateQuoteSchema = z.object({
  name: z.string().min(2).max(3000).trim().optional(),
  language: z.enum(validLanguages).optional(),
  source_type: z.string().max(100).trim().nullable().optional(),
  source_url: z.string().url().nullable().optional(),
  attributions: quoteAttributionsUpdatePayloadSchema.optional(),
  sources: z.array(z.object({
    id: positiveInt.optional(),
    attribution_id: nullablePositiveInt.optional(),
    occurrence_id: nullablePositiveInt.optional(),
    source_type: z.string().min(1).max(100).optional(),
    source_medium: z.enum(['book', 'web_page', 'transcript', 'audio', 'audiovisual', 'document', 'other']).optional().nullable(),
    source_url: z.string().url().optional().nullable(),
    label: z.string().max(200).optional().nullable(),
    locator_type: z.enum(['page', 'chapter', 'timecode']).optional().nullable(),
    locator_value: z.string().max(250).optional().nullable(),
    translator_name: z.string().max(200).optional().nullable(),
    verification_status: provenanceStatus.optional(),
    notes: z.string().max(5000).optional().nullable(),
    is_primary: z.boolean().optional(),
  }).superRefine((source, context) => {
    if (Boolean(source.locator_type) !== Boolean(source.locator_value)) {
      context.addIssue({ code: 'custom', message: 'A locator requires both a type and value', path: ['locator_value'] })
    }
    if (source.locator_type === 'timecode' && source.locator_value && !normalizeTimecode(source.locator_value)) {
      context.addIssue({ code: 'custom', message: 'Use MM:SS or HH:MM:SS with seconds below 60', path: ['locator_value'] })
    }
  }).transform((source) => {
    if (source.id !== undefined) return { ...source, source_type: source.source_type ?? 'manual' }
    return {
      ...source,
      source_type: source.source_type?.trim() || 'manual',
      label: source.label?.trim() || null,
      locator_value: source.locator_value?.trim() || null,
      translator_name: source.translator_name?.trim() || null,
      notes: source.notes?.trim() || null,
    }
  }).superRefine((source, context) => {
    if (source.id === undefined && Boolean(source.locator_type) !== Boolean(source.locator_value)) {
      context.addIssue({ code: 'custom', message: 'A locator requires both a type and value', path: ['locator_value'] })
    }
    if (source.id === undefined && !source.source_url && !source.label) {
      context.addIssue({ code: 'custom', message: 'A source requires a URL or label', path: ['source_url'] })
    }
  })).superRefine((sources, context) => {
    const addedSourceCount = sources.filter(source => source.id === undefined).length
    if (addedSourceCount > 10) {
      context.addIssue({ code: 'custom', message: 'A quote update can add at most 10 sources', path: [] })
    }
  }).optional(),
  source_snapshot_ids: z.array(positiveInt).optional(),
  source_snapshot: z.array(quoteSourceSnapshotSchema).optional(),
  delete_source_ids: z.array(positiveInt).optional(),
  new_author: z.object({
    name: z.string().min(1).max(200).trim(),
    is_fictional: z.boolean().optional().default(false),
  }).optional(),
  new_reference: z.object({
    name: z.string().min(1).max(200).trim(),
    primary_type: z.string().min(1).max(100).trim().optional().default('other'),
    original_language: z.string().min(1).max(10).trim().optional().default('en'),
  }).optional(),
}).strict().refine(
  data => !data.attributions || attributionOrInlineEntity({ ...data, attributions: data.attributions }, true),
  { message: 'An attribution requires an author or reference' },
).refine(
  data => !data.delete_source_ids?.length || Boolean(data.sources && data.source_snapshot_ids),
  { message: 'Source deletions require the original source snapshot and source list' },
).refine(
  data => !data.delete_source_ids || data.delete_source_ids.every(id => data.source_snapshot_ids?.includes(id)),
  { message: 'Only sources from the original snapshot may be deleted' },
)

export const createV1QuoteSchema = createQuoteSchema.strict()

export const updateV1QuoteSchema = z.object({
  name: z.string().min(2).max(3000).trim().optional(),
  language: z.enum(validLanguages).optional(),
  source_type: z.string().max(100).trim().nullable().optional(),
  source_url: z.string().url().nullable().optional(),
  attributions: quoteAttributionsPayloadSchema.optional(),
  new_author: z.object({
    name: z.string().min(1).max(200).trim(),
    is_fictional: z.boolean().optional().default(false),
  }).optional(),
  new_reference: z.object({
    name: z.string().min(1).max(200).trim(),
    primary_type: z.string().min(1).max(100).trim().optional().default('other'),
    original_language: z.string().min(1).max(10).trim().optional().default('en'),
  }).optional(),
}).strict().refine(
  data => !data.attributions || attributionOrInlineEntity({ ...data, attributions: data.attributions }),
  { message: 'An attribution requires an author or reference' },
)

const quoteAttributionFields = z.object({
  author_id: nullablePositiveInt.optional().default(null),
  reference_id: nullablePositiveInt.optional().default(null),
  is_primary: z.boolean().optional().default(false),
  status: provenanceStatus.optional().default('unverified'),
  notes: z.string().max(5000).trim().optional().nullable(),
})

export const createQuoteAttributionSchema = quoteAttributionFields.refine(
  data => data.author_id !== null || data.reference_id !== null,
  { message: 'An attribution requires an author or reference' },
)

export const updateQuoteAttributionSchema = quoteAttributionFields.partial()

export const createQuoteSourceSchema = z.object({
  attribution_id: nullablePositiveInt.optional().default(null),
  occurrence_id: nullablePositiveInt.optional().default(null),
  source_type: z.string().min(1).max(100).trim(),
  source_medium: z.enum(['book', 'web_page', 'transcript', 'audio', 'audiovisual', 'document', 'other']).optional().nullable(),
  source_url: z.string().url().optional().nullable(),
  label: z.string().max(200).trim().optional().nullable(),
  locator_type: z.enum(['page', 'chapter', 'timecode']).optional().nullable(),
  locator_value: z.string().max(250).trim().optional().nullable(),
  translator_name: z.string().max(200).trim().optional().nullable(),
  verification_status: provenanceStatus.optional().default('unverified'),
  notes: z.string().max(5000).trim().optional().nullable(),
  is_primary: z.boolean().optional().default(false),
}).superRefine((source, context) => {
  if (Boolean(source.locator_type) !== Boolean(source.locator_value)) {
    context.addIssue({ code: 'custom', message: 'A locator requires both a type and value', path: ['locator_value'] })
  }

  if (source.locator_type === 'timecode' && source.locator_value && !normalizeTimecode(source.locator_value)) {
    context.addIssue({ code: 'custom', message: 'Use MM:SS or HH:MM:SS with seconds below 60', path: ['locator_value'] })
  }
}).transform(source => ({
  ...source,
  label: source.label || null,
  source_url: source.source_url || null,
  locator_value: source.locator_type === 'timecode' && source.locator_value
    ? normalizeTimecode(source.locator_value)
    : source.locator_value || null,
  notes: source.notes || null,
}))

export const updateQuoteSourceSchema = quoteSourceFieldsSchema.partial().extend({
  source_type: z.string().min(1).max(100).trim().optional(),
  attribution_id: nullablePositiveInt.optional(),
  occurrence_id: nullablePositiveInt.optional(),
  verification_status: provenanceStatus.optional(),
  is_primary: z.boolean().optional(),
}).superRefine((source, context) => {
  if (source.locator_type !== undefined && source.locator_value !== undefined
    && Boolean(source.locator_type) !== Boolean(source.locator_value)) {
    context.addIssue({ code: 'custom', message: 'A locator requires both a type and value', path: ['locator_value'] })
  }

  if (source.locator_type === 'timecode' && source.locator_value && !normalizeTimecode(source.locator_value)) {
    context.addIssue({ code: 'custom', message: 'Use MM:SS or HH:MM:SS with seconds below 60', path: ['locator_value'] })
  }
}).transform(source => ({
  ...source,
  locator_value: source.locator_type === 'timecode' && source.locator_value
    ? normalizeTimecode(source.locator_value)
    : source.locator_value,
}))

const quoteOccurrenceFields = z.object({
  attribution_id: nullablePositiveInt.optional().default(null),
  author_id: nullablePositiveInt.optional().default(null),
  reference_id: nullablePositiveInt.optional().default(null),
  occurrence_type: z.enum(['origin', 'quotation', 'adaptation', 'performance', 'other']).optional().default('quotation'),
  occurred_at: z.string().max(40).trim().optional().nullable(),
  date_notes: z.string().max(500).trim().optional().nullable(),
  context: z.string().max(5000).trim().optional().nullable(),
  excerpt: z.string().max(10000).trim().optional().nullable(),
  notes: z.string().max(5000).trim().optional().nullable(),
})

export const createQuoteOccurrenceSchema = quoteOccurrenceFields
export const updateQuoteOccurrenceSchema = quoteOccurrenceFields.partial()
export const updateQuoteOccurrenceRequestSchema = updateQuoteOccurrenceSchema.extend({ occurrence_id: positiveInt })

const quoteReviewChecksSchema = z.object({
  witness: z.boolean(),
  text: z.boolean(),
  context: z.boolean(),
  attribution: z.boolean(),
  translation: z.boolean(),
})

export const moderateQuoteSchema = z.object({
  action: z.enum(['approve', 'reject']),
  rejection_reason: z.string().max(2000).trim().optional().nullable(),
  review_checks: quoteReviewChecksSchema.optional(),
})

export const createCollectionSchema = z.object({
  name: z.string().min(2).max(100).trim(),
  description: z.string().max(500).trim().optional().nullable(),
  is_public: z.boolean().optional().default(true),
})

export const updateCollectionSchema = z.object({
  name: z.string().min(2).max(100).trim().optional(),
  description: z.string().max(500).trim().optional().nullable(),
  is_public: z.boolean().optional(),
})

export const updateProfileSchema = z.object({
  name: z.string().min(1).max(100).trim().optional(),
  bio: z.string().max(5000).trim().optional().nullable(),
  avatar_url: z.string().url().max(2048).refine(isTroncheAvatarUrl, 'Must be a Tronche avatar URL').optional(),
})

export const createAuthorSchema = z.object({
  name: z.string().min(2).max(200).trim(),
  is_fictional: z.boolean().optional().default(false),
  job: z.string().max(200).trim().optional().nullable(),
  description: z.string().max(5000).trim().optional().nullable(),
  translations: z.object({
    en: z.object({ job: z.string().max(200).trim().optional().nullable(), description: z.string().max(5000).trim().optional().nullable() }).optional(),
    fr: z.object({ job: z.string().max(200).trim().optional().nullable(), description: z.string().max(5000).trim().optional().nullable() }).optional(),
  }).optional(),
  birth_date: z.string().max(50).trim().optional().nullable(),
  birth_year: z.number().int().min(1).max(999999).optional().nullable(),
  birth_era: z.enum(['bce', 'ce']).optional(),
  birth_month: z.number().int().min(1).max(12).optional().nullable(),
  birth_day: z.number().int().min(1).max(31).optional().nullable(),
  birth_is_approximate: z.boolean().optional(),
  birth_calendar: z.literal('gregorian-proleptic').optional(),
  birth_location: z.string().max(200).trim().optional().nullable(),
  death_date: z.string().max(50).trim().optional().nullable(),
  death_year: z.number().int().min(1).max(999999).optional().nullable(),
  death_era: z.enum(['bce', 'ce']).optional(),
  death_month: z.number().int().min(1).max(12).optional().nullable(),
  death_day: z.number().int().min(1).max(31).optional().nullable(),
  death_is_approximate: z.boolean().optional(),
  death_calendar: z.literal('gregorian-proleptic').optional(),
  death_location: z.string().max(200).trim().optional().nullable(),
  image_url: imageUrlField,
  ...imageAttributionFields,
  ...imageAttributionStatusFields,
  socials: z.record(z.string(), z.string()).optional().nullable(),
})

export const createReferenceSchema = z.object({
  name: z.string().min(2).max(200).trim(),
  primary_type: z.string().min(1).max(100).trim(),
  secondary_type: z.string().max(100).trim().optional().nullable(),
  description: z.string().max(5000).trim().optional().nullable(),
  translations: z.object({
    en: z.object({ name: z.string().max(200).trim().optional().nullable(), description: z.string().max(5000).trim().optional().nullable() }).optional(),
    fr: z.object({ name: z.string().max(200).trim().optional().nullable(), description: z.string().max(5000).trim().optional().nullable() }).optional(),
  }).optional(),
  release_date: z.string().max(50).trim().optional().nullable(),
  original_language: z.enum(validLanguages).optional().nullable(),
  image_url: imageUrlField,
  ...imageAttributionFields,
  ...imageAttributionStatusFields,
  urls: z.record(z.string(), z.unknown()).optional().nullable(),
})

export const createTagSchema = z.object({
  name: z.string().min(1).max(120).trim(),
  color: z.string().regex(/^#?[0-9A-Fa-f]{3,8}$/, 'Invalid hex color').optional().nullable(),
  description: z.string().max(2000).trim().optional().nullable(),
  category: z.string().max(120).trim().optional().nullable(),
})

export const updateTagSchema = z.object({
  name: z.string().min(1).max(120).trim().optional(),
  color: z.string().regex(/^#?[0-9A-Fa-f]{3,8}$/, 'Invalid hex color').optional().nullable(),
  description: z.string().max(2000).trim().optional().nullable(),
  category: z.string().max(120).trim().optional().nullable(),
})

export const updateAuthorSchema = z.object({
  name: z.string().min(2).max(200).trim().optional(),
  is_fictional: z.boolean().optional(),
  job: z.string().max(200).trim().optional().nullable(),
  description: z.string().max(5000).trim().optional().nullable(),
  translations: z.object({
    en: z.object({ job: z.string().max(200).trim().optional().nullable(), description: z.string().max(5000).trim().optional().nullable() }).optional(),
    fr: z.object({ job: z.string().max(200).trim().optional().nullable(), description: z.string().max(5000).trim().optional().nullable() }).optional(),
  }).optional(),
  birth_date: z.string().max(50).trim().optional().nullable(),
  birth_year: z.number().int().min(1).max(999999).optional().nullable(),
  birth_era: z.enum(['bce', 'ce']).optional(),
  birth_month: z.number().int().min(1).max(12).optional().nullable(),
  birth_day: z.number().int().min(1).max(31).optional().nullable(),
  birth_is_approximate: z.boolean().optional(),
  birth_calendar: z.literal('gregorian-proleptic').optional(),
  birth_location: z.string().max(200).trim().optional().nullable(),
  death_date: z.string().max(50).trim().optional().nullable(),
  death_year: z.number().int().min(1).max(999999).optional().nullable(),
  death_era: z.enum(['bce', 'ce']).optional(),
  death_month: z.number().int().min(1).max(12).optional().nullable(),
  death_day: z.number().int().min(1).max(31).optional().nullable(),
  death_is_approximate: z.boolean().optional(),
  death_calendar: z.literal('gregorian-proleptic').optional(),
  death_location: z.string().max(200).trim().optional().nullable(),
  image_url: imageUrlField,
  ...imageAttributionFields,
  ...imageAttributionStatusFields,
  socials: z.record(z.string(), z.string()).optional().nullable(),
})

export const updateReferenceSchema = z.object({
  name: z.string().min(2).max(200).trim().optional(),
  primary_type: z.string().min(1).max(100).trim().optional(),
  secondary_type: z.string().max(100).trim().optional().nullable(),
  description: z.string().max(5000).trim().optional().nullable(),
  translations: z.object({
    en: z.object({ name: z.string().max(200).trim().optional().nullable(), description: z.string().max(5000).trim().optional().nullable() }).optional(),
    fr: z.object({ name: z.string().max(200).trim().optional().nullable(), description: z.string().max(5000).trim().optional().nullable() }).optional(),
  }).optional(),
  release_date: z.string().max(50).trim().optional().nullable(),
  original_language: z.enum(validLanguages).optional().nullable(),
  image_url: imageUrlField,
  ...imageAttributionFields,
  ...imageAttributionStatusFields,
  urls: z.record(z.string(), z.unknown()).optional().nullable(),
})

export const paginationSchema = z.object({
  page: z.coerce.number().int().positive().optional().default(1),
  limit: z.coerce.number().int().positive().max(100).optional().default(20),
})
