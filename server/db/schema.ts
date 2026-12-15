import { sqliteTable, text, integer, index, uniqueIndex, primaryKey } from 'drizzle-orm/sqlite-core'
import { sql } from 'drizzle-orm'
import { SOCIAL_PLATFORMS } from '#shared/constants/social'
import { SOCIAL_QUEUE_STATUSES, SOCIAL_POST_STATUSES } from '#shared/constants/social'
import {
  ENRICHMENT_ENTITY_TYPES,
  ENRICHMENT_JOB_REASONS,
  ENRICHMENT_JOB_STATUSES,
  ENRICHMENT_TRIGGER_SOURCES,
  ENRICHMENT_VERIFICATION_STATUSES,
} from '#shared/constants/enrichment'
import { HARVEST_SOURCE_TYPES, HARVEST_LOG_STATUSES } from '#shared/constants/harvest'

export const users = sqliteTable('users', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  email: text('email').notNull().unique(),
  name: text('name').notNull(),
  password: text('password').notNull(),
  avatarUrl: text('avatar_url'),
  role: text('role', { enum: ['user', 'moderator', 'admin'] }).default('user'),
  isActive: integer('is_active', { mode: 'boolean' }).default(true),
  emailVerified: integer('email_verified', { mode: 'boolean' }).default(false),
  biography: text('biography'),
  job: text('job'),
  language: text('language').default('en'),
  preferredContentLanguage: text('preferred_content_language').default('all'),
  location: text('location').default('On Earth'),
  socials: text('socials').default('[]'), // JSON string
  lastLoginAt: integer('last_login_at', { mode: 'timestamp' }).default(sql`CURRENT_TIMESTAMP`),
  createdAt: integer('created_at', { mode: 'timestamp' }).default(sql`CURRENT_TIMESTAMP`),
  updatedAt: integer('updated_at', { mode: 'timestamp' }).default(sql`CURRENT_TIMESTAMP`),
}, (table) => ({
  emailIdx: index('idx_users_email').on(table.email),
  roleIdx: index('idx_users_role').on(table.role),
}))

export const authors = sqliteTable('authors', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  name: text('name').notNull(),
  isFictional: integer('is_fictional', { mode: 'boolean' }).default(false),
  birthDate: text('birth_date'), // SQLite doesn't have DATE type, usually text
  birthYear: integer('birth_year'),
  birthEra: text('birth_era', { enum: ['bce', 'ce'] }).default('ce'),
  birthMonth: integer('birth_month'),
  birthDay: integer('birth_day'),
  birthIsApproximate: integer('birth_is_approximate', { mode: 'boolean' }).default(false),
  birthCalendar: text('birth_calendar').default('gregorian-proleptic'),
  birthLocation: text('birth_location'),
  deathDate: text('death_date'),
  deathYear: integer('death_year'),
  deathEra: text('death_era', { enum: ['bce', 'ce'] }).default('ce'),
  deathMonth: integer('death_month'),
  deathDay: integer('death_day'),
  deathIsApproximate: integer('death_is_approximate', { mode: 'boolean' }).default(false),
  deathCalendar: text('death_calendar').default('gregorian-proleptic'),
  deathLocation: text('death_location'),
  job: text('job'),
  description: text('description'),
  imageUrl: text('image_url'),
  imageAlt: text('image_alt'),
  imageCredit: text('image_credit'),
  imageCreditStatus: text('image_credit_status', { enum: ['creator_known', 'source_known', 'unknown'] }),
  imageSourceUrl: text('image_source_url'),
  imageLicense: text('image_license'),
  imageLicenseStatus: text('image_license_status', { enum: ['documented', 'undocumented', 'territory_limited'] }),
  imageDate: text('image_date'),
  imageLocation: text('image_location'),
  socials: text('socials').default('[]'),
  viewsCount: integer('views_count').default(0),
  likesCount: integer('likes_count').default(0),
  sharesCount: integer('shares_count').default(0),
  createdAt: integer('created_at', { mode: 'timestamp' }).default(sql`CURRENT_TIMESTAMP`),
  updatedAt: integer('updated_at', { mode: 'timestamp' }).default(sql`CURRENT_TIMESTAMP`),
}, (table) => ({
  nameIdx: index('idx_authors_name').on(table.name),
}))

export const quoteReferences = sqliteTable('quote_references', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  name: text('name').notNull(),
  originalLanguage: text('original_language').default('en'),
  releaseDate: text('release_date'),
  description: text('description'),
  primaryType: text('primary_type', { enum: ['film', 'book', 'tv_series', 'music', 'speech', 'podcast', 'interview', 'documentary', 'media_stream', 'writings', 'video_game', 'other'] }).notNull(),
  secondaryType: text('secondary_type'),
  imageUrl: text('image_url'),
  imageAlt: text('image_alt'),
  imageCredit: text('image_credit'),
  imageCreditStatus: text('image_credit_status', { enum: ['creator_known', 'source_known', 'unknown'] }),
  imageSourceUrl: text('image_source_url'),
  imageLicense: text('image_license'),
  imageLicenseStatus: text('image_license_status', { enum: ['documented', 'undocumented', 'territory_limited'] }),
  imageDate: text('image_date'),
  imageLocation: text('image_location'),
  urls: text('urls').default('[]'),
  viewsCount: integer('views_count').default(0),
  likesCount: integer('likes_count').default(0),
  sharesCount: integer('shares_count').default(0),
  createdAt: integer('created_at', { mode: 'timestamp' }).default(sql`CURRENT_TIMESTAMP`),
  updatedAt: integer('updated_at', { mode: 'timestamp' }).default(sql`CURRENT_TIMESTAMP`),
}, (table) => ({
  typeIdx: index('idx_references_type').on(table.primaryType),
}))

export const authorTranslations = sqliteTable('author_translations', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  authorId: integer('author_id').notNull().references(() => authors.id, { onDelete: 'cascade' }),
  language: text('language').notNull(),
  job: text('job'),
  description: text('description'),
}, (table) => ({
  authorIdx: index('idx_author_translations_author').on(table.authorId),
  uniqueAuthorLanguage: uniqueIndex('idx_author_translations_unique').on(table.authorId, table.language),
}))

export const referenceTranslations = sqliteTable('reference_translations', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  referenceId: integer('reference_id').notNull().references(() => quoteReferences.id, { onDelete: 'cascade' }),
  language: text('language').notNull(),
  name: text('name'),
  description: text('description'),
}, (table) => ({
  referenceIdx: index('idx_reference_translations_reference').on(table.referenceId),
  uniqueReferenceLanguage: uniqueIndex('idx_reference_translations_unique').on(table.referenceId, table.language),
}))

export const entityVerificationState = sqliteTable('entity_verification_state', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  entityType: text('entity_type', { enum: ENRICHMENT_ENTITY_TYPES }).notNull(),
  entityId: integer('entity_id').notNull(),
  verificationStatus: text('verification_status', { enum: ENRICHMENT_VERIFICATION_STATUSES }).notNull().default('queued'),
  lastVerifiedAt: integer('last_verified_at', { mode: 'timestamp' }),
  nextCheckAt: integer('next_check_at', { mode: 'timestamp' }),
  lastEnqueuedAt: integer('last_enqueued_at', { mode: 'timestamp' }),
  lastSuccessfulJobId: integer('last_successful_job_id'),
  lastSource: text('last_source'),
  lastExternalId: text('last_external_id'),
  lastConfidenceScore: integer('last_confidence_score'),
  reviewRequired: integer('review_required', { mode: 'boolean' }).default(false),
  lastError: text('last_error'),
  createdAt: integer('created_at', { mode: 'timestamp' }).default(sql`CURRENT_TIMESTAMP`),
  updatedAt: integer('updated_at', { mode: 'timestamp' }).default(sql`CURRENT_TIMESTAMP`),
}, (table) => ({
  entityUniqueIdx: uniqueIndex('idx_entity_verification_state_unique').on(table.entityType, table.entityId),
  dueIdx: index('idx_entity_verification_state_due').on(table.entityType, table.nextCheckAt, table.verificationStatus),
}))

export const entityEnrichmentJobs = sqliteTable('entity_enrichment_jobs', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  jobId: text('job_id').notNull().unique(),
  entityType: text('entity_type', { enum: ENRICHMENT_ENTITY_TYPES }).notNull(),
  entityId: integer('entity_id').notNull(),
  reason: text('reason', { enum: ENRICHMENT_JOB_REASONS }).notNull().default('manual'),
  status: text('status', { enum: ENRICHMENT_JOB_STATUSES }).notNull().default('queued'),
  triggerSource: text('trigger_source', { enum: ENRICHMENT_TRIGGER_SOURCES }).notNull().default('manual'),
  priority: integer('priority').notNull().default(0),
  attemptCount: integer('attempt_count').notNull().default(0),
  maxAttempts: integer('max_attempts').notNull().default(3),
  scheduledFor: integer('scheduled_for', { mode: 'timestamp' }).default(sql`CURRENT_TIMESTAMP`),
  startedAt: integer('started_at', { mode: 'timestamp' }),
  completedAt: integer('completed_at', { mode: 'timestamp' }),
  appliedAt: integer('applied_at', { mode: 'timestamp' }),
  createdBy: integer('created_by').references(() => users.id, { onDelete: 'set null' }),
  payload: text('payload').default('{}'),
  resultPayload: text('result_payload'),
  resultSummary: text('result_summary'),
  errorMessage: text('error_message'),
  createdAt: integer('created_at', { mode: 'timestamp' }).default(sql`CURRENT_TIMESTAMP`),
  updatedAt: integer('updated_at', { mode: 'timestamp' }).default(sql`CURRENT_TIMESTAMP`),
}, (table) => ({
  statusScheduledIdx: index('idx_entity_enrichment_jobs_status_scheduled').on(table.status, table.scheduledFor),
  entityStatusIdx: index('idx_entity_enrichment_jobs_entity_status').on(table.entityType, table.entityId, table.status),
  createdIdx: index('idx_entity_enrichment_jobs_created').on(table.createdAt),
}))

export const entityEnrichmentFieldProposals = sqliteTable('entity_enrichment_field_proposals', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  jobId: integer('job_id').notNull().references(() => entityEnrichmentJobs.id, { onDelete: 'cascade' }),
  entityType: text('entity_type', { enum: ENRICHMENT_ENTITY_TYPES }).notNull(),
  entityId: integer('entity_id').notNull(),
  fieldName: text('field_name').notNull(),
  currentValue: text('current_value'),
  proposedValue: text('proposed_value'),
  confidence: integer('confidence').notNull().default(0),
  overwrite: integer('overwrite', { mode: 'boolean' }).notNull().default(false),
  recommended: integer('recommended', { mode: 'boolean' }).notNull().default(false),
  sourceLabels: text('source_labels').default('[]'),
  sourceUrls: text('source_urls').default('[]'),
  externalSourceType: text('external_source_type'),
  externalSourceId: text('external_source_id'),
  rationale: text('rationale'),
  proposedByType: text('proposed_by_type', { enum: ['system', 'user'] }).notNull().default('system'),
  proposedByUserId: integer('proposed_by_user_id').references(() => users.id, { onDelete: 'set null' }),
  decisionStatus: text('decision_status', { enum: ['pending', 'accepted', 'rejected', 'applied', 'skipped'] }).notNull().default('pending'),
  decidedBy: integer('decided_by').references(() => users.id, { onDelete: 'set null' }),
  decidedAt: integer('decided_at', { mode: 'timestamp' }),
  appliedBy: integer('applied_by').references(() => users.id, { onDelete: 'set null' }),
  appliedAt: integer('applied_at', { mode: 'timestamp' }),
  createdAt: integer('created_at', { mode: 'timestamp' }).default(sql`CURRENT_TIMESTAMP`),
  updatedAt: integer('updated_at', { mode: 'timestamp' }).default(sql`CURRENT_TIMESTAMP`),
}, (table) => ({
  jobIdx: index('idx_entity_enrichment_field_proposals_job').on(table.jobId),
  entityFieldIdx: index('idx_entity_enrichment_field_proposals_entity_field').on(table.entityType, table.entityId, table.fieldName),
  decisionIdx: index('idx_entity_enrichment_field_proposals_decision').on(table.decisionStatus, table.createdAt),
}))

export const entityFieldChangeHistory = sqliteTable('entity_field_change_history', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  entityType: text('entity_type', { enum: ENRICHMENT_ENTITY_TYPES }).notNull(),
  entityId: integer('entity_id').notNull(),
  fieldName: text('field_name').notNull(),
  previousValue: text('previous_value'),
  newValue: text('new_value'),
  changeOrigin: text('change_origin', { enum: ['enrichment_auto', 'enrichment_review', 'manual'] }).notNull().default('enrichment_review'),
  jobId: integer('job_id').references(() => entityEnrichmentJobs.id, { onDelete: 'set null' }),
  proposalId: integer('proposal_id').references(() => entityEnrichmentFieldProposals.id, { onDelete: 'set null' }),
  changedBy: integer('changed_by').references(() => users.id, { onDelete: 'set null' }),
  createdAt: integer('created_at', { mode: 'timestamp' }).default(sql`CURRENT_TIMESTAMP`),
}, (table) => ({
  entityFieldIdx: index('idx_entity_field_change_history_entity_field').on(table.entityType, table.entityId, table.fieldName),
  createdIdx: index('idx_entity_field_change_history_created').on(table.createdAt),
}))

export const quotes = sqliteTable('quotes', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  name: text('name').notNull(),
  language: text('language', { enum: ['en', 'fr', 'es', 'de', 'it', 'pt', 'ru', 'ja', 'zh', 'la'] }).default('en'),
  userId: integer('user_id').notNull().references(() => users.id),
  status: text('status', { enum: ['harvested', 'draft', 'pending', 'approved', 'rejected'] }).default('draft'),
  moderatorId: integer('moderator_id').references(() => users.id),
  moderatedAt: integer('moderated_at', { mode: 'timestamp' }),
  rejectionReason: text('rejection_reason'),
  viewsCount: integer('views_count').default(0),
  likesCount: integer('likes_count').default(0),
  sharesCount: integer('shares_count').default(0),
  isFeatured: integer('is_featured', { mode: 'boolean' }).default(false),
  createdAt: integer('created_at', { mode: 'timestamp' }).default(sql`CURRENT_TIMESTAMP`),
  updatedAt: integer('updated_at', { mode: 'timestamp' }).default(sql`CURRENT_TIMESTAMP`),
}, (table) => ({
  statusIdx: index('idx_quotes_status').on(table.status),
  userIdx: index('idx_quotes_user').on(table.userId),
  createdIdx: index('idx_quotes_created').on(table.createdAt),
  featuredIdx: index('idx_quotes_featured').on(table.isFeatured),
  languageIdx: index('idx_quotes_language').on(table.language),
}))

export const socialQueue = sqliteTable('social_queue', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  quoteId: integer('quote_id').references(() => quotes.id, { onDelete: 'cascade' }),
  contentType: text('content_type', { enum: ['quote', 'spotlight', 'theme'] }).notNull().default('quote'),
  sourceType: text('source_type').notNull().default('quote'),
  sourceId: integer('source_id').notNull(),
  mediaUrl: text('media_url'),
  platform: text('platform', { enum: SOCIAL_PLATFORMS }).notNull().default('x'),
  status: text('status', { enum: SOCIAL_QUEUE_STATUSES }).notNull().default('queued'),
  position: integer('position').notNull().default(0),
  scheduledFor: integer('scheduled_for', { mode: 'timestamp' }),
  createdBy: integer('created_by').references(() => users.id, { onDelete: 'set null' }),
  createdAt: integer('created_at', { mode: 'timestamp' }).default(sql`CURRENT_TIMESTAMP`),
  updatedAt: integer('updated_at', { mode: 'timestamp' }).default(sql`CURRENT_TIMESTAMP`),
}, (table) => ({
  platformStatusPosIdx: index('idx_social_queue_platform_status_position').on(table.platform, table.status, table.position),
  statusScheduledIdx: index('idx_social_queue_status_scheduled').on(table.status, table.scheduledFor),
  sourcePlatformStatusPosIdx: index('idx_social_queue_source_platform_status_position').on(table.sourceType, table.sourceId, table.platform, table.status, table.position),
  contentTypeStatusIdx: index('idx_social_queue_content_type_status').on(table.contentType, table.status, table.scheduledFor),
  themeOnceIdx: uniqueIndex('idx_social_queue_theme_once').on(table.sourceType, table.sourceId, table.platform).where(sql`${table.contentType} = 'theme'`),
  spotlightOnceIdx: uniqueIndex('idx_social_queue_spotlight_once').on(table.sourceType, table.sourceId, table.platform).where(sql`${table.contentType} = 'spotlight'`),
  quoteIdx: index('idx_social_queue_quote').on(table.quoteId),
}))

export const socialPosts = sqliteTable('social_posts', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  quoteId: integer('quote_id').references(() => quotes.id, { onDelete: 'cascade' }),
  contentType: text('content_type', { enum: ['quote', 'spotlight', 'theme'] }).notNull().default('quote'),
  sourceType: text('source_type').notNull().default('quote'),
  sourceId: integer('source_id').notNull(),
  queueId: integer('queue_id').references(() => socialQueue.id, { onDelete: 'set null' }),
  platform: text('platform', { enum: SOCIAL_PLATFORMS }).notNull().default('x'),
  status: text('status', { enum: SOCIAL_POST_STATUSES }).notNull(),
  postText: text('post_text').notNull(),
  postUrl: text('post_url'),
  externalPostId: text('external_post_id'),
  errorMessage: text('error_message'),
  idempotencyKey: text('idempotency_key').notNull().unique(),
  postedAt: integer('posted_at', { mode: 'timestamp' }).default(sql`CURRENT_TIMESTAMP`),
  createdAt: integer('created_at', { mode: 'timestamp' }).default(sql`CURRENT_TIMESTAMP`),
}, (table) => ({
  quotePlatformIdx: index('idx_social_posts_quote_platform').on(table.quoteId, table.platform),
  sourcePlatformIdx: index('idx_social_posts_source_platform').on(table.sourceType, table.sourceId, table.platform),
  postedAtIdx: index('idx_social_posts_posted_at').on(table.postedAt),
  queueIdx: index('idx_social_posts_queue').on(table.queueId),
}))

export const tags = sqliteTable('tags', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  name: text('name').notNull().unique(),
  description: text('description'),
  category: text('category'),
  color: text('color').default('#3B82F6'),
  createdAt: integer('created_at', { mode: 'timestamp' }).default(sql`CURRENT_TIMESTAMP`),
  updatedAt: integer('updated_at', { mode: 'timestamp' }).default(sql`CURRENT_TIMESTAMP`),
})

export const quoteTags = sqliteTable('quote_tags', {
  quoteId: integer('quote_id').references(() => quotes.id, { onDelete: 'cascade' }),
  tagId: integer('tag_id').references(() => tags.id, { onDelete: 'cascade' }),
}, (table) => ({
  pk: primaryKey({ columns: [table.quoteId, table.tagId] }),
}))

export const quoteAttributions = sqliteTable('quote_attributions', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  quoteId: integer('quote_id').notNull().references(() => quotes.id, { onDelete: 'cascade' }),
  authorId: integer('author_id').references(() => authors.id, { onDelete: 'set null' }),
  referenceId: integer('reference_id').references(() => quoteReferences.id, { onDelete: 'set null' }),
  isPrimary: integer('is_primary', { mode: 'boolean' }).notNull().default(true),
  status: text('status', { enum: ['unverified', 'manually_verified', 'externally_verified', 'disputed'] }).notNull().default('unverified'),
  verifiedBy: integer('verified_by').references(() => users.id, { onDelete: 'set null' }),
  verifiedAt: integer('verified_at', { mode: 'timestamp' }),
  notes: text('notes'),
  createdBy: integer('created_by').references(() => users.id, { onDelete: 'set null' }),
  createdAt: integer('created_at', { mode: 'timestamp' }).default(sql`CURRENT_TIMESTAMP`),
  updatedAt: integer('updated_at', { mode: 'timestamp' }).default(sql`CURRENT_TIMESTAMP`),
}, (table) => ({
  quoteIdx: index('idx_quote_attributions_quote').on(table.quoteId),
  authorIdx: index('idx_quote_attributions_author').on(table.authorId),
  referenceIdx: index('idx_quote_attributions_reference').on(table.referenceId),
  statusIdx: index('idx_quote_attributions_status').on(table.status),
}))

export const quoteOccurrences = sqliteTable('quote_occurrences', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  quoteId: integer('quote_id').notNull().references(() => quotes.id, { onDelete: 'cascade' }),
  attributionId: integer('attribution_id').references(() => quoteAttributions.id, { onDelete: 'set null' }),
  authorId: integer('author_id').references(() => authors.id, { onDelete: 'set null' }),
  referenceId: integer('reference_id').references(() => quoteReferences.id, { onDelete: 'set null' }),
  occurrenceType: text('occurrence_type', { enum: ['origin', 'quotation', 'adaptation', 'performance', 'other'] }).notNull().default('quotation'),
  occurredAt: text('occurred_at'),
  dateNotes: text('date_notes'),
  context: text('context'),
  excerpt: text('excerpt'),
  notes: text('notes'),
  createdBy: integer('created_by').references(() => users.id, { onDelete: 'set null' }),
  createdAt: integer('created_at', { mode: 'timestamp' }).default(sql`CURRENT_TIMESTAMP`),
  updatedAt: integer('updated_at', { mode: 'timestamp' }).default(sql`CURRENT_TIMESTAMP`),
}, (table) => ({
  quoteIdx: index('idx_quote_occurrences_quote').on(table.quoteId),
  attributionIdx: index('idx_quote_occurrences_attribution').on(table.attributionId),
  authorIdx: index('idx_quote_occurrences_author').on(table.authorId),
  referenceIdx: index('idx_quote_occurrences_reference').on(table.referenceId),
}))

export const quoteSources = sqliteTable('quote_sources', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  quoteId: integer('quote_id').notNull().references(() => quotes.id, { onDelete: 'cascade' }),
  attributionId: integer('attribution_id').references(() => quoteAttributions.id, { onDelete: 'set null' }),
  occurrenceId: integer('occurrence_id').references(() => quoteOccurrences.id, { onDelete: 'set null' }),
  sourceType: text('source_type').notNull(),
  sourceMedium: text('source_medium', { enum: ['book', 'web_page', 'transcript', 'audio', 'audiovisual', 'document', 'other'] }),
  sourceUrl: text('source_url'),
  label: text('label'),
  locatorType: text('locator_type', { enum: ['page', 'chapter', 'timecode'] }),
  locatorValue: text('locator_value'),
  translatorName: text('translator_name'),
  verificationStatus: text('verification_status', { enum: ['unverified', 'manually_verified', 'externally_verified', 'disputed'] }).notNull().default('unverified'),
  verifiedBy: integer('verified_by').references(() => users.id, { onDelete: 'set null' }),
  verifiedAt: integer('verified_at', { mode: 'timestamp' }),
  notes: text('notes'),
  isPrimary: integer('is_primary', { mode: 'boolean' }).notNull().default(false),
  createdBy: integer('created_by').references(() => users.id, { onDelete: 'set null' }),
  createdAt: integer('created_at', { mode: 'timestamp' }).default(sql`CURRENT_TIMESTAMP`),
  updatedAt: integer('updated_at', { mode: 'timestamp' }).default(sql`CURRENT_TIMESTAMP`),
}, (table) => ({
  quoteIdx: index('idx_quote_sources_quote').on(table.quoteId),
  attributionIdx: index('idx_quote_sources_attribution').on(table.attributionId),
  occurrenceIdx: index('idx_quote_sources_occurrence').on(table.occurrenceId),
  statusIdx: index('idx_quote_sources_status').on(table.verificationStatus),
}))

// Durable idempotency keys also provide a row that the atomic quote creation
// batch can use to pass generated IDs between its sequential statements.
export const quoteCreationRequests = sqliteTable('quote_creation_requests', {
  requestKey: text('request_key').primaryKey(),
  userId: integer('user_id').notNull(),
  payloadHash: text('payload_hash').notNull().default(''),
  authorId: integer('author_id'),
  referenceId: integer('reference_id'),
  quoteId: integer('quote_id').references(() => quotes.id, { onDelete: 'set null' }),
  primaryAttributionId: integer('primary_attribution_id'),
  createdAt: integer('created_at', { mode: 'timestamp' }).notNull().default(sql`(unixepoch())`),
})

export const quoteNameClaims = sqliteTable('quote_name_claims', {
  normalizedName: text('normalized_name').primaryKey(),
})

export const quoteAuditReviews = sqliteTable('quote_audit_reviews', {
  quoteId: integer('quote_id').primaryKey().references(() => quotes.id, { onDelete: 'cascade' }),
  progress: text('progress', { enum: ['pending', 'in_progress', 'awaiting_review', 'reviewed'] }).notNull().default('pending'),
  outcome: text('outcome', { enum: ['source_candidate_found', 'possible_misattribution', 'primary_source_confirmed', 'no_primary_source_found', 'disputed', 'inconclusive'] }),
  notes: text('notes'),
  reviewedBy: integer('reviewed_by').references(() => users.id, { onDelete: 'set null' }),
  reviewedAt: integer('reviewed_at', { mode: 'timestamp' }),
  updatedAt: integer('updated_at', { mode: 'timestamp' }).notNull().default(sql`CURRENT_TIMESTAMP`),
}, (table) => ({
  progressIdx: index('idx_quote_audit_reviews_progress').on(table.progress),
  outcomeIdx: index('idx_quote_audit_reviews_outcome').on(table.outcome),
}))

export const userLikes = sqliteTable('user_likes', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  userId: integer('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  likeableType: text('likeable_type', { enum: ['quote', 'author', 'reference'] }).notNull(),
  likeableId: integer('likeable_id').notNull(),
  createdAt: integer('created_at', { mode: 'timestamp' }).default(sql`CURRENT_TIMESTAMP`),
}, (table) => ({
  uniqueLike: uniqueIndex('unique_user_like').on(table.userId, table.likeableType, table.likeableId),
  userIdx: index('idx_user_likes_user').on(table.userId),
  likeableIdx: index('idx_user_likes_likeable').on(table.likeableType, table.likeableId),
}))

export const userCollections = sqliteTable('user_collections', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  userId: integer('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  description: text('description'),
  isPublic: integer('is_public', { mode: 'boolean' }).default(false),
  createdAt: integer('created_at', { mode: 'timestamp' }).default(sql`CURRENT_TIMESTAMP`),
  updatedAt: integer('updated_at', { mode: 'timestamp' }).default(sql`CURRENT_TIMESTAMP`),
})

export const collectionQuotes = sqliteTable('collection_quotes', {
  collectionId: integer('collection_id').references(() => userCollections.id, { onDelete: 'cascade' }),
  quoteId: integer('quote_id').references(() => quotes.id, { onDelete: 'cascade' }),
  addedAt: integer('added_at', { mode: 'timestamp' }).default(sql`CURRENT_TIMESTAMP`),
}, (table) => ({
  pk: primaryKey({ columns: [table.collectionId, table.quoteId] }),
}))

export const passwordResetTokens = sqliteTable('password_reset_tokens', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  userId: integer('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  token: text('token').notNull().unique(),
  expiresAt: integer('expires_at', { mode: 'timestamp' }).notNull(),
  usedAt: integer('used_at', { mode: 'timestamp' }),
  createdAt: integer('created_at', { mode: 'timestamp' }).default(sql`CURRENT_TIMESTAMP`),
}, (table) => ({
  tokenIdx: index('idx_password_reset_tokens_token').on(table.token),
  userIdx: index('idx_password_reset_tokens_user').on(table.userId),
  expiresIdx: index('idx_password_reset_tokens_expires').on(table.expiresAt),
}))

export const emailVerificationTokens = sqliteTable('email_verification_tokens', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  userId: integer('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  token: text('token').notNull().unique(),
  expiresAt: integer('expires_at', { mode: 'timestamp' }).notNull(),
  usedAt: integer('used_at', { mode: 'timestamp' }),
  createdAt: integer('created_at', { mode: 'timestamp' }).default(sql`CURRENT_TIMESTAMP`),
}, (table) => ({
  tokenIdx: index('idx_email_verification_tokens_token').on(table.token),
  userIdx: index('idx_email_verification_tokens_user').on(table.userId),
  expiresIdx: index('idx_email_verification_tokens_expires').on(table.expiresAt),
}))

export const emailChangeTokens = sqliteTable('email_change_tokens', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  userId: integer('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  newEmail: text('new_email').notNull(),
  tokenHash: text('token_hash').notNull().unique(),
  expiresAt: integer('expires_at', { mode: 'timestamp' }).notNull(),
  usedAt: integer('used_at', { mode: 'timestamp' }),
  createdAt: integer('created_at', { mode: 'timestamp' }).default(sql`CURRENT_TIMESTAMP`),
}, (table) => ({
  userIdx: index('idx_email_change_tokens_user').on(table.userId),
  emailIdx: index('idx_email_change_tokens_email').on(table.newEmail),
  expiresIdx: index('idx_email_change_tokens_expires').on(table.expiresAt),
}))

export const userSessions = sqliteTable('user_sessions', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  userId: integer('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  sessionToken: text('session_token').notNull().unique(),
  expiresAt: integer('expires_at', { mode: 'timestamp' }).notNull(),
  createdAt: integer('created_at', { mode: 'timestamp' }).default(sql`CURRENT_TIMESTAMP`),
}, (table) => ({
  tokenIdx: index('idx_user_sessions_token').on(table.sessionToken),
  expiresIdx: index('idx_user_sessions_expires').on(table.expiresAt),
}))

export const quoteReports = sqliteTable('quote_reports', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  quoteId: integer('quote_id').notNull().references(() => quotes.id, { onDelete: 'cascade' }),
  reporterId: integer('reporter_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  reason: text('reason', { enum: ['spam', 'inappropriate', 'copyright', 'misinformation', 'other'] }).notNull(),
  description: text('description'),
  status: text('status', { enum: ['pending', 'reviewed', 'resolved'] }).default('pending'),
  reviewedBy: integer('reviewed_by').references(() => users.id),
  reviewedAt: integer('reviewed_at', { mode: 'timestamp' }),
  createdAt: integer('created_at', { mode: 'timestamp' }).default(sql`CURRENT_TIMESTAMP`),
}, (table) => ({
  statusIdx: index('idx_quote_reports_status').on(table.status),
}))

export const userMessages = sqliteTable('user_messages', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  userId: integer('user_id').references(() => users.id, { onDelete: 'set null' }),
  name: text('name'),
  email: text('email'),
  category: text('category', { enum: ['bug', 'feature', 'feedback', 'content', 'other'] }).notNull(),
  subject: text('subject', { enum: ['image_rights', 'image_credit', 'image_removal', 'image_other'] }),
  tags: text('tags').default('[]'),
  message: text('message').notNull(),
  targetType: text('target_type', { enum: ['general', 'quote', 'author', 'reference'] }).default('general'),
  targetId: integer('target_id'),
  themeId: integer('theme_id').references(() => themes.id, { onDelete: 'set null' }),
  imageVariant: text('image_variant', { enum: ['desktop', 'mobile'] }),
  reportedImageUrl: text('reported_image_url'),
  ipAddress: text('ip_address'),
  userAgent: text('user_agent'),
  status: text('status', { enum: ['new', 'triaged', 'spam', 'resolved'] }).default('new'),
  reviewedBy: integer('reviewed_by').references(() => users.id, { onDelete: 'set null' }),
  reviewedAt: integer('reviewed_at', { mode: 'timestamp' }),
  createdAt: integer('created_at', { mode: 'timestamp' }).default(sql`CURRENT_TIMESTAMP`),
}, (table) => ({
  createdIdx: index('idx_user_messages_created').on(table.createdAt),
  categoryIdx: index('idx_user_messages_category').on(table.category),
  statusIdx: index('idx_user_messages_status').on(table.status),
  targetIdx: index('idx_user_messages_target').on(table.targetType, table.targetId),
  userIdx: index('idx_user_messages_user').on(table.userId),
  ipIdx: index('idx_user_messages_ip').on(table.ipAddress),
}))

export const quoteViews = sqliteTable('quote_views', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  quoteId: integer('quote_id').notNull().references(() => quotes.id, { onDelete: 'cascade' }),
  userId: integer('user_id').references(() => users.id, { onDelete: 'set null' }),
  ipAddress: text('ip_address'),
  userAgent: text('user_agent'),
  viewedAt: integer('viewed_at', { mode: 'timestamp' }).default(sql`CURRENT_TIMESTAMP`),
}, (table) => ({
  quoteIdx: index('idx_quote_views_quote').on(table.quoteId),
  userIdx: index('idx_quote_views_user').on(table.userId),
  dateIdx: index('idx_quote_views_date').on(table.viewedAt),
}))

export const authorViews = sqliteTable('author_views', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  authorId: integer('author_id').notNull().references(() => authors.id, { onDelete: 'cascade' }),
  userId: integer('user_id').references(() => users.id, { onDelete: 'set null' }),
  ipAddress: text('ip_address'),
  userAgent: text('user_agent'),
  viewedAt: integer('viewed_at', { mode: 'timestamp' }).default(sql`CURRENT_TIMESTAMP`),
}, (table) => ({
  authorIdx: index('idx_author_views_author').on(table.authorId),
  userIdx: index('idx_author_views_user').on(table.userId),
  dateIdx: index('idx_author_views_date').on(table.viewedAt),
}))

export const referenceViews = sqliteTable('reference_views', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  referenceId: integer('reference_id').notNull().references(() => quoteReferences.id, { onDelete: 'cascade' }),
  userId: integer('user_id').references(() => users.id, { onDelete: 'set null' }),
  ipAddress: text('ip_address'),
  userAgent: text('user_agent'),
  viewedAt: integer('viewed_at', { mode: 'timestamp' }).default(sql`CURRENT_TIMESTAMP`),
}, (table) => ({
  referenceIdx: index('idx_reference_views_reference').on(table.referenceId),
  userIdx: index('idx_reference_views_user').on(table.userId),
  dateIdx: index('idx_reference_views_date').on(table.viewedAt),
}))

export const exportLogs = sqliteTable('export_logs', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  exportId: text('export_id').notNull().unique(),
  filename: text('filename').notNull(),
  format: text('format').notNull(),
  dataType: text('data_type', { enum: ['all', 'authors', 'quotes', 'references', 'tags', 'users'] }).notNull(),
  filtersApplied: text('filters_applied'),
  recordCount: integer('record_count'),
  fileSize: integer('file_size'),
  userId: integer('user_id').references(() => users.id, { onDelete: 'set null' }),
  includeRelations: integer('include_relations', { mode: 'boolean' }).default(false),
  includeMetadata: integer('include_metadata', { mode: 'boolean' }).default(false),
  downloadCount: integer('download_count').default(0),
  createdAt: integer('created_at', { mode: 'timestamp' }).default(sql`CURRENT_TIMESTAMP`),
  expiresAt: integer('expires_at', { mode: 'timestamp' }).default(sql`(datetime('now', '+24 hours'))`),
}, (table) => ({
  exportIdx: index('idx_export_logs_export_id').on(table.exportId),
  userIdx: index('idx_export_logs_user').on(table.userId),
  dataTypeIdx: index('idx_export_logs_data_type').on(table.dataType),
  createdIdx: index('idx_export_logs_created').on(table.createdAt),
  expiresIdx: index('idx_export_logs_expires').on(table.expiresAt),
}))

export const importLogs = sqliteTable('import_logs', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  importId: text('import_id').notNull().unique(),
  filename: text('filename'),
  format: text('format').notNull(),
  dataType: text('data_type', { enum: ['all', 'authors', 'quotes', 'references', 'tags', 'users'] }).notNull(),
  recordCount: integer('record_count'),
  successfulCount: integer('successful_count'),
  failedCount: integer('failed_count'),
  warningsCount: integer('warnings_count'),
  userId: integer('user_id').references(() => users.id, { onDelete: 'set null' }),
  options: text('options'),
  status: text('status', { enum: ['pending', 'processing', 'completed', 'failed'] }).notNull(),
  createdAt: integer('created_at', { mode: 'timestamp' }).default(sql`CURRENT_TIMESTAMP`),
  completedAt: integer('completed_at', { mode: 'timestamp' }),
}, (table) => ({
  importIdx: index('idx_import_logs_import_id').on(table.importId),
  statusIdx: index('idx_import_logs_status').on(table.status),
  createdIdx: index('idx_import_logs_created').on(table.createdAt),
}))

export const harvestSources = sqliteTable('harvest_sources', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  name: text('name').notNull(),
  slug: text('slug').notNull().unique(),
  type: text('type', { enum: HARVEST_SOURCE_TYPES }).notNull(),
  baseUrl: text('base_url').notNull(),
  language: text('language').default('en'),
  isActive: integer('is_active', { mode: 'boolean' }).default(true),
  config: text('config').default('{}'),
  lastHarvestedAt: integer('last_harvested_at', { mode: 'timestamp' }),
  totalHarvested: integer('total_harvested').default(0),
  createdAt: integer('created_at', { mode: 'timestamp' }).default(sql`CURRENT_TIMESTAMP`),
  updatedAt: integer('updated_at', { mode: 'timestamp' }).default(sql`CURRENT_TIMESTAMP`),
}, (table) => ({
  slugIdx: uniqueIndex('idx_harvest_sources_slug').on(table.slug),
  typeIdx: index('idx_harvest_sources_type').on(table.type),
  activeIdx: index('idx_harvest_sources_active').on(table.isActive),
}))

export const harvestLogs = sqliteTable('harvest_logs', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  sourceId: integer('source_id').references(() => harvestSources.id, { onDelete: 'cascade' }),
  userId: integer('user_id').references(() => users.id, { onDelete: 'set null' }),
  status: text('status', { enum: HARVEST_LOG_STATUSES }).notNull().default('pending'),
  sourceType: text('source_type', { enum: HARVEST_SOURCE_TYPES }).notNull(),
  sourcePageSlug: text('source_page_slug'),
  sourcePageUrl: text('source_page_url'),
  quotesFound: integer('quotes_found').default(0),
  quotesImported: integer('quotes_imported').default(0),
  quotesSkipped: integer('quotes_skipped').default(0),
  authorsCreated: integer('authors_created').default(0),
  referencesCreated: integer('references_created').default(0),
  errorMessage: text('error_message'),
  startedAt: integer('started_at', { mode: 'timestamp' }),
  completedAt: integer('completed_at', { mode: 'timestamp' }),
  createdAt: integer('created_at', { mode: 'timestamp' }).default(sql`CURRENT_TIMESTAMP`),
}, (table) => ({
  sourceIdx: index('idx_harvest_logs_source').on(table.sourceId),
  userIdx: index('idx_harvest_logs_user').on(table.userId),
  statusIdx: index('idx_harvest_logs_status').on(table.status),
  createdIdx: index('idx_harvest_logs_created').on(table.createdAt),
}))

export const backupFiles = sqliteTable('backup_files', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  fileKey: text('file_key').notNull().unique(),
  exportLogId: integer('export_log_id').references(() => exportLogs.id, { onDelete: 'cascade' }),
  importLogId: integer('import_log_id').references(() => importLogs.id, { onDelete: 'cascade' }),
  filename: text('filename').notNull(),
  filePath: text('file_path').notNull(),
  fileSize: integer('file_size'),
  compressedSize: integer('compressed_size'),
  contentHash: text('content_hash'),
  compressionType: text('compression_type').default('none'),
  storageStatus: text('storage_status', { enum: ['uploading', 'stored', 'failed', 'expired'] }).default('uploading'),
  retentionDays: integer('retention_days').default(90),
  createdAt: integer('created_at', { mode: 'timestamp' }).default(sql`CURRENT_TIMESTAMP`),
  uploadedAt: integer('uploaded_at', { mode: 'timestamp' }),
  expiresAt: integer('expires_at', { mode: 'timestamp' }),
  lastAccessedAt: integer('last_accessed_at', { mode: 'timestamp' }),
  accessCount: integer('access_count').default(0),
  metadata: text('metadata'),
}, (table) => ({
  importLogIdx: index('idx_backup_files_import_log').on(table.importLogId),
  fileKeyIdx: index('idx_backup_files_file_key').on(table.fileKey),
  exportLogIdx: index('idx_backup_files_export_log').on(table.exportLogId),
  statusIdx: index('idx_backup_files_status').on(table.storageStatus),
  createdIdx: index('idx_backup_files_created').on(table.createdAt),
  expiresIdx: index('idx_backup_files_expires').on(table.expiresAt),
  pathIdx: index('idx_backup_files_path').on(table.filePath),
}))

export const themes = sqliteTable('themes', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  slug: text('slug').notNull().unique(),
  name: text('name').notNull(),
  description: text('description'),
  imageUrl: text('image_url'),
  imageAlt: text('image_alt'),
  imageCredit: text('image_credit'),
  imageSourceUrl: text('image_source_url'),
  imageLicense: text('image_license'),
  imageDate: text('image_date'),
  imageLocation: text('image_location'),
  mobileImageUrl: text('mobile_image_url'),
  mobileImageAlt: text('mobile_image_alt'),
  mobileImageCredit: text('mobile_image_credit'),
  mobileImageSourceUrl: text('mobile_image_source_url'),
  mobileImageLicense: text('mobile_image_license'),
  mobileImageDate: text('mobile_image_date'),
  mobileImageLocation: text('mobile_image_location'),
  language: text('language', { enum: ['en', 'fr', 'es', 'de', 'it', 'pt', 'ru', 'ja', 'zh', 'la'] }),
  config: text('config').default('{}'),
  homeIsActive: integer('home_is_active', { mode: 'boolean' }).notNull().default(false),
  socialIsActive: integer('social_is_active', { mode: 'boolean' }).notNull().default(false),
  publicationStatus: text('publication_status', { enum: ['draft', 'published'] }).notNull().default('draft'),
  isDefault: integer('is_default', { mode: 'boolean' }).default(false),
  scheduledStart: integer('scheduled_start', { mode: 'timestamp' }),
  scheduledEnd: integer('scheduled_end', { mode: 'timestamp' }),
  priority: integer('priority').default(0),
  createdAt: integer('created_at', { mode: 'timestamp' }).default(sql`CURRENT_TIMESTAMP`),
  updatedAt: integer('updated_at', { mode: 'timestamp' }).default(sql`CURRENT_TIMESTAMP`),
}, (table) => ({
  slugIdx: uniqueIndex('idx_themes_slug').on(table.slug),
  homeActiveIdx: index('idx_themes_home_active').on(table.homeIsActive),
  defaultIdx: index('idx_themes_default').on(table.isDefault),
  publicationStatusIdx: index('idx_themes_publication_status').on(table.publicationStatus),

  languageIdx: index('idx_themes_language').on(table.language),
}))

export const themeContentFilters = sqliteTable('theme_content_filters', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  themeId: integer('theme_id').notNull().references(() => themes.id, { onDelete: 'cascade' }),
  type: text('type', { enum: ['keyword', 'tag_name', 'author_name', 'reference_name', 'author_id', 'reference_id', 'language'] }).notNull(),
  value: text('value').notNull(),
  matchMode: text('match_mode', { enum: ['any', 'all'] }).default('any'),
}, (table) => ({
  themeIdx: index('idx_theme_filters_theme').on(table.themeId),
}))

export const themeTranslations = sqliteTable('theme_translations', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  themeId: integer('theme_id').notNull().references(() => themes.id, { onDelete: 'cascade' }),
  language: text('language').notNull(),
  name: text('name').notNull(),
  description: text('description'),
  homeCopy: text('home_copy'),
}, (table) => ({
  themeIdx: index('idx_theme_translations_theme').on(table.themeId),
  languageIdx: index('idx_theme_translations_language').on(table.language),
  uniqueThemeLang: uniqueIndex('idx_theme_translations_unique').on(table.themeId, table.language),
}))

export const themeProposals = sqliteTable('theme_proposals', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  operation: text('operation', { enum: ['create', 'update'] }).notNull(),
  themeId: integer('theme_id'),
  slug: text('slug').notNull(),
  supersedesId: integer('supersedes_id'),
  baseSnapshot: text('base_snapshot'),
  payload: text('payload').notNull(),
  digest: text('digest').notNull(),
  proposedBy: integer('proposed_by').notNull(),
  apiKeyId: integer('api_key_id').notNull(),
  status: text('status', { enum: ['pending', 'approved', 'rejected', 'expired', 'revoked', 'conflicted', 'applied', 'failed'] }).notNull().default('pending'),
  createdAt: integer('created_at', { mode: 'timestamp' }).notNull().default(sql`(unixepoch())`),
  expiresAt: integer('expires_at', { mode: 'timestamp' }).notNull(),
  approvalDigest: text('approval_digest'),
  approvedBy: integer('approved_by'),
  approvedAt: integer('approved_at', { mode: 'timestamp' }),
  decisionReason: text('decision_reason'),
  appliedAt: integer('applied_at', { mode: 'timestamp' }),
  applicationId: text('application_id'),
  failureReason: text('failure_reason'),
  expirationActorUserId: integer('expiration_actor_user_id'),
  expirationApiKeyId: integer('expiration_api_key_id'),
  expirationRequestId: text('expiration_request_id'),
}, table => ({
  statusIdx: index('idx_theme_proposals_status').on(table.status, table.createdAt),
  themeIdx: index('idx_theme_proposals_theme').on(table.themeId, table.createdAt),
  supersedesIdx: index('idx_theme_proposals_supersedes').on(table.supersedesId),
}))

export const themeProposalDecisions = sqliteTable('theme_proposal_decisions', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  proposalId: integer('proposal_id').notNull(),
  digest: text('digest').notNull(),
  decision: text('decision', { enum: ['approved', 'rejected', 'revoked'] }).notNull(),
  decidedBy: integer('decided_by').notNull(),
  decidedAt: integer('decided_at', { mode: 'timestamp' }).notNull().default(sql`(unixepoch())`),
  expiresAt: integer('expires_at', { mode: 'timestamp' }),
  reason: text('reason'),
}, table => ({ proposalIdx: index('idx_theme_proposal_decisions_proposal').on(table.proposalId, table.id) }))

export const themeProposalAudit = sqliteTable('theme_proposal_audit', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  proposalId: integer('proposal_id'),
  action: text('action').notNull(),
  outcome: text('outcome').notNull(),
  digest: text('digest'),
  actorUserId: integer('actor_user_id'),
  apiKeyId: integer('api_key_id'),
  requestId: text('request_id'),
  applicationId: text('application_id'),
  reason: text('reason'),
  occurredAt: integer('occurred_at', { mode: 'timestamp' }).notNull().default(sql`(unixepoch())`),
}, table => ({ proposalIdx: index('idx_theme_proposal_audit_proposal').on(table.proposalId, table.id) }))

export const apiKeys = sqliteTable('api_keys', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  userId: integer('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  keyHash: text('key_hash').notNull().unique(),
  keyPrefix: text('key_prefix').notNull(),
  tier: text('tier', { enum: ['free', 'pro', 'enterprise'] }).notNull().default('free'),
  permissions: text('permissions').notNull().default('["read"]'),
  readRateLimit: integer('read_rate_limit').notNull().default(1000),
  readWindowSec: integer('read_window_sec').notNull().default(3600),
  writeRateLimit: integer('write_rate_limit').notNull().default(1000),
  writeWindowSec: integer('write_window_sec').notNull().default(3600),
  isActive: integer('is_active', { mode: 'boolean' }).default(true),
  lastUsedAt: integer('last_used_at', { mode: 'timestamp' }),
  expiresAt: integer('expires_at', { mode: 'timestamp' }),
  createdAt: integer('created_at', { mode: 'timestamp' }).default(sql`CURRENT_TIMESTAMP`),
  updatedAt: integer('updated_at', { mode: 'timestamp' }).default(sql`CURRENT_TIMESTAMP`),
}, (table) => ({
  userIdx: index('idx_api_keys_user_id').on(table.userId),
  keyHashIdx: index('idx_api_keys_key_hash').on(table.keyHash),
  activeIdx: index('idx_api_keys_active').on(table.isActive),
  tierIdx: index('idx_api_keys_tier').on(table.tier),
}))

export const apiKeyUsageLogs = sqliteTable('api_key_usage_logs', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  apiKeyId: integer('api_key_id').notNull().references(() => apiKeys.id, { onDelete: 'cascade' }),
  endpoint: text('endpoint').notNull(),
  method: text('method').notNull().default('GET'),
  statusCode: integer('status_code').notNull().default(200),
  ipAddress: text('ip_address'),
  createdAt: integer('created_at', { mode: 'timestamp' }).default(sql`CURRENT_TIMESTAMP`),
}, (table) => ({
  apiKeyIdx: index('idx_usage_logs_api_key').on(table.apiKeyId),
  createdIdx: index('idx_usage_logs_created').on(table.createdAt),
}))

// Durable editorial audit records intentionally have no foreign keys to users or API keys.
// Revoking a key or deleting an account must not erase its historical events.
export const quoteEditorialAuditEvents = sqliteTable('quote_editorial_audit_events', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  occurredAt: text('occurred_at').notNull().default(sql`CURRENT_TIMESTAMP`),
  actorUserId: integer('actor_user_id'),
  actorUserName: text('actor_user_name'),
  apiKeyId: integer('api_key_id'),
  apiKeyName: text('api_key_name'),
  apiKeyPrefix: text('api_key_prefix'),
  action: text('action').notNull(),
  targetType: text('target_type').notNull(),
  targetId: text('target_id').notNull(),
  beforeJson: text('before_json'),
  afterJson: text('after_json'),
  source: text('source').notNull(),
  taskId: text('task_id'),
  requestId: text('request_id'),
}, table => ({
  occurredAtIdx: index('idx_quote_editorial_audit_occurred_at').on(table.occurredAt),
  targetIdx: index('idx_quote_editorial_audit_target').on(table.targetType, table.targetId),
  apiKeyIdx: index('idx_quote_editorial_audit_api_key').on(table.apiKeyId),
}))

// A singleton row is populated and cleared inside the same D1 batch as API mutations.
// Triggers snapshot actual OLD/NEW rows, including generated IDs, atomically.
export const quoteEditorialAuditContext = sqliteTable('quote_editorial_audit_context', {
  id: integer('id').primaryKey(),
  actorUserId: integer('actor_user_id'),
  actorUserName: text('actor_user_name'),
  apiKeyId: integer('api_key_id'),
  apiKeyName: text('api_key_name'),
  apiKeyPrefix: text('api_key_prefix'),
  source: text('source').notNull(),
  taskId: text('task_id'),
  requestId: text('request_id'),
})

export const quoteCorrectionProposals = sqliteTable('quote_correction_proposals', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  quoteId: integer('quote_id').notNull(),
  targetType: text('target_type', { enum: ['quote', 'attribution', 'source'] }).notNull(),
  targetId: integer('target_id').notNull(),
  version: integer('version').notNull(),
  previousProposalId: integer('previous_proposal_id'),
  payload: text('payload').notNull(),
  fingerprint: text('fingerprint').notNull(),
  proposedBy: integer('proposed_by'),
  createdAt: integer('created_at', { mode: 'timestamp' }).notNull().default(sql`CURRENT_TIMESTAMP`),
  appliedAt: integer('applied_at', { mode: 'timestamp' }),
  applicationId: text('application_id'),
}, table => ({ quoteIdx: index('idx_quote_correction_proposals_quote').on(table.quoteId) }))

export const quoteCorrectionDecisions = sqliteTable('quote_correction_decisions', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  proposalId: integer('proposal_id').notNull(),
  fingerprint: text('fingerprint').notNull(),
  decision: text('decision', { enum: ['approved', 'rejected'] }).notNull(),
  decidedBy: integer('decided_by').notNull(),
  decidedAt: integer('decided_at', { mode: 'timestamp' }).notNull().default(sql`CURRENT_TIMESTAMP`),
  expiresAt: integer('expires_at', { mode: 'timestamp' }),
  reason: text('reason'),
}, table => ({ proposalIdx: index('idx_quote_correction_decisions_proposal').on(table.proposalId) }))

export const quoteCorrectionApplyAttempts = sqliteTable('quote_correction_apply_attempts', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  proposalId: integer('proposal_id'),
  fingerprint: text('fingerprint'),
  actorUserId: integer('actor_user_id'),
  apiKeyId: integer('api_key_id'),
  applicationId: text('application_id'),
  requestId: text('request_id'),
  outcome: text('outcome').notNull(),
  reason: text('reason'),
  occurredAt: integer('occurred_at', { mode: 'timestamp' }).notNull().default(sql`CURRENT_TIMESTAMP`),
}, table => ({ proposalIdx: index('idx_quote_correction_attempts_proposal').on(table.proposalId) }))

export const quoteProposals = sqliteTable('quote_proposals', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  chainId: text('chain_id').notNull(),
  version: integer('version').notNull(),
  previousProposalId: integer('previous_proposal_id'),
  payload: text('payload').notNull(),
  fingerprint: text('fingerprint').notNull(),
  proposedBy: integer('proposed_by').notNull(),
  createdAt: integer('created_at', { mode: 'timestamp' }).notNull().default(sql`CURRENT_TIMESTAMP`),
  appliedAt: integer('applied_at', { mode: 'timestamp' }),
  appliedQuoteId: integer('applied_quote_id'),
  appliedDecisionId: integer('applied_decision_id'),
  appliedBy: integer('applied_by'),
  applicationId: text('application_id'),
}, table => ({ chainVersionIdx: index('idx_quote_proposals_chain_version').on(table.chainId, table.version) }))

export const quoteProposalDecisions = sqliteTable('quote_proposal_decisions', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  proposalId: integer('proposal_id').notNull(),
  fingerprint: text('fingerprint').notNull(),
  decision: text('decision', { enum: ['approved', 'rejected'] }).notNull(),
  decidedBy: integer('decided_by').notNull(),
  decidedAt: integer('decided_at', { mode: 'timestamp' }).notNull().default(sql`CURRENT_TIMESTAMP`),
  expiresAt: integer('expires_at', { mode: 'timestamp' }),
  reason: text('reason'),
  reviewChecks: text('review_checks'),
}, table => ({ proposalIdx: index('idx_quote_proposal_decisions_proposal').on(table.proposalId) }))

export const quoteProposalPublicationReviews = sqliteTable('quote_proposal_publication_reviews', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  proposalId: integer('proposal_id').notNull(),
  quoteId: integer('quote_id').notNull(),
  fingerprint: text('fingerprint').notNull(),
  reviewedBy: integer('reviewed_by').notNull(),
  reviewChecks: text('review_checks').notNull(),
  reviewedAt: integer('reviewed_at', { mode: 'timestamp' }).notNull().default(sql`CURRENT_TIMESTAMP`),
}, table => ({ quoteIdx: index('idx_quote_proposal_publication_reviews_quote').on(table.quoteId) }))

export const themeEnrichmentJobs = sqliteTable('theme_enrichment_jobs', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  themeId: integer('theme_id').notNull().references(() => themes.id, { onDelete: 'cascade' }),
  status: text('status', { enum: ['queued', 'processing', 'completed', 'failed'] }).notNull().default('queued'),
  payload: text('payload').default('{}'),
  result: text('result'),
  createdBy: integer('created_by').references(() => users.id, { onDelete: 'set null' }),
  createdAt: integer('created_at', { mode: 'timestamp' }).default(sql`CURRENT_TIMESTAMP`),
  processedAt: integer('processed_at', { mode: 'timestamp' }),
}, (table) => ({
  themeStatusIdx: index('idx_theme_enrichment_jobs_theme_status').on(table.themeId, table.status),
  statusOrderIdx: index('idx_theme_enrichment_jobs_status_order').on(table.status, table.createdAt),
}))

export const entitySuggestions = sqliteTable('entity_suggestions', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  themeId: integer('theme_id').notNull().references(() => themes.id, { onDelete: 'cascade' }),
  enrichmentJobId: integer('enrichment_job_id').references(() => themeEnrichmentJobs.id, { onDelete: 'set null' }),
  type: text('type', { enum: ['tag', 'author', 'reference'] }).notNull(),
  suggestedValue: text('suggested_value').notNull(),
  context: text('context'),
  status: text('status', { enum: ['pending', 'accepted', 'rejected'] }).notNull().default('pending'),
  createdBy: integer('created_by').references(() => users.id, { onDelete: 'set null' }),
  reviewedBy: integer('reviewed_by').references(() => users.id, { onDelete: 'set null' }),
  reviewedAt: integer('reviewed_at', { mode: 'timestamp' }),
  createdAt: integer('created_at', { mode: 'timestamp' }).default(sql`CURRENT_TIMESTAMP`),
  updatedAt: integer('updated_at', { mode: 'timestamp' }).default(sql`CURRENT_TIMESTAMP`),
}, (table) => ({
  themeIdx: index('idx_entity_suggestions_theme').on(table.themeId, table.status),
  statusIdx: index('idx_entity_suggestions_status').on(table.status, table.createdAt),
}))

export const activityLogs = sqliteTable('activity_logs', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  type: text('type').notNull(),
  userId: integer('user_id').references(() => users.id, { onDelete: 'set null' }),
  targetId: integer('target_id'),
  targetType: text('target_type').notNull(),
  metadata: text('metadata').notNull().default('{}'),
  source: text('source').notNull().default('web'),
  createdAt: integer('created_at', { mode: 'timestamp' }).default(sql`(unixepoch())`),
}, (table) => ({
  typeIdx: index('idx_activity_logs_type').on(table.type),
  createdIdx: index('idx_activity_logs_created').on(table.createdAt),
  userIdx: index('idx_activity_logs_user').on(table.userId),
}))

export const settings = sqliteTable('settings', {
  key: text('key').primaryKey(),
  value: text('value').notNull(),
  updatedAt: integer('updated_at', { mode: 'timestamp' }).default(sql`CURRENT_TIMESTAMP`),
})
