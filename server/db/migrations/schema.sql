-- ============================================================================
-- VERBATIMS QUOTES APPLICATION - CONSOLIDATED DATABASE SCHEMA
-- ============================================================================
-- This file contains the complete database schema for the Verbatims quotes
-- application. It consolidates all previous migration files into a single
-- source of truth for database structure.
--
-- Generated: 2025-07-16
-- Consolidated through: 2026-07-14 (inclusive)
-- Database: SQLite (Cloudflare D1)
-- ============================================================================

-- ============================================================================
-- CORE TABLES
-- ============================================================================

-- Users table (required for foreign keys)
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  email TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL CHECK (length(name) >= 1 AND length(name) <= 70),
  password TEXT NOT NULL,
  avatar_url TEXT,
  role TEXT DEFAULT 'user' CHECK (role IN ('user', 'moderator', 'admin')),
  is_active BOOLEAN DEFAULT TRUE,
  email_verified BOOLEAN DEFAULT FALSE,
  biography TEXT,
  job TEXT,
  language TEXT DEFAULT 'en',
  preferred_content_language TEXT DEFAULT 'all',
  location TEXT DEFAULT 'On Earth',
  socials TEXT DEFAULT '[]' CHECK (json_valid(socials)),
  last_login_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- Authors table
CREATE TABLE IF NOT EXISTS authors (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  is_fictional BOOLEAN DEFAULT FALSE,
  birth_date DATE,
  birth_year INTEGER,
  birth_era TEXT DEFAULT 'ce',
  birth_month INTEGER,
  birth_day INTEGER,
  birth_is_approximate INTEGER DEFAULT 0,
  birth_calendar TEXT DEFAULT 'gregorian-proleptic',
  birth_location TEXT,
  death_date DATE,
  death_year INTEGER,
  death_era TEXT DEFAULT 'ce',
  death_month INTEGER,
  death_day INTEGER,
  death_is_approximate INTEGER DEFAULT 0,
  death_calendar TEXT DEFAULT 'gregorian-proleptic',
  death_location TEXT,
  job TEXT,
  description TEXT,
  image_url TEXT,
  image_alt TEXT,
  image_credit TEXT,
  image_credit_status TEXT,
  image_source_url TEXT,
  image_license TEXT,
  image_license_status TEXT,
  image_date TEXT,
  image_location TEXT,
  socials TEXT DEFAULT '[]' CHECK (json_valid(socials)),
  views_count INTEGER DEFAULT 0,
  likes_count INTEGER DEFAULT 0,
  shares_count INTEGER DEFAULT 0,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- Quote references table (sources/works that quotes come from)
-- secondary_type: genre/category like 'horror', 'comedy', 'biography', etc.
CREATE TABLE IF NOT EXISTS quote_references (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  original_language TEXT DEFAULT 'en',
  release_date DATE,
  description TEXT,
  primary_type TEXT NOT NULL CHECK (primary_type IN ('film', 'book', 'tv_series', 'music', 'speech', 'podcast', 'interview', 'documentary', 'media_stream', 'writings', 'video_game', 'other')),
  secondary_type TEXT,
  image_url TEXT,
  image_alt TEXT,
  image_credit TEXT,
  image_credit_status TEXT,
  image_source_url TEXT,
  image_license TEXT,
  image_license_status TEXT,
  image_date TEXT,
  image_location TEXT,
  urls TEXT DEFAULT '[]' CHECK (json_valid(urls)),
  views_count INTEGER DEFAULT 0,
  likes_count INTEGER DEFAULT 0,
  shares_count INTEGER DEFAULT 0,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- Quotes table (main content table)
CREATE TABLE IF NOT EXISTS quotes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  language TEXT DEFAULT 'en' CHECK (language IN ('en', 'fr', 'es', 'de', 'it', 'pt', 'ru', 'ja', 'zh', 'la')),
  user_id INTEGER NOT NULL,
  status TEXT DEFAULT 'draft' CHECK (status IN ('draft', 'pending', 'approved', 'rejected')),
  moderator_id INTEGER,
  moderated_at DATETIME,
  rejection_reason TEXT,
  views_count INTEGER DEFAULT 0,
  likes_count INTEGER DEFAULT 0,
  shares_count INTEGER DEFAULT 0,
  is_featured BOOLEAN DEFAULT FALSE,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id),
  FOREIGN KEY (moderator_id) REFERENCES users(id)
);

-- Social queue for automated publishing
CREATE TABLE IF NOT EXISTS social_queue (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  quote_id INTEGER,
  content_type TEXT NOT NULL DEFAULT 'quote' CHECK (content_type IN ('quote', 'spotlight', 'theme')),
  source_type TEXT NOT NULL DEFAULT 'quote',
  source_id INTEGER NOT NULL,
  media_url TEXT,
  platform TEXT NOT NULL DEFAULT 'x' CHECK (platform IN ('x', 'bluesky', 'instagram', 'threads', 'facebook', 'pinterest')),
  status TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'processing', 'posted', 'failed')),
  position INTEGER NOT NULL DEFAULT 0,
  scheduled_for DATETIME,
  created_by INTEGER,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (quote_id) REFERENCES quotes(id) ON DELETE CASCADE,
  FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
);

-- Social posting history and audit trail
CREATE TABLE IF NOT EXISTS social_posts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  quote_id INTEGER,
  content_type TEXT NOT NULL DEFAULT 'quote' CHECK (content_type IN ('quote', 'spotlight', 'theme')),
  source_type TEXT NOT NULL DEFAULT 'quote',
  source_id INTEGER NOT NULL,
  queue_id INTEGER,
  platform TEXT NOT NULL DEFAULT 'x' CHECK (platform IN ('x', 'bluesky', 'instagram', 'threads', 'facebook', 'pinterest')),
  status TEXT NOT NULL CHECK (status IN ('success', 'failed')),
  post_text TEXT NOT NULL,
  post_url TEXT,
  external_post_id TEXT,
  error_message TEXT,
  idempotency_key TEXT NOT NULL UNIQUE,
  posted_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (quote_id) REFERENCES quotes(id) ON DELETE CASCADE,
  FOREIGN KEY (queue_id) REFERENCES social_queue(id) ON DELETE SET NULL
);

-- ============================================================================
-- TAGGING SYSTEM
-- ============================================================================

-- Tags for categorizing quotes
CREATE TABLE IF NOT EXISTS tags (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL UNIQUE,
  description TEXT,
  category TEXT,
  color TEXT DEFAULT '#3B82F6',
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- Many-to-many relationship between quotes and tags
CREATE TABLE IF NOT EXISTS quote_tags (
  quote_id INTEGER,
  tag_id INTEGER,
  PRIMARY KEY (quote_id, tag_id),
  FOREIGN KEY (quote_id) REFERENCES quotes(id) ON DELETE CASCADE,
  FOREIGN KEY (tag_id) REFERENCES tags(id) ON DELETE CASCADE
);

-- Quote attributions allow one quote text to have multiple author/reference pairs.
CREATE TABLE IF NOT EXISTS quote_attributions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  quote_id INTEGER NOT NULL,
  author_id INTEGER,
  reference_id INTEGER,
  is_primary BOOLEAN NOT NULL DEFAULT TRUE,
  status TEXT NOT NULL DEFAULT 'unverified' CHECK (status IN ('unverified', 'manually_verified', 'externally_verified', 'disputed')),
  verified_by INTEGER,
  verified_at DATETIME,
  notes TEXT,
  created_by INTEGER,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (quote_id) REFERENCES quotes(id) ON DELETE CASCADE,
  FOREIGN KEY (author_id) REFERENCES authors(id) ON DELETE SET NULL,
  FOREIGN KEY (reference_id) REFERENCES quote_references(id) ON DELETE SET NULL,
  FOREIGN KEY (verified_by) REFERENCES users(id) ON DELETE SET NULL,
  FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
);

-- Occurrences record where a quote is used, repeated, or performed.
CREATE TABLE IF NOT EXISTS quote_occurrences (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  quote_id INTEGER NOT NULL,
  attribution_id INTEGER,
  author_id INTEGER,
  reference_id INTEGER,
  occurrence_type TEXT NOT NULL DEFAULT 'quotation' CHECK (occurrence_type IN ('origin', 'quotation', 'adaptation', 'performance', 'other')),
  occurred_at TEXT,
  date_notes TEXT,
  context TEXT,
  excerpt TEXT,
  notes TEXT,
  created_by INTEGER,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (quote_id) REFERENCES quotes(id) ON DELETE CASCADE,
  FOREIGN KEY (attribution_id) REFERENCES quote_attributions(id) ON DELETE SET NULL,
  FOREIGN KEY (author_id) REFERENCES authors(id) ON DELETE SET NULL,
  FOREIGN KEY (reference_id) REFERENCES quote_references(id) ON DELETE SET NULL,
  FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
);

-- Documentary sources may support an attribution directly or a specific occurrence.
CREATE TABLE IF NOT EXISTS quote_sources (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  quote_id INTEGER NOT NULL,
  attribution_id INTEGER,
  occurrence_id INTEGER,
  source_type TEXT NOT NULL,
  source_medium TEXT CHECK (source_medium IN ('book', 'web_page', 'transcript', 'audio', 'audiovisual', 'document', 'other')),
  source_url TEXT,
  label TEXT,
  locator_type TEXT CHECK (locator_type IN ('page', 'chapter', 'timecode')),
  locator_value TEXT,
  translator_name TEXT,
  verification_status TEXT NOT NULL DEFAULT 'unverified' CHECK (verification_status IN ('unverified', 'manually_verified', 'externally_verified', 'disputed')),
  verified_by INTEGER,
  verified_at DATETIME,
  notes TEXT,
  is_primary BOOLEAN NOT NULL DEFAULT FALSE,
  created_by INTEGER,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (quote_id) REFERENCES quotes(id) ON DELETE CASCADE,
  FOREIGN KEY (attribution_id) REFERENCES quote_attributions(id) ON DELETE SET NULL,
  FOREIGN KEY (occurrence_id) REFERENCES quote_occurrences(id) ON DELETE SET NULL,
  FOREIGN KEY (verified_by) REFERENCES users(id) ON DELETE SET NULL,
  FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
);

-- Idempotency records and temporary generated-ID handoff for atomic quote creation.
CREATE TABLE IF NOT EXISTS quote_creation_requests (
  request_key TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL,
  payload_hash TEXT NOT NULL DEFAULT '',
  author_id INTEGER,
  reference_id INTEGER,
  quote_id INTEGER REFERENCES quotes(id) ON DELETE SET NULL,
  primary_attribution_id INTEGER,
  created_at INTEGER NOT NULL DEFAULT (unixepoch())
);

CREATE TABLE IF NOT EXISTS quote_name_claims (
  normalized_name TEXT PRIMARY KEY
);

CREATE INDEX IF NOT EXISTS idx_quote_attributions_quote ON quote_attributions(quote_id);
CREATE INDEX IF NOT EXISTS idx_quote_attributions_author ON quote_attributions(author_id);
CREATE INDEX IF NOT EXISTS idx_quote_attributions_reference ON quote_attributions(reference_id);
CREATE INDEX IF NOT EXISTS idx_quote_attributions_status ON quote_attributions(status);
CREATE INDEX IF NOT EXISTS idx_quote_sources_quote ON quote_sources(quote_id);
CREATE INDEX IF NOT EXISTS idx_quote_sources_attribution ON quote_sources(attribution_id);
CREATE INDEX IF NOT EXISTS idx_quote_occurrences_quote ON quote_occurrences(quote_id);
CREATE INDEX IF NOT EXISTS idx_quote_occurrences_attribution ON quote_occurrences(attribution_id);
CREATE INDEX IF NOT EXISTS idx_quote_occurrences_author ON quote_occurrences(author_id);
CREATE INDEX IF NOT EXISTS idx_quote_occurrences_reference ON quote_occurrences(reference_id);
CREATE INDEX IF NOT EXISTS idx_quote_sources_occurrence ON quote_sources(occurrence_id);
CREATE INDEX IF NOT EXISTS idx_quote_sources_status ON quote_sources(verification_status);

CREATE TRIGGER IF NOT EXISTS quote_occurrences_require_matching_attribution_on_insert
BEFORE INSERT ON quote_occurrences
WHEN NEW.attribution_id IS NOT NULL AND NOT EXISTS (
  SELECT 1 FROM quote_attributions
  WHERE id = NEW.attribution_id AND quote_id = NEW.quote_id
)
BEGIN
  SELECT RAISE(ABORT, 'An occurrence must belong to an attribution of the same quote');
END;

CREATE TRIGGER IF NOT EXISTS quote_occurrences_require_matching_attribution_on_update
BEFORE UPDATE OF quote_id, attribution_id ON quote_occurrences
WHEN NEW.attribution_id IS NOT NULL AND NOT EXISTS (
  SELECT 1 FROM quote_attributions
  WHERE id = NEW.attribution_id AND quote_id = NEW.quote_id
)
BEGIN
  SELECT RAISE(ABORT, 'An occurrence must belong to an attribution of the same quote');
END;

CREATE TRIGGER IF NOT EXISTS quote_occurrences_require_matching_sources_on_update
BEFORE UPDATE OF quote_id, attribution_id ON quote_occurrences
WHEN EXISTS (
  SELECT 1 FROM quote_sources
  WHERE occurrence_id = NEW.id
    AND (quote_id != NEW.quote_id OR (NEW.attribution_id IS NOT NULL AND attribution_id != NEW.attribution_id))
)
BEGIN
  SELECT RAISE(ABORT, 'An occurrence must keep its linked sources on the same attribution');
END;

CREATE TRIGGER IF NOT EXISTS quote_sources_require_matching_attribution_on_insert
BEFORE INSERT ON quote_sources
WHEN NEW.attribution_id IS NOT NULL AND NOT EXISTS (
  SELECT 1 FROM quote_attributions
  WHERE id = NEW.attribution_id AND quote_id = NEW.quote_id
)
BEGIN
  SELECT RAISE(ABORT, 'A source must belong to an attribution of the same quote');
END;

CREATE TRIGGER IF NOT EXISTS quote_sources_require_matching_attribution_on_update
BEFORE UPDATE OF quote_id, attribution_id ON quote_sources
WHEN NEW.attribution_id IS NOT NULL AND NOT EXISTS (
  SELECT 1 FROM quote_attributions
  WHERE id = NEW.attribution_id AND quote_id = NEW.quote_id
)
BEGIN
  SELECT RAISE(ABORT, 'A source must belong to an attribution of the same quote');
END;

CREATE TRIGGER IF NOT EXISTS quote_sources_require_matching_occurrence_on_insert
BEFORE INSERT ON quote_sources
WHEN NEW.occurrence_id IS NOT NULL AND NOT EXISTS (
  SELECT 1 FROM quote_occurrences
  WHERE id = NEW.occurrence_id AND quote_id = NEW.quote_id
    AND (attribution_id IS NULL OR NEW.attribution_id IS NULL OR attribution_id = NEW.attribution_id)
)
BEGIN
  SELECT RAISE(ABORT, 'A source occurrence must match its quote and attribution');
END;

CREATE TRIGGER IF NOT EXISTS quote_sources_require_matching_occurrence_on_update
BEFORE UPDATE OF quote_id, attribution_id, occurrence_id ON quote_sources
WHEN NEW.occurrence_id IS NOT NULL AND NOT EXISTS (
  SELECT 1 FROM quote_occurrences
  WHERE id = NEW.occurrence_id AND quote_id = NEW.quote_id
    AND (attribution_id IS NULL OR NEW.attribution_id IS NULL OR attribution_id = NEW.attribution_id)
)
BEGIN
  SELECT RAISE(ABORT, 'A source occurrence must match its quote and attribution');
END;

-- Research workflow is separate from source and attribution verification.
CREATE TABLE IF NOT EXISTS quote_audit_reviews (
  quote_id INTEGER PRIMARY KEY NOT NULL,
  progress TEXT NOT NULL DEFAULT 'pending'
    CHECK (progress IN ('pending', 'in_progress', 'awaiting_review', 'reviewed')),
  outcome TEXT
    CHECK (outcome IS NULL OR outcome IN ('source_candidate_found', 'possible_misattribution', 'primary_source_confirmed', 'no_primary_source_found', 'disputed', 'inconclusive')),
  notes TEXT,
  reviewed_by INTEGER,
  reviewed_at DATETIME,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (quote_id) REFERENCES quotes(id) ON DELETE CASCADE,
  FOREIGN KEY (reviewed_by) REFERENCES users(id) ON DELETE SET NULL
);
CREATE INDEX IF NOT EXISTS idx_quote_audit_reviews_progress ON quote_audit_reviews(progress);
CREATE INDEX IF NOT EXISTS idx_quote_audit_reviews_outcome ON quote_audit_reviews(outcome);

-- ============================================================================
-- USER INTERACTIONS & COLLECTIONS
-- ============================================================================

-- User likes system (polymorphic - can like quotes, authors, or references)
CREATE TABLE IF NOT EXISTS user_likes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  likeable_type TEXT NOT NULL CHECK (likeable_type IN ('quote', 'author', 'reference')),
  likeable_id INTEGER NOT NULL,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(user_id, likeable_type, likeable_id),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

-- User collections for organizing favorite quotes
CREATE TABLE IF NOT EXISTS user_collections (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  name TEXT NOT NULL,
  description TEXT,
  is_public BOOLEAN DEFAULT FALSE,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

-- Many-to-many relationship between collections and quotes
CREATE TABLE IF NOT EXISTS collection_quotes (
  collection_id INTEGER,
  quote_id INTEGER,
  added_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (collection_id, quote_id),
  FOREIGN KEY (collection_id) REFERENCES user_collections(id) ON DELETE CASCADE,
  FOREIGN KEY (quote_id) REFERENCES quotes(id) ON DELETE CASCADE
);

-- ============================================================================
-- AUTHENTICATION & SESSION MANAGEMENT
-- ============================================================================

-- User sessions for authentication management
CREATE TABLE IF NOT EXISTS user_sessions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  session_token TEXT NOT NULL UNIQUE,
  expires_at DATETIME NOT NULL,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

-- ============================================================================
-- MODERATION & REPORTING SYSTEM
-- ============================================================================

-- Quote reports for content moderation
CREATE TABLE IF NOT EXISTS quote_reports (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  quote_id INTEGER NOT NULL,
  reporter_id INTEGER NOT NULL,
  reason TEXT NOT NULL CHECK (reason IN ('spam', 'inappropriate', 'copyright', 'misinformation', 'other')),
  description TEXT,
  status TEXT DEFAULT 'pending' CHECK (status IN ('pending', 'reviewed', 'resolved')),
  reviewed_by INTEGER,
  reviewed_at DATETIME,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (quote_id) REFERENCES quotes(id) ON DELETE CASCADE,
  FOREIGN KEY (reporter_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (reviewed_by) REFERENCES users(id)
);

-- General and content-specific user messages/reports (supports anonymous)
-- NOTE: user_id is NULL for anonymous messages
--       name and email are optional for anonymous messages
--       target_id is nullable when general
--       IP address is for anonymous rate limiting
CREATE TABLE IF NOT EXISTS user_messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER,
  name TEXT,
  email TEXT,
  category TEXT NOT NULL CHECK (category IN ('bug', 'feature', 'feedback', 'content', 'other')),
  subject TEXT,
  tags TEXT DEFAULT '[]' CHECK (json_valid(tags)),
  message TEXT NOT NULL CHECK (length(message) >= 10 AND length(message) <= 4000),
  target_type TEXT DEFAULT 'general' CHECK (target_type IN ('general', 'quote', 'author', 'reference')),
  target_id INTEGER,
  theme_id INTEGER,
  image_variant TEXT,
  reported_image_url TEXT,
  ip_address TEXT,
  user_agent TEXT,
  status TEXT DEFAULT 'new' CHECK (status IN ('new', 'triaged', 'spam', 'resolved')),
  reviewed_by INTEGER,
  reviewed_at DATETIME,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL,
  FOREIGN KEY (reviewed_by) REFERENCES users(id) ON DELETE SET NULL,
  FOREIGN KEY (theme_id) REFERENCES themes(id) ON DELETE SET NULL
);

-- ============================================================================
-- ANALYTICS & TRACKING
-- ============================================================================

-- Quote views tracking for analytics and engagement metrics
-- NOTE: user_id is NULL for anonymous views
--       ip_address is for anonymous tracking
CREATE TABLE IF NOT EXISTS quote_views (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  quote_id INTEGER NOT NULL,
  user_id INTEGER,
  ip_address TEXT,
  user_agent TEXT,
  viewed_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (quote_id) REFERENCES quotes(id) ON DELETE CASCADE,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
);

-- Author views tracking for analytics and engagement metrics
-- NOTE: user_id is NULL for anonymous views
--       ip_address is for anonymous tracking
CREATE TABLE IF NOT EXISTS author_views (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  author_id INTEGER NOT NULL,
  user_id INTEGER,
  ip_address TEXT,
  user_agent TEXT,
  viewed_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (author_id) REFERENCES authors(id) ON DELETE CASCADE,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
);

-- Reference views tracking for analytics and engagement metrics
-- NOTE: user_id is NULL for anonymous views
--       ip_address is for anonymous tracking
CREATE TABLE IF NOT EXISTS reference_views (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  reference_id INTEGER NOT NULL,
  user_id INTEGER,
  ip_address TEXT,
  user_agent TEXT,
  viewed_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (reference_id) REFERENCES quote_references(id) ON DELETE CASCADE,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
);

-- Export logs for tracking admin data exports (unified for all data types)
CREATE TABLE IF NOT EXISTS export_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  export_id TEXT NOT NULL UNIQUE,
  filename TEXT NOT NULL,
  format TEXT NOT NULL,
  data_type TEXT NOT NULL CHECK (data_type IN ('all', 'authors', 'quotes', 'references', 'tags', 'users')),
  filters_applied TEXT,
  record_count INTEGER,
  file_size INTEGER,
  user_id INTEGER,
  include_relations BOOLEAN DEFAULT FALSE,
  include_metadata BOOLEAN DEFAULT FALSE,
  download_count INTEGER DEFAULT 0,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  expires_at DATETIME DEFAULT (datetime('now', '+24 hours')),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
);

-- Import logs for tracking admin data imports (unified for all data types)
CREATE TABLE IF NOT EXISTS import_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  import_id TEXT NOT NULL UNIQUE,
  filename TEXT,
  format TEXT NOT NULL,
  data_type TEXT NOT NULL CHECK (data_type IN ('all', 'authors', 'quotes', 'references', 'tags', 'users')),
  record_count INTEGER,
  successful_count INTEGER,
  failed_count INTEGER,
  warnings_count INTEGER,
  user_id INTEGER,
  options TEXT,
  status TEXT NOT NULL CHECK (status IN ('pending','processing','completed','failed')),
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  completed_at DATETIME,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
);

-- Import logs indexes
CREATE INDEX IF NOT EXISTS idx_import_logs_import_id ON import_logs(import_id);
CREATE INDEX IF NOT EXISTS idx_import_logs_status ON import_logs(status);
CREATE INDEX IF NOT EXISTS idx_import_logs_created ON import_logs(created_at DESC);

-- Social queue indexes
CREATE INDEX IF NOT EXISTS idx_social_queue_platform_status_position ON social_queue(platform, status, position);
CREATE INDEX IF NOT EXISTS idx_social_queue_status_scheduled ON social_queue(status, scheduled_for);
CREATE INDEX IF NOT EXISTS idx_social_queue_quote ON social_queue(quote_id);
CREATE INDEX IF NOT EXISTS idx_social_queue_source_platform_status_position ON social_queue(source_type, source_id, platform, status, position);
CREATE INDEX IF NOT EXISTS idx_social_queue_content_type_status ON social_queue(content_type, status, scheduled_for);
CREATE UNIQUE INDEX IF NOT EXISTS idx_social_queue_theme_once ON social_queue(source_type, source_id, platform) WHERE content_type = 'theme';
CREATE UNIQUE INDEX IF NOT EXISTS idx_social_queue_spotlight_once ON social_queue(source_type, source_id, platform) WHERE content_type = 'spotlight';

-- Social posts indexes
CREATE INDEX IF NOT EXISTS idx_social_posts_quote_platform ON social_posts(quote_id, platform);
CREATE INDEX IF NOT EXISTS idx_social_posts_source_platform ON social_posts(source_type, source_id, platform);
CREATE INDEX IF NOT EXISTS idx_social_posts_posted_at ON social_posts(posted_at DESC);
CREATE INDEX IF NOT EXISTS idx_social_posts_queue ON social_posts(queue_id);

-- Backup files stored in Cloudflare R2 via NuxtHub blob storage
-- Field notes:
--   file_key: R2 object key (unique identifier)
--   export_log_id: Link to export_logs (optional for standalone backups)
--   import_log_id: Link to import_logs (optional for import backups)
--   filename: Original filename
--   file_path: Full R2 path (archives/YYYY-MM-DD/filename)
--   compressed_size: Compressed size if gzipped
--   content_hash: SHA-256 hash for integrity verification
--   compression_type: 'none', 'gzip'
--   retention_days: Retention period in days
--   last_accessed_at: Track access for analytics
--   access_count: Download count
--   metadata: JSON metadata (export config, etc.)
CREATE TABLE IF NOT EXISTS backup_files (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  file_key TEXT NOT NULL UNIQUE,
  export_log_id INTEGER,
  import_log_id INTEGER,
  filename TEXT NOT NULL,
  file_path TEXT NOT NULL,
  file_size INTEGER,
  compressed_size INTEGER,
  content_hash TEXT,
  compression_type TEXT DEFAULT 'none',
  storage_status TEXT DEFAULT 'uploading' CHECK (storage_status IN ('uploading', 'stored', 'failed', 'expired')),
  retention_days INTEGER DEFAULT 90,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  uploaded_at DATETIME,
  expires_at DATETIME,
  last_accessed_at DATETIME,
  access_count INTEGER DEFAULT 0,
  metadata TEXT,
  
  FOREIGN KEY (export_log_id) REFERENCES export_logs(id) ON DELETE CASCADE,
  FOREIGN KEY (import_log_id) REFERENCES import_logs(id) ON DELETE CASCADE
);

-- ============================================================================
-- INDEXES FOR PERFORMANCE OPTIMIZATION
-- ============================================================================

-- User table indexes
CREATE INDEX IF NOT EXISTS idx_users_email ON users(email);
CREATE INDEX IF NOT EXISTS idx_users_role ON users(role);

-- Quote table indexes
CREATE INDEX IF NOT EXISTS idx_quotes_status ON quotes(status);
CREATE INDEX IF NOT EXISTS idx_quotes_user ON quotes(user_id);
CREATE INDEX IF NOT EXISTS idx_quotes_created ON quotes(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_quotes_featured ON quotes(is_featured);
CREATE INDEX IF NOT EXISTS idx_quotes_language ON quotes(language);

-- FTS5 full-text search index for quotes
CREATE VIRTUAL TABLE IF NOT EXISTS quotes_fts USING fts5(
  name,
  content=quotes,
  content_rowid=id,
  tokenize='porter unicode61'
);

CREATE TRIGGER IF NOT EXISTS quotes_fts_ai AFTER INSERT ON quotes BEGIN
  INSERT INTO quotes_fts(rowid, name) VALUES (new.id, new.name);
END;

CREATE TRIGGER IF NOT EXISTS quotes_fts_ad AFTER DELETE ON quotes BEGIN
  INSERT INTO quotes_fts(quotes_fts, rowid, name) VALUES('delete', old.id, old.name);
END;

CREATE TRIGGER IF NOT EXISTS quotes_fts_au AFTER UPDATE ON quotes BEGIN
  INSERT INTO quotes_fts(quotes_fts, rowid, name) VALUES('delete', old.id, old.name);
  INSERT INTO quotes_fts(rowid, name) VALUES (new.id, new.name);
END;

-- Author table indexes
CREATE INDEX IF NOT EXISTS idx_authors_name ON authors(name);

-- Reference table indexes
CREATE INDEX IF NOT EXISTS idx_references_type ON quote_references(primary_type);

-- User interaction indexes
CREATE INDEX IF NOT EXISTS idx_user_likes_user ON user_likes(user_id);
CREATE INDEX IF NOT EXISTS idx_user_likes_likeable ON user_likes(likeable_type, likeable_id);

-- Session management indexes
CREATE INDEX IF NOT EXISTS idx_user_sessions_token ON user_sessions(session_token);
CREATE INDEX IF NOT EXISTS idx_user_sessions_expires ON user_sessions(expires_at);

-- Moderation indexes
CREATE INDEX IF NOT EXISTS idx_quote_reports_status ON quote_reports(status);
CREATE INDEX IF NOT EXISTS idx_user_messages_created ON user_messages(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_user_messages_category ON user_messages(category);
CREATE INDEX IF NOT EXISTS idx_user_messages_status ON user_messages(status);
CREATE INDEX IF NOT EXISTS idx_user_messages_target ON user_messages(target_type, target_id);
CREATE INDEX IF NOT EXISTS idx_user_messages_user ON user_messages(user_id);
CREATE INDEX IF NOT EXISTS idx_user_messages_ip ON user_messages(ip_address);

-- Analytics indexes
CREATE INDEX IF NOT EXISTS idx_quote_views_quote ON quote_views(quote_id);
CREATE INDEX IF NOT EXISTS idx_quote_views_user ON quote_views(user_id);
CREATE INDEX IF NOT EXISTS idx_quote_views_date ON quote_views(viewed_at DESC);

CREATE INDEX IF NOT EXISTS idx_author_views_author ON author_views(author_id);
CREATE INDEX IF NOT EXISTS idx_author_views_user ON author_views(user_id);
CREATE INDEX IF NOT EXISTS idx_author_views_date ON author_views(viewed_at DESC);

CREATE INDEX IF NOT EXISTS idx_reference_views_reference ON reference_views(reference_id);
CREATE INDEX IF NOT EXISTS idx_reference_views_user ON reference_views(user_id);
CREATE INDEX IF NOT EXISTS idx_reference_views_date ON reference_views(viewed_at DESC);

-- Export logs indexes
CREATE INDEX IF NOT EXISTS idx_export_logs_export_id ON export_logs(export_id);
CREATE INDEX IF NOT EXISTS idx_export_logs_user ON export_logs(user_id);
CREATE INDEX IF NOT EXISTS idx_export_logs_data_type ON export_logs(data_type);
CREATE INDEX IF NOT EXISTS idx_export_logs_created ON export_logs(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_export_logs_expires ON export_logs(expires_at);

-- Backup files indexes
CREATE INDEX IF NOT EXISTS idx_backup_files_import_log ON backup_files(import_log_id);

CREATE INDEX IF NOT EXISTS idx_backup_files_file_key ON backup_files(file_key);
CREATE INDEX IF NOT EXISTS idx_backup_files_export_log ON backup_files(export_log_id);
CREATE INDEX IF NOT EXISTS idx_backup_files_status ON backup_files(storage_status);
CREATE INDEX IF NOT EXISTS idx_backup_files_created ON backup_files(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_backup_files_expires ON backup_files(expires_at);
CREATE INDEX IF NOT EXISTS idx_backup_files_path ON backup_files(file_path);

-- ============================================================================
-- TRIGGERS FOR AUTOMATIC TIMESTAMP UPDATES
-- ============================================================================

-- Update users.updated_at on any update
CREATE TRIGGER IF NOT EXISTS update_users_timestamp
AFTER UPDATE ON users
FOR EACH ROW
BEGIN
  UPDATE users SET updated_at = CURRENT_TIMESTAMP WHERE id = OLD.id;
END;

-- Update quotes.updated_at on any update
CREATE TRIGGER IF NOT EXISTS update_quotes_timestamp
AFTER UPDATE ON quotes
FOR EACH ROW
BEGIN
  UPDATE quotes SET updated_at = CURRENT_TIMESTAMP WHERE id = OLD.id;
END;

-- Update authors.updated_at on any update
CREATE TRIGGER IF NOT EXISTS update_authors_timestamp
AFTER UPDATE ON authors
FOR EACH ROW
BEGIN
  UPDATE authors SET updated_at = CURRENT_TIMESTAMP WHERE id = OLD.id;
END;

-- Update quote_references.updated_at on any update
CREATE TRIGGER IF NOT EXISTS update_references_timestamp
AFTER UPDATE ON quote_references
FOR EACH ROW
BEGIN
  UPDATE quote_references SET updated_at = CURRENT_TIMESTAMP WHERE id = OLD.id;
END;

-- Update user_collections.updated_at on any update
CREATE TRIGGER IF NOT EXISTS update_collections_timestamp
AFTER UPDATE ON user_collections
FOR EACH ROW
BEGIN
  UPDATE user_collections SET updated_at = CURRENT_TIMESTAMP WHERE id = OLD.id;
END;

-- ============================================================================
-- TRIGGERS FOR MAINTAINING COUNTS AND METRICS
-- ============================================================================

-- Increment view count when a quote is viewed
CREATE TRIGGER IF NOT EXISTS increment_quote_views
AFTER INSERT ON quote_views
FOR EACH ROW
BEGIN
  UPDATE quotes SET views_count = views_count + 1 WHERE id = NEW.quote_id;
END;

-- Increment view count when an author is viewed
CREATE TRIGGER IF NOT EXISTS increment_author_views
AFTER INSERT ON author_views
FOR EACH ROW
BEGIN
  UPDATE authors SET views_count = views_count + 1 WHERE id = NEW.author_id;
END;

-- Increment likes count when a user likes something (polymorphic)
CREATE TRIGGER IF NOT EXISTS increment_likes_count
AFTER INSERT ON user_likes
FOR EACH ROW
BEGIN
  UPDATE quotes SET likes_count = likes_count + 1
  WHERE NEW.likeable_type = 'quote' AND id = NEW.likeable_id;

  UPDATE authors SET likes_count = likes_count + 1
  WHERE NEW.likeable_type = 'author' AND id = NEW.likeable_id;

  UPDATE quote_references SET likes_count = likes_count + 1
  WHERE NEW.likeable_type = 'reference' AND id = NEW.likeable_id;
END;

-- Increment view count when a reference is viewed
CREATE TRIGGER IF NOT EXISTS increment_reference_views
AFTER INSERT ON reference_views
FOR EACH ROW
BEGIN
  UPDATE quote_references SET views_count = views_count + 1 WHERE id = NEW.reference_id;
END;

-- Decrement likes count when a user unlikes something (polymorphic)
CREATE TRIGGER IF NOT EXISTS decrement_likes_count
AFTER DELETE ON user_likes
FOR EACH ROW
BEGIN
  UPDATE quotes SET likes_count = likes_count - 1
  WHERE OLD.likeable_type = 'quote' AND id = OLD.likeable_id;

  UPDATE authors SET likes_count = likes_count - 1
  WHERE OLD.likeable_type = 'author' AND id = OLD.likeable_id;

  UPDATE quote_references SET likes_count = likes_count - 1
  WHERE OLD.likeable_type = 'reference' AND id = OLD.likeable_id;
END;

-- Password reset tokens
CREATE TABLE IF NOT EXISTS password_reset_tokens (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token TEXT NOT NULL UNIQUE,
  expires_at DATETIME NOT NULL,
  used_at DATETIME,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_password_reset_tokens_token ON password_reset_tokens(token);
CREATE INDEX IF NOT EXISTS idx_password_reset_tokens_user ON password_reset_tokens(user_id);
CREATE INDEX IF NOT EXISTS idx_password_reset_tokens_expires ON password_reset_tokens(expires_at);

-- Email verification tokens
CREATE TABLE IF NOT EXISTS email_verification_tokens (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token TEXT NOT NULL UNIQUE,
  expires_at DATETIME NOT NULL,
  used_at DATETIME,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_email_verification_tokens_token ON email_verification_tokens(token);
CREATE INDEX IF NOT EXISTS idx_email_verification_tokens_user ON email_verification_tokens(user_id);
CREATE INDEX IF NOT EXISTS idx_email_verification_tokens_expires ON email_verification_tokens(expires_at);

CREATE TABLE IF NOT EXISTS email_change_tokens (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  new_email TEXT NOT NULL,
  token_hash TEXT NOT NULL UNIQUE,
  expires_at DATETIME NOT NULL,
  used_at DATETIME,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_email_change_tokens_user ON email_change_tokens(user_id);
CREATE INDEX IF NOT EXISTS idx_email_change_tokens_email ON email_change_tokens(new_email);
CREATE INDEX IF NOT EXISTS idx_email_change_tokens_expires ON email_change_tokens(expires_at);

-- ============================================================================
-- ENTITY ENRICHMENT SYSTEM
-- ============================================================================

-- Entity verification state tracks the verification status of authors and references
CREATE TABLE IF NOT EXISTS entity_verification_state (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  entity_type TEXT NOT NULL CHECK (entity_type IN ('author', 'reference')),
  entity_id INTEGER NOT NULL,
  verification_status TEXT NOT NULL DEFAULT 'queued' CHECK (verification_status IN ('queued', 'processing', 'verified', 'review', 'failed')),
  last_verified_at INTEGER,
  next_check_at INTEGER,
  last_enqueued_at INTEGER,
  last_successful_job_id INTEGER,
  last_source TEXT,
  last_external_id TEXT,
  last_confidence_score INTEGER,
  review_required INTEGER DEFAULT 0,
  last_error TEXT,
  created_at INTEGER DEFAULT CURRENT_TIMESTAMP,
  updated_at INTEGER DEFAULT CURRENT_TIMESTAMP
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_entity_verification_state_unique
  ON entity_verification_state(entity_type, entity_id);

CREATE INDEX IF NOT EXISTS idx_entity_verification_state_due
  ON entity_verification_state(entity_type, next_check_at, verification_status);

-- Entity enrichment jobs queue
CREATE TABLE IF NOT EXISTS entity_enrichment_jobs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  job_id TEXT NOT NULL UNIQUE,
  entity_type TEXT NOT NULL CHECK (entity_type IN ('author', 'reference')),
  entity_id INTEGER NOT NULL,
  reason TEXT NOT NULL DEFAULT 'manual' CHECK (reason IN ('never_verified', 'stale', 'manual', 'retry')),
  status TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'processing', 'completed', 'failed', 'cancelled')),
  trigger_source TEXT NOT NULL DEFAULT 'manual' CHECK (trigger_source IN ('cron', 'manual')),
  priority INTEGER NOT NULL DEFAULT 0,
  attempt_count INTEGER NOT NULL DEFAULT 0,
  max_attempts INTEGER NOT NULL DEFAULT 3,
  scheduled_for INTEGER DEFAULT CURRENT_TIMESTAMP,
  started_at INTEGER,
  completed_at INTEGER,
  applied_at INTEGER,
  result_payload TEXT,
  result_summary TEXT,
  created_by INTEGER,
  payload TEXT DEFAULT '{}',
  error_message TEXT,
  created_at INTEGER DEFAULT CURRENT_TIMESTAMP,
  updated_at INTEGER DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_entity_enrichment_jobs_status_scheduled
  ON entity_enrichment_jobs(status, scheduled_for);

CREATE INDEX IF NOT EXISTS idx_entity_enrichment_jobs_entity_status
  ON entity_enrichment_jobs(entity_type, entity_id, status);

CREATE INDEX IF NOT EXISTS idx_entity_enrichment_jobs_created
  ON entity_enrichment_jobs(created_at);

-- Entity enrichment field proposals for review workflow
CREATE TABLE IF NOT EXISTS entity_enrichment_field_proposals (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  job_id INTEGER NOT NULL,
  entity_type TEXT NOT NULL CHECK (entity_type IN ('author', 'reference')),
  entity_id INTEGER NOT NULL,
  field_name TEXT NOT NULL,
  current_value TEXT,
  proposed_value TEXT,
  confidence INTEGER NOT NULL DEFAULT 0,
  overwrite INTEGER NOT NULL DEFAULT 0,
  recommended INTEGER NOT NULL DEFAULT 0,
  source_labels TEXT DEFAULT '[]',
  source_urls TEXT DEFAULT '[]',
  external_source_type TEXT,
  external_source_id TEXT,
  rationale TEXT,
  proposed_by_type TEXT NOT NULL DEFAULT 'system' CHECK (proposed_by_type IN ('system', 'user')),
  proposed_by_user_id INTEGER,
  decision_status TEXT NOT NULL DEFAULT 'pending' CHECK (decision_status IN ('pending', 'accepted', 'rejected', 'applied', 'skipped')),
  decided_by INTEGER,
  decided_at INTEGER,
  applied_by INTEGER,
  applied_at INTEGER,
  created_at INTEGER DEFAULT CURRENT_TIMESTAMP,
  updated_at INTEGER DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (job_id) REFERENCES entity_enrichment_jobs(id) ON DELETE CASCADE,
  FOREIGN KEY (proposed_by_user_id) REFERENCES users(id) ON DELETE SET NULL,
  FOREIGN KEY (decided_by) REFERENCES users(id) ON DELETE SET NULL,
  FOREIGN KEY (applied_by) REFERENCES users(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_entity_enrichment_field_proposals_job
  ON entity_enrichment_field_proposals(job_id);

CREATE INDEX IF NOT EXISTS idx_entity_enrichment_field_proposals_entity_field
  ON entity_enrichment_field_proposals(entity_type, entity_id, field_name);

CREATE INDEX IF NOT EXISTS idx_entity_enrichment_field_proposals_decision
  ON entity_enrichment_field_proposals(decision_status, created_at);

-- Entity field change history for audit trail
CREATE TABLE IF NOT EXISTS entity_field_change_history (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  entity_type TEXT NOT NULL CHECK (entity_type IN ('author', 'reference')),
  entity_id INTEGER NOT NULL,
  field_name TEXT NOT NULL,
  previous_value TEXT,
  new_value TEXT,
  change_origin TEXT NOT NULL DEFAULT 'enrichment_review' CHECK (change_origin IN ('enrichment_auto', 'enrichment_review', 'manual')),
  job_id INTEGER,
  proposal_id INTEGER,
  changed_by INTEGER,
  created_at INTEGER DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (job_id) REFERENCES entity_enrichment_jobs(id) ON DELETE SET NULL,
  FOREIGN KEY (proposal_id) REFERENCES entity_enrichment_field_proposals(id) ON DELETE SET NULL,
  FOREIGN KEY (changed_by) REFERENCES users(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_entity_field_change_history_entity_field
  ON entity_field_change_history(entity_type, entity_id, field_name);

CREATE INDEX IF NOT EXISTS idx_entity_field_change_history_created
  ON entity_field_change_history(created_at);

-- ============================================================================
-- THEMES
-- ============================================================================
CREATE TABLE IF NOT EXISTS themes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  description TEXT,
  image_url TEXT,
  image_alt TEXT,
  image_credit TEXT,
  image_source_url TEXT,
  image_license TEXT,
  image_date TEXT,
  image_location TEXT,
  mobile_image_url TEXT,
  mobile_image_alt TEXT,
  mobile_image_credit TEXT,
  mobile_image_source_url TEXT,
  mobile_image_license TEXT,
  mobile_image_date TEXT,
  mobile_image_location TEXT,
  language TEXT,
  config TEXT DEFAULT '{}',
  home_is_active INTEGER NOT NULL DEFAULT 0,
  social_is_active INTEGER NOT NULL DEFAULT 0,
  publication_status TEXT NOT NULL DEFAULT 'draft' CHECK (publication_status IN ('draft', 'published')),
  is_default INTEGER DEFAULT 0,
  scheduled_start INTEGER,
  scheduled_end INTEGER,
  priority INTEGER DEFAULT 0,
  created_at INTEGER DEFAULT (strftime('%s','now') * 1000),
  updated_at INTEGER DEFAULT (strftime('%s','now') * 1000)
);
CREATE INDEX IF NOT EXISTS idx_themes_slug ON themes(slug);
CREATE INDEX IF NOT EXISTS idx_themes_home_active ON themes(home_is_active);
CREATE INDEX IF NOT EXISTS idx_themes_default ON themes(is_default);
CREATE INDEX IF NOT EXISTS idx_themes_publication_status ON themes(publication_status);
CREATE INDEX IF NOT EXISTS idx_themes_language ON themes(language);

CREATE TABLE IF NOT EXISTS theme_content_filters (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  theme_id INTEGER NOT NULL REFERENCES themes(id) ON DELETE CASCADE,
  type TEXT NOT NULL CHECK (type IN ('keyword', 'tag_name', 'author_name', 'reference_name', 'author_id', 'reference_id', 'language')),
  value TEXT NOT NULL,
  match_mode TEXT DEFAULT 'any' CHECK (match_mode IN ('any', 'all'))
);
CREATE INDEX IF NOT EXISTS idx_theme_filters_theme ON theme_content_filters(theme_id);

CREATE TABLE IF NOT EXISTS theme_translations (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  theme_id INTEGER NOT NULL REFERENCES themes(id) ON DELETE CASCADE,
  language TEXT NOT NULL,
  name TEXT NOT NULL,
  description TEXT,
  home_copy TEXT,
  UNIQUE(theme_id, language)
);
CREATE INDEX IF NOT EXISTS idx_theme_translations_theme ON theme_translations(theme_id);
CREATE INDEX IF NOT EXISTS idx_theme_translations_language ON theme_translations(language);

CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY NOT NULL,
  value TEXT NOT NULL,
  updated_at INTEGER DEFAULT (CAST(unixepoch() AS INTEGER))
);

CREATE TABLE IF NOT EXISTS theme_enrichment_jobs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  theme_id INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'processing', 'completed', 'failed')),
  payload TEXT DEFAULT '{}',
  result TEXT,
  created_by INTEGER,
  created_at INTEGER DEFAULT (CAST(unixepoch() AS INTEGER)),
  processed_at INTEGER,
  FOREIGN KEY (theme_id) REFERENCES themes(id) ON DELETE CASCADE,
  FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_theme_enrichment_jobs_theme_status
  ON theme_enrichment_jobs(theme_id, status);

CREATE INDEX IF NOT EXISTS idx_theme_enrichment_jobs_status_order
  ON theme_enrichment_jobs(status, created_at);

CREATE TABLE IF NOT EXISTS entity_suggestions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  theme_id INTEGER NOT NULL,
  enrichment_job_id INTEGER,
  type TEXT NOT NULL CHECK (type IN ('tag', 'author', 'reference')),
  suggested_value TEXT NOT NULL,
  context TEXT,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'rejected')),
  created_by INTEGER,
  reviewed_by INTEGER,
  reviewed_at INTEGER,
  created_at INTEGER DEFAULT (CAST(unixepoch() AS INTEGER)),
  updated_at INTEGER DEFAULT (CAST(unixepoch() AS INTEGER)),
  FOREIGN KEY (theme_id) REFERENCES themes(id) ON DELETE CASCADE,
  FOREIGN KEY (enrichment_job_id) REFERENCES theme_enrichment_jobs(id) ON DELETE SET NULL,
  FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL,
  FOREIGN KEY (reviewed_by) REFERENCES users(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_entity_suggestions_theme
  ON entity_suggestions(theme_id, status);

CREATE INDEX IF NOT EXISTS idx_entity_suggestions_status
  ON entity_suggestions(status, created_at);

-- ============================================================================
-- PUBLIC API
-- ============================================================================

-- API keys for external developer access
CREATE TABLE IF NOT EXISTS api_keys (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  key_hash TEXT NOT NULL UNIQUE,
  key_prefix TEXT NOT NULL,
  tier TEXT NOT NULL DEFAULT 'free' CHECK (tier IN ('free', 'pro', 'enterprise')),
  permissions TEXT NOT NULL DEFAULT '["read"]' CHECK (json_valid(permissions)),
  read_rate_limit INTEGER NOT NULL DEFAULT 1000,
  read_window_sec INTEGER NOT NULL DEFAULT 3600,
  write_rate_limit INTEGER NOT NULL DEFAULT 1000,
  write_window_sec INTEGER NOT NULL DEFAULT 3600,
  is_active INTEGER NOT NULL DEFAULT 1,
  last_used_at INTEGER,
  expires_at INTEGER,
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  updated_at INTEGER NOT NULL DEFAULT (unixepoch())
);

CREATE INDEX IF NOT EXISTS idx_api_keys_user_id ON api_keys(user_id);
CREATE INDEX IF NOT EXISTS idx_api_keys_key_hash ON api_keys(key_hash);
CREATE INDEX IF NOT EXISTS idx_api_keys_active ON api_keys(is_active);
CREATE INDEX IF NOT EXISTS idx_api_keys_tier ON api_keys(tier);

-- API key usage logs for analytics and billing
CREATE TABLE IF NOT EXISTS api_key_usage_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  api_key_id INTEGER NOT NULL REFERENCES api_keys(id) ON DELETE CASCADE,
  endpoint TEXT NOT NULL,
  method TEXT NOT NULL DEFAULT 'GET',
  status_code INTEGER NOT NULL DEFAULT 200,
  ip_address TEXT,
  created_at INTEGER NOT NULL DEFAULT (unixepoch())
);

CREATE INDEX IF NOT EXISTS idx_usage_logs_api_key ON api_key_usage_logs(api_key_id);
CREATE INDEX IF NOT EXISTS idx_usage_logs_created ON api_key_usage_logs(created_at);

-- Durable editorial audit history is intentionally independent from user/API-key rows.
CREATE TABLE IF NOT EXISTS quote_editorial_audit_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  occurred_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  actor_user_id INTEGER,
  actor_user_name TEXT,
  api_key_id INTEGER,
  api_key_name TEXT,
  api_key_prefix TEXT,
  action TEXT NOT NULL,
  target_type TEXT NOT NULL,
  target_id TEXT NOT NULL,
  before_json TEXT,
  after_json TEXT,
  source TEXT NOT NULL,
  task_id TEXT,
  request_id TEXT
);
CREATE INDEX IF NOT EXISTS idx_quote_editorial_audit_occurred_at ON quote_editorial_audit_events(occurred_at);
CREATE INDEX IF NOT EXISTS idx_quote_editorial_audit_target ON quote_editorial_audit_events(target_type, target_id);
CREATE INDEX IF NOT EXISTS idx_quote_editorial_audit_api_key ON quote_editorial_audit_events(api_key_id);

CREATE TABLE IF NOT EXISTS quote_editorial_audit_context (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  actor_user_id INTEGER,
  actor_user_name TEXT,
  api_key_id INTEGER,
  api_key_name TEXT,
  api_key_prefix TEXT,
  source TEXT NOT NULL,
  task_id TEXT,
  request_id TEXT
);

-- Activity logs for admin dashboard feed
CREATE TABLE IF NOT EXISTS activity_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  type TEXT NOT NULL,
  user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  target_id INTEGER,
  target_type TEXT NOT NULL,
  metadata TEXT NOT NULL DEFAULT '{}',
  source TEXT NOT NULL DEFAULT 'web',
  created_at INTEGER NOT NULL DEFAULT (unixepoch())
);

CREATE INDEX IF NOT EXISTS idx_activity_logs_type ON activity_logs(type);
CREATE INDEX IF NOT EXISTS idx_activity_logs_created ON activity_logs(created_at);
CREATE INDEX IF NOT EXISTS idx_activity_logs_user ON activity_logs(user_id);

-- ============================================================================
CREATE TABLE IF NOT EXISTS author_translations (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  author_id INTEGER NOT NULL REFERENCES authors(id) ON DELETE CASCADE,
  language TEXT NOT NULL,
  job TEXT,
  description TEXT,
  UNIQUE(author_id, language)
);
CREATE INDEX IF NOT EXISTS idx_author_translations_author ON author_translations(author_id);

CREATE TABLE IF NOT EXISTS reference_translations (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  reference_id INTEGER NOT NULL REFERENCES quote_references(id) ON DELETE CASCADE,
  language TEXT NOT NULL,
  name TEXT,
  description TEXT,
  UNIQUE(reference_id, language)
);
CREATE INDEX IF NOT EXISTS idx_reference_translations_reference ON reference_translations(reference_id);

-- END OF SCHEMA
-- ============================================================================

-- Editorial audit immutability and provenance snapshots.
CREATE TRIGGER quote_editorial_audit_events_no_update
BEFORE UPDATE ON quote_editorial_audit_events
BEGIN
  SELECT RAISE(ABORT, 'Editorial audit events are append-only');
END;
CREATE TRIGGER quote_editorial_audit_events_no_delete
BEFORE DELETE ON quote_editorial_audit_events
BEGIN
  SELECT RAISE(ABORT, 'Editorial audit events are append-only');
END;

-- Triggers record actual stored row values and generated IDs. Only writes wrapped in
-- the API audit context are recorded; the context and mutation share one D1 transaction.
CREATE TRIGGER quote_editorial_audit_quotes_insert AFTER INSERT ON quotes
WHEN EXISTS (SELECT 1 FROM quote_editorial_audit_context WHERE id = 1)
BEGIN
  INSERT INTO quote_editorial_audit_events (actor_user_id, actor_user_name, api_key_id, api_key_name, api_key_prefix, action, target_type, target_id, after_json, source, task_id, request_id)
  SELECT actor_user_id, actor_user_name, api_key_id, api_key_name, api_key_prefix, 'create', 'quote', CAST(NEW.id AS TEXT),
    json_object('id', NEW.id, 'name', NEW.name, 'language', NEW.language, 'status', NEW.status, 'user_id', NEW.user_id, 'moderator_id', NEW.moderator_id, 'moderated_at', NEW.moderated_at, 'rejection_reason', NEW.rejection_reason, 'is_featured', NEW.is_featured, 'created_at', NEW.created_at, 'updated_at', NEW.updated_at), source, task_id, request_id
  FROM quote_editorial_audit_context WHERE id = 1;
END;
CREATE TRIGGER quote_editorial_audit_quotes_update AFTER UPDATE ON quotes
WHEN EXISTS (SELECT 1 FROM quote_editorial_audit_context WHERE id = 1)
BEGIN
  INSERT INTO quote_editorial_audit_events (actor_user_id, actor_user_name, api_key_id, api_key_name, api_key_prefix, action, target_type, target_id, before_json, after_json, source, task_id, request_id)
  SELECT actor_user_id, actor_user_name, api_key_id, api_key_name, api_key_prefix, 'update', 'quote', CAST(NEW.id AS TEXT),
    json_object('id', OLD.id, 'name', OLD.name, 'language', OLD.language, 'status', OLD.status, 'user_id', OLD.user_id, 'moderator_id', OLD.moderator_id, 'moderated_at', OLD.moderated_at, 'rejection_reason', OLD.rejection_reason, 'is_featured', OLD.is_featured, 'created_at', OLD.created_at, 'updated_at', OLD.updated_at),
    json_object('id', NEW.id, 'name', NEW.name, 'language', NEW.language, 'status', NEW.status, 'user_id', NEW.user_id, 'moderator_id', NEW.moderator_id, 'moderated_at', NEW.moderated_at, 'rejection_reason', NEW.rejection_reason, 'is_featured', NEW.is_featured, 'created_at', NEW.created_at, 'updated_at', NEW.updated_at), source, task_id, request_id
  FROM quote_editorial_audit_context WHERE id = 1;
END;
CREATE TRIGGER quote_editorial_audit_quotes_delete AFTER DELETE ON quotes
WHEN EXISTS (SELECT 1 FROM quote_editorial_audit_context WHERE id = 1)
BEGIN
  INSERT INTO quote_editorial_audit_events (actor_user_id, actor_user_name, api_key_id, api_key_name, api_key_prefix, action, target_type, target_id, before_json, source, task_id, request_id)
  SELECT actor_user_id, actor_user_name, api_key_id, api_key_name, api_key_prefix, 'delete', 'quote', CAST(OLD.id AS TEXT),
    json_object('id', OLD.id, 'name', OLD.name, 'language', OLD.language, 'status', OLD.status, 'user_id', OLD.user_id, 'moderator_id', OLD.moderator_id, 'moderated_at', OLD.moderated_at, 'rejection_reason', OLD.rejection_reason, 'is_featured', OLD.is_featured, 'created_at', OLD.created_at, 'updated_at', OLD.updated_at), source, task_id, request_id
  FROM quote_editorial_audit_context WHERE id = 1;
END;

CREATE TRIGGER quote_editorial_audit_attributions_insert AFTER INSERT ON quote_attributions
WHEN EXISTS (SELECT 1 FROM quote_editorial_audit_context WHERE id = 1)
BEGIN
  INSERT INTO quote_editorial_audit_events (actor_user_id, actor_user_name, api_key_id, api_key_name, api_key_prefix, action, target_type, target_id, after_json, source, task_id, request_id)
  SELECT actor_user_id, actor_user_name, api_key_id, api_key_name, api_key_prefix, 'create', 'attribution', CAST(NEW.id AS TEXT),
    json_object('id', NEW.id, 'quote_id', NEW.quote_id, 'author_id', NEW.author_id, 'reference_id', NEW.reference_id, 'is_primary', NEW.is_primary, 'status', NEW.status, 'verified_by', NEW.verified_by, 'verified_at', NEW.verified_at, 'notes', NEW.notes, 'created_by', NEW.created_by, 'created_at', NEW.created_at, 'updated_at', NEW.updated_at), source, task_id, request_id
  FROM quote_editorial_audit_context WHERE id = 1;
END;
CREATE TRIGGER quote_editorial_audit_attributions_update AFTER UPDATE ON quote_attributions
WHEN EXISTS (SELECT 1 FROM quote_editorial_audit_context WHERE id = 1)
BEGIN
  INSERT INTO quote_editorial_audit_events (actor_user_id, actor_user_name, api_key_id, api_key_name, api_key_prefix, action, target_type, target_id, before_json, after_json, source, task_id, request_id)
  SELECT actor_user_id, actor_user_name, api_key_id, api_key_name, api_key_prefix, 'update', 'attribution', CAST(NEW.id AS TEXT),
    json_object('id', OLD.id, 'quote_id', OLD.quote_id, 'author_id', OLD.author_id, 'reference_id', OLD.reference_id, 'is_primary', OLD.is_primary, 'status', OLD.status, 'verified_by', OLD.verified_by, 'verified_at', OLD.verified_at, 'notes', OLD.notes, 'created_by', OLD.created_by, 'created_at', OLD.created_at, 'updated_at', OLD.updated_at),
    json_object('id', NEW.id, 'quote_id', NEW.quote_id, 'author_id', NEW.author_id, 'reference_id', NEW.reference_id, 'is_primary', NEW.is_primary, 'status', NEW.status, 'verified_by', NEW.verified_by, 'verified_at', NEW.verified_at, 'notes', NEW.notes, 'created_by', NEW.created_by, 'created_at', NEW.created_at, 'updated_at', NEW.updated_at), source, task_id, request_id
  FROM quote_editorial_audit_context WHERE id = 1;
END;
CREATE TRIGGER quote_editorial_audit_attributions_delete AFTER DELETE ON quote_attributions
WHEN EXISTS (SELECT 1 FROM quote_editorial_audit_context WHERE id = 1)
BEGIN
  INSERT INTO quote_editorial_audit_events (actor_user_id, actor_user_name, api_key_id, api_key_name, api_key_prefix, action, target_type, target_id, before_json, source, task_id, request_id)
  SELECT actor_user_id, actor_user_name, api_key_id, api_key_name, api_key_prefix, 'delete', 'attribution', CAST(OLD.id AS TEXT),
    json_object('id', OLD.id, 'quote_id', OLD.quote_id, 'author_id', OLD.author_id, 'reference_id', OLD.reference_id, 'is_primary', OLD.is_primary, 'status', OLD.status, 'verified_by', OLD.verified_by, 'verified_at', OLD.verified_at, 'notes', OLD.notes, 'created_by', OLD.created_by, 'created_at', OLD.created_at, 'updated_at', OLD.updated_at), source, task_id, request_id
  FROM quote_editorial_audit_context WHERE id = 1;
END;

CREATE TRIGGER quote_editorial_audit_occurrences_insert AFTER INSERT ON quote_occurrences
WHEN EXISTS (SELECT 1 FROM quote_editorial_audit_context WHERE id = 1)
BEGIN
  INSERT INTO quote_editorial_audit_events (actor_user_id, actor_user_name, api_key_id, api_key_name, api_key_prefix, action, target_type, target_id, after_json, source, task_id, request_id)
  SELECT actor_user_id, actor_user_name, api_key_id, api_key_name, api_key_prefix, 'create', 'occurrence', CAST(NEW.id AS TEXT),
    json_object('id', NEW.id, 'quote_id', NEW.quote_id, 'attribution_id', NEW.attribution_id, 'author_id', NEW.author_id, 'reference_id', NEW.reference_id, 'occurrence_type', NEW.occurrence_type, 'occurred_at', NEW.occurred_at, 'date_notes', NEW.date_notes, 'context', NEW.context, 'excerpt', NEW.excerpt, 'notes', NEW.notes, 'created_by', NEW.created_by, 'created_at', NEW.created_at, 'updated_at', NEW.updated_at), source, task_id, request_id
  FROM quote_editorial_audit_context WHERE id = 1;
END;
CREATE TRIGGER quote_editorial_audit_occurrences_update AFTER UPDATE ON quote_occurrences
WHEN EXISTS (SELECT 1 FROM quote_editorial_audit_context WHERE id = 1)
BEGIN
  INSERT INTO quote_editorial_audit_events (actor_user_id, actor_user_name, api_key_id, api_key_name, api_key_prefix, action, target_type, target_id, before_json, after_json, source, task_id, request_id)
  SELECT actor_user_id, actor_user_name, api_key_id, api_key_name, api_key_prefix, 'update', 'occurrence', CAST(NEW.id AS TEXT),
    json_object('id', OLD.id, 'quote_id', OLD.quote_id, 'attribution_id', OLD.attribution_id, 'author_id', OLD.author_id, 'reference_id', OLD.reference_id, 'occurrence_type', OLD.occurrence_type, 'occurred_at', OLD.occurred_at, 'date_notes', OLD.date_notes, 'context', OLD.context, 'excerpt', OLD.excerpt, 'notes', OLD.notes, 'created_by', OLD.created_by, 'created_at', OLD.created_at, 'updated_at', OLD.updated_at),
    json_object('id', NEW.id, 'quote_id', NEW.quote_id, 'attribution_id', NEW.attribution_id, 'author_id', NEW.author_id, 'reference_id', NEW.reference_id, 'occurrence_type', NEW.occurrence_type, 'occurred_at', NEW.occurred_at, 'date_notes', NEW.date_notes, 'context', NEW.context, 'excerpt', NEW.excerpt, 'notes', NEW.notes, 'created_by', NEW.created_by, 'created_at', NEW.created_at, 'updated_at', NEW.updated_at), source, task_id, request_id
  FROM quote_editorial_audit_context WHERE id = 1;
END;
CREATE TRIGGER quote_editorial_audit_occurrences_delete AFTER DELETE ON quote_occurrences
WHEN EXISTS (SELECT 1 FROM quote_editorial_audit_context WHERE id = 1)
BEGIN
  INSERT INTO quote_editorial_audit_events (actor_user_id, actor_user_name, api_key_id, api_key_name, api_key_prefix, action, target_type, target_id, before_json, source, task_id, request_id)
  SELECT actor_user_id, actor_user_name, api_key_id, api_key_name, api_key_prefix, 'delete', 'occurrence', CAST(OLD.id AS TEXT),
    json_object('id', OLD.id, 'quote_id', OLD.quote_id, 'attribution_id', OLD.attribution_id, 'author_id', OLD.author_id, 'reference_id', OLD.reference_id, 'occurrence_type', OLD.occurrence_type, 'occurred_at', OLD.occurred_at, 'date_notes', OLD.date_notes, 'context', OLD.context, 'excerpt', OLD.excerpt, 'notes', OLD.notes, 'created_by', OLD.created_by, 'created_at', OLD.created_at, 'updated_at', OLD.updated_at), source, task_id, request_id
  FROM quote_editorial_audit_context WHERE id = 1;
END;

CREATE TRIGGER quote_editorial_audit_sources_insert AFTER INSERT ON quote_sources
WHEN EXISTS (SELECT 1 FROM quote_editorial_audit_context WHERE id = 1)
BEGIN
  INSERT INTO quote_editorial_audit_events (actor_user_id, actor_user_name, api_key_id, api_key_name, api_key_prefix, action, target_type, target_id, after_json, source, task_id, request_id)
  SELECT actor_user_id, actor_user_name, api_key_id, api_key_name, api_key_prefix, 'create', 'source', CAST(NEW.id AS TEXT),
    json_object('id', NEW.id, 'quote_id', NEW.quote_id, 'attribution_id', NEW.attribution_id, 'occurrence_id', NEW.occurrence_id, 'source_type', NEW.source_type, 'source_medium', NEW.source_medium, 'source_url', NEW.source_url, 'label', NEW.label, 'locator_type', NEW.locator_type, 'locator_value', NEW.locator_value, 'translator_name', NEW.translator_name, 'verification_status', NEW.verification_status, 'verified_by', NEW.verified_by, 'verified_at', NEW.verified_at, 'notes', NEW.notes, 'is_primary', NEW.is_primary, 'created_by', NEW.created_by, 'created_at', NEW.created_at, 'updated_at', NEW.updated_at), source, task_id, request_id
  FROM quote_editorial_audit_context WHERE id = 1;
END;
CREATE TRIGGER quote_editorial_audit_sources_update AFTER UPDATE ON quote_sources
WHEN EXISTS (SELECT 1 FROM quote_editorial_audit_context WHERE id = 1)
BEGIN
  INSERT INTO quote_editorial_audit_events (actor_user_id, actor_user_name, api_key_id, api_key_name, api_key_prefix, action, target_type, target_id, before_json, after_json, source, task_id, request_id)
  SELECT actor_user_id, actor_user_name, api_key_id, api_key_name, api_key_prefix, 'update', 'source', CAST(NEW.id AS TEXT),
    json_object('id', OLD.id, 'quote_id', OLD.quote_id, 'attribution_id', OLD.attribution_id, 'occurrence_id', OLD.occurrence_id, 'source_type', OLD.source_type, 'source_medium', OLD.source_medium, 'source_url', OLD.source_url, 'label', OLD.label, 'locator_type', OLD.locator_type, 'locator_value', OLD.locator_value, 'translator_name', OLD.translator_name, 'verification_status', OLD.verification_status, 'verified_by', OLD.verified_by, 'verified_at', OLD.verified_at, 'notes', OLD.notes, 'is_primary', OLD.is_primary, 'created_by', OLD.created_by, 'created_at', OLD.created_at, 'updated_at', OLD.updated_at),
    json_object('id', NEW.id, 'quote_id', NEW.quote_id, 'attribution_id', NEW.attribution_id, 'occurrence_id', NEW.occurrence_id, 'source_type', NEW.source_type, 'source_medium', NEW.source_medium, 'source_url', NEW.source_url, 'label', NEW.label, 'locator_type', NEW.locator_type, 'locator_value', NEW.locator_value, 'translator_name', NEW.translator_name, 'verification_status', NEW.verification_status, 'verified_by', NEW.verified_by, 'verified_at', NEW.verified_at, 'notes', NEW.notes, 'is_primary', NEW.is_primary, 'created_by', NEW.created_by, 'created_at', NEW.created_at, 'updated_at', NEW.updated_at), source, task_id, request_id
  FROM quote_editorial_audit_context WHERE id = 1;
END;
CREATE TRIGGER quote_editorial_audit_sources_delete AFTER DELETE ON quote_sources
WHEN EXISTS (SELECT 1 FROM quote_editorial_audit_context WHERE id = 1)
BEGIN
  INSERT INTO quote_editorial_audit_events (actor_user_id, actor_user_name, api_key_id, api_key_name, api_key_prefix, action, target_type, target_id, before_json, source, task_id, request_id)
  SELECT actor_user_id, actor_user_name, api_key_id, api_key_name, api_key_prefix, 'delete', 'source', CAST(OLD.id AS TEXT),
    json_object('id', OLD.id, 'quote_id', OLD.quote_id, 'attribution_id', OLD.attribution_id, 'occurrence_id', OLD.occurrence_id, 'source_type', OLD.source_type, 'source_medium', OLD.source_medium, 'source_url', OLD.source_url, 'label', OLD.label, 'locator_type', OLD.locator_type, 'locator_value', OLD.locator_value, 'translator_name', OLD.translator_name, 'verification_status', OLD.verification_status, 'verified_by', OLD.verified_by, 'verified_at', OLD.verified_at, 'notes', OLD.notes, 'is_primary', OLD.is_primary, 'created_by', OLD.created_by, 'created_at', OLD.created_at, 'updated_at', OLD.updated_at), source, task_id, request_id
  FROM quote_editorial_audit_context WHERE id = 1;
END;
CREATE TRIGGER quote_editorial_audit_authors_insert AFTER INSERT ON authors
WHEN EXISTS (SELECT 1 FROM quote_editorial_audit_context WHERE id = 1)
BEGIN
  INSERT INTO quote_editorial_audit_events (actor_user_id, actor_user_name, api_key_id, api_key_name, api_key_prefix, action, target_type, target_id, after_json, source, task_id, request_id)
  SELECT actor_user_id, actor_user_name, api_key_id, api_key_name, api_key_prefix, 'create', 'author', CAST(NEW.id AS TEXT),
    json_object('id', NEW.id, 'name', NEW.name, 'is_fictional', NEW.is_fictional, 'birth_date', NEW.birth_date, 'birth_year', NEW.birth_year, 'birth_era', NEW.birth_era, 'birth_month', NEW.birth_month, 'birth_day', NEW.birth_day, 'birth_is_approximate', NEW.birth_is_approximate, 'birth_calendar', NEW.birth_calendar, 'birth_location', NEW.birth_location, 'death_date', NEW.death_date, 'death_year', NEW.death_year, 'death_era', NEW.death_era, 'death_month', NEW.death_month, 'death_day', NEW.death_day, 'death_is_approximate', NEW.death_is_approximate, 'death_calendar', NEW.death_calendar, 'death_location', NEW.death_location, 'job', NEW.job, 'description', NEW.description, 'image_url', NEW.image_url, 'image_alt', NEW.image_alt, 'image_credit', NEW.image_credit, 'image_credit_status', NEW.image_credit_status, 'image_source_url', NEW.image_source_url, 'image_license', NEW.image_license, 'image_license_status', NEW.image_license_status, 'image_date', NEW.image_date, 'image_location', NEW.image_location, 'socials', NEW.socials, 'views_count', NEW.views_count, 'likes_count', NEW.likes_count, 'shares_count', NEW.shares_count, 'created_at', NEW.created_at, 'updated_at', NEW.updated_at), source, task_id, request_id
  FROM quote_editorial_audit_context WHERE id = 1;
END;
CREATE TRIGGER quote_editorial_audit_references_insert AFTER INSERT ON quote_references
WHEN EXISTS (SELECT 1 FROM quote_editorial_audit_context WHERE id = 1)
BEGIN
  INSERT INTO quote_editorial_audit_events (actor_user_id, actor_user_name, api_key_id, api_key_name, api_key_prefix, action, target_type, target_id, after_json, source, task_id, request_id)
  SELECT actor_user_id, actor_user_name, api_key_id, api_key_name, api_key_prefix, 'create', 'reference', CAST(NEW.id AS TEXT),
    json_object('id', NEW.id, 'name', NEW.name, 'original_language', NEW.original_language, 'release_date', NEW.release_date, 'description', NEW.description, 'primary_type', NEW.primary_type, 'secondary_type', NEW.secondary_type, 'image_url', NEW.image_url, 'image_alt', NEW.image_alt, 'image_credit', NEW.image_credit, 'image_credit_status', NEW.image_credit_status, 'image_source_url', NEW.image_source_url, 'image_license', NEW.image_license, 'image_license_status', NEW.image_license_status, 'image_date', NEW.image_date, 'image_location', NEW.image_location, 'urls', NEW.urls, 'views_count', NEW.views_count, 'likes_count', NEW.likes_count, 'shares_count', NEW.shares_count, 'created_at', NEW.created_at, 'updated_at', NEW.updated_at), source, task_id, request_id
  FROM quote_editorial_audit_context WHERE id = 1;
END;

CREATE TRIGGER quote_editorial_audit_authors_update AFTER UPDATE ON authors
WHEN EXISTS (SELECT 1 FROM quote_editorial_audit_context WHERE id = 1)
  AND (
    OLD.id IS NOT NEW.id
    OR OLD.name IS NOT NEW.name
    OR OLD.is_fictional IS NOT NEW.is_fictional
    OR OLD.birth_date IS NOT NEW.birth_date
    OR OLD.birth_year IS NOT NEW.birth_year
    OR OLD.birth_era IS NOT NEW.birth_era
    OR OLD.birth_month IS NOT NEW.birth_month
    OR OLD.birth_day IS NOT NEW.birth_day
    OR OLD.birth_is_approximate IS NOT NEW.birth_is_approximate
    OR OLD.birth_calendar IS NOT NEW.birth_calendar
    OR OLD.birth_location IS NOT NEW.birth_location
    OR OLD.death_date IS NOT NEW.death_date
    OR OLD.death_year IS NOT NEW.death_year
    OR OLD.death_era IS NOT NEW.death_era
    OR OLD.death_month IS NOT NEW.death_month
    OR OLD.death_day IS NOT NEW.death_day
    OR OLD.death_is_approximate IS NOT NEW.death_is_approximate
    OR OLD.death_calendar IS NOT NEW.death_calendar
    OR OLD.death_location IS NOT NEW.death_location
    OR OLD.job IS NOT NEW.job
    OR OLD.description IS NOT NEW.description
    OR OLD.image_url IS NOT NEW.image_url
    OR OLD.image_alt IS NOT NEW.image_alt
    OR OLD.image_credit IS NOT NEW.image_credit
    OR OLD.image_credit_status IS NOT NEW.image_credit_status
    OR OLD.image_source_url IS NOT NEW.image_source_url
    OR OLD.image_license IS NOT NEW.image_license
    OR OLD.image_license_status IS NOT NEW.image_license_status
    OR OLD.image_date IS NOT NEW.image_date
    OR OLD.image_location IS NOT NEW.image_location
    OR OLD.socials IS NOT NEW.socials
  )
BEGIN
  INSERT INTO quote_editorial_audit_events (actor_user_id, actor_user_name, api_key_id, api_key_name, api_key_prefix, action, target_type, target_id, before_json, after_json, source, task_id, request_id)
  SELECT actor_user_id, actor_user_name, api_key_id, api_key_name, api_key_prefix, 'update', 'author', CAST(NEW.id AS TEXT),
    json_object('id', OLD.id, 'name', OLD.name, 'is_fictional', OLD.is_fictional, 'birth_date', OLD.birth_date, 'birth_year', OLD.birth_year, 'birth_era', OLD.birth_era, 'birth_month', OLD.birth_month, 'birth_day', OLD.birth_day, 'birth_is_approximate', OLD.birth_is_approximate, 'birth_calendar', OLD.birth_calendar, 'birth_location', OLD.birth_location, 'death_date', OLD.death_date, 'death_year', OLD.death_year, 'death_era', OLD.death_era, 'death_month', OLD.death_month, 'death_day', OLD.death_day, 'death_is_approximate', OLD.death_is_approximate, 'death_calendar', OLD.death_calendar, 'death_location', OLD.death_location, 'job', OLD.job, 'description', OLD.description, 'image_url', OLD.image_url, 'image_alt', OLD.image_alt, 'image_credit', OLD.image_credit, 'image_credit_status', OLD.image_credit_status, 'image_source_url', OLD.image_source_url, 'image_license', OLD.image_license, 'image_license_status', OLD.image_license_status, 'image_date', OLD.image_date, 'image_location', OLD.image_location, 'socials', OLD.socials, 'updated_at', OLD.updated_at ),
    json_object('id', NEW.id, 'name', NEW.name, 'is_fictional', NEW.is_fictional, 'birth_date', NEW.birth_date, 'birth_year', NEW.birth_year, 'birth_era', NEW.birth_era, 'birth_month', NEW.birth_month, 'birth_day', NEW.birth_day, 'birth_is_approximate', NEW.birth_is_approximate, 'birth_calendar', NEW.birth_calendar, 'birth_location', NEW.birth_location, 'death_date', NEW.death_date, 'death_year', NEW.death_year, 'death_era', NEW.death_era, 'death_month', NEW.death_month, 'death_day', NEW.death_day, 'death_is_approximate', NEW.death_is_approximate, 'death_calendar', NEW.death_calendar, 'death_location', NEW.death_location, 'job', NEW.job, 'description', NEW.description, 'image_url', NEW.image_url, 'image_alt', NEW.image_alt, 'image_credit', NEW.image_credit, 'image_credit_status', NEW.image_credit_status, 'image_source_url', NEW.image_source_url, 'image_license', NEW.image_license, 'image_license_status', NEW.image_license_status, 'image_date', NEW.image_date, 'image_location', NEW.image_location, 'socials', NEW.socials, 'updated_at', NEW.updated_at ), source, task_id, request_id
  FROM quote_editorial_audit_context WHERE id = 1;
END;

CREATE TRIGGER quote_editorial_audit_authors_delete AFTER DELETE ON authors
WHEN EXISTS (SELECT 1 FROM quote_editorial_audit_context WHERE id = 1)
BEGIN
  INSERT INTO quote_editorial_audit_events (actor_user_id, actor_user_name, api_key_id, api_key_name, api_key_prefix, action, target_type, target_id, before_json, source, task_id, request_id)
  SELECT actor_user_id, actor_user_name, api_key_id, api_key_name, api_key_prefix, 'delete', 'author', CAST(OLD.id AS TEXT),
    json_object('id', OLD.id, 'name', OLD.name, 'is_fictional', OLD.is_fictional, 'birth_date', OLD.birth_date, 'birth_year', OLD.birth_year, 'birth_era', OLD.birth_era, 'birth_month', OLD.birth_month, 'birth_day', OLD.birth_day, 'birth_is_approximate', OLD.birth_is_approximate, 'birth_calendar', OLD.birth_calendar, 'birth_location', OLD.birth_location, 'death_date', OLD.death_date, 'death_year', OLD.death_year, 'death_era', OLD.death_era, 'death_month', OLD.death_month, 'death_day', OLD.death_day, 'death_is_approximate', OLD.death_is_approximate, 'death_calendar', OLD.death_calendar, 'death_location', OLD.death_location, 'job', OLD.job, 'description', OLD.description, 'image_url', OLD.image_url, 'image_alt', OLD.image_alt, 'image_credit', OLD.image_credit, 'image_credit_status', OLD.image_credit_status, 'image_source_url', OLD.image_source_url, 'image_license', OLD.image_license, 'image_license_status', OLD.image_license_status, 'image_date', OLD.image_date, 'image_location', OLD.image_location, 'socials', OLD.socials, 'updated_at', OLD.updated_at ), source, task_id, request_id
  FROM quote_editorial_audit_context WHERE id = 1;
END;

CREATE TRIGGER quote_editorial_audit_quote_references_update AFTER UPDATE ON quote_references
WHEN EXISTS (SELECT 1 FROM quote_editorial_audit_context WHERE id = 1)
  AND (
    OLD.id IS NOT NEW.id
    OR OLD.name IS NOT NEW.name
    OR OLD.original_language IS NOT NEW.original_language
    OR OLD.release_date IS NOT NEW.release_date
    OR OLD.description IS NOT NEW.description
    OR OLD.primary_type IS NOT NEW.primary_type
    OR OLD.secondary_type IS NOT NEW.secondary_type
    OR OLD.image_url IS NOT NEW.image_url
    OR OLD.image_alt IS NOT NEW.image_alt
    OR OLD.image_credit IS NOT NEW.image_credit
    OR OLD.image_credit_status IS NOT NEW.image_credit_status
    OR OLD.image_source_url IS NOT NEW.image_source_url
    OR OLD.image_license IS NOT NEW.image_license
    OR OLD.image_license_status IS NOT NEW.image_license_status
    OR OLD.image_date IS NOT NEW.image_date
    OR OLD.image_location IS NOT NEW.image_location
    OR OLD.urls IS NOT NEW.urls
  )
BEGIN
  INSERT INTO quote_editorial_audit_events (actor_user_id, actor_user_name, api_key_id, api_key_name, api_key_prefix, action, target_type, target_id, before_json, after_json, source, task_id, request_id)
  SELECT actor_user_id, actor_user_name, api_key_id, api_key_name, api_key_prefix, 'update', 'reference', CAST(NEW.id AS TEXT),
    json_object('id', OLD.id, 'name', OLD.name, 'original_language', OLD.original_language, 'release_date', OLD.release_date, 'description', OLD.description, 'primary_type', OLD.primary_type, 'secondary_type', OLD.secondary_type, 'image_url', OLD.image_url, 'image_alt', OLD.image_alt, 'image_credit', OLD.image_credit, 'image_credit_status', OLD.image_credit_status, 'image_source_url', OLD.image_source_url, 'image_license', OLD.image_license, 'image_license_status', OLD.image_license_status, 'image_date', OLD.image_date, 'image_location', OLD.image_location, 'urls', OLD.urls, 'updated_at', OLD.updated_at ),
    json_object('id', NEW.id, 'name', NEW.name, 'original_language', NEW.original_language, 'release_date', NEW.release_date, 'description', NEW.description, 'primary_type', NEW.primary_type, 'secondary_type', NEW.secondary_type, 'image_url', NEW.image_url, 'image_alt', NEW.image_alt, 'image_credit', NEW.image_credit, 'image_credit_status', NEW.image_credit_status, 'image_source_url', NEW.image_source_url, 'image_license', NEW.image_license, 'image_license_status', NEW.image_license_status, 'image_date', NEW.image_date, 'image_location', NEW.image_location, 'urls', NEW.urls, 'updated_at', NEW.updated_at ), source, task_id, request_id
  FROM quote_editorial_audit_context WHERE id = 1;
END;

CREATE TRIGGER quote_editorial_audit_quote_references_delete AFTER DELETE ON quote_references
WHEN EXISTS (SELECT 1 FROM quote_editorial_audit_context WHERE id = 1)
BEGIN
  INSERT INTO quote_editorial_audit_events (actor_user_id, actor_user_name, api_key_id, api_key_name, api_key_prefix, action, target_type, target_id, before_json, source, task_id, request_id)
  SELECT actor_user_id, actor_user_name, api_key_id, api_key_name, api_key_prefix, 'delete', 'reference', CAST(OLD.id AS TEXT),
    json_object('id', OLD.id, 'name', OLD.name, 'original_language', OLD.original_language, 'release_date', OLD.release_date, 'description', OLD.description, 'primary_type', OLD.primary_type, 'secondary_type', OLD.secondary_type, 'image_url', OLD.image_url, 'image_alt', OLD.image_alt, 'image_credit', OLD.image_credit, 'image_credit_status', OLD.image_credit_status, 'image_source_url', OLD.image_source_url, 'image_license', OLD.image_license, 'image_license_status', OLD.image_license_status, 'image_date', OLD.image_date, 'image_location', OLD.image_location, 'urls', OLD.urls, 'updated_at', OLD.updated_at ), source, task_id, request_id
  FROM quote_editorial_audit_context WHERE id = 1;
END;

-- A separate claim table prevents concurrent quote submissions with different
-- idempotency keys from racing past the application duplicate check.
INSERT OR IGNORE INTO quote_name_claims (normalized_name)
SELECT lower(trim(name)) FROM quotes WHERE status <> 'rejected';

CREATE TRIGGER quote_name_claims_after_insert AFTER INSERT ON quotes
WHEN NEW.status <> 'rejected'
BEGIN
  INSERT OR IGNORE INTO quote_name_claims (normalized_name)
  VALUES (lower(trim(NEW.name)));
END;

CREATE TRIGGER quotes_prevent_active_name_conflict
BEFORE UPDATE OF name ON quotes
WHEN NEW.status <> 'rejected'
  AND lower(trim(NEW.name)) <> lower(trim(OLD.name))
  AND EXISTS (
    SELECT 1 FROM quotes
    WHERE id <> NEW.id
      AND status <> 'rejected'
      AND lower(trim(name)) = lower(trim(NEW.name))
  )
BEGIN
  SELECT RAISE(ABORT, 'Active quote text already exists');
END;

CREATE TRIGGER quotes_prevent_duplicate_reactivation
BEFORE UPDATE OF status ON quotes
WHEN OLD.status = 'rejected' AND NEW.status <> 'rejected'
  AND EXISTS (
    SELECT 1 FROM quotes
    WHERE id <> NEW.id
      AND status <> 'rejected'
      AND lower(trim(name)) = lower(trim(NEW.name))
  )
BEGIN
  SELECT RAISE(ABORT, 'Active quote text already exists');
END;

CREATE TRIGGER quote_name_claims_after_update AFTER UPDATE OF name, status ON quotes
BEGIN
  DELETE FROM quote_name_claims
  WHERE normalized_name = lower(trim(OLD.name))
    AND NOT EXISTS (
      SELECT 1 FROM quotes
      WHERE status <> 'rejected' AND lower(trim(name)) = lower(trim(OLD.name))
    );
  INSERT OR IGNORE INTO quote_name_claims (normalized_name)
  SELECT lower(trim(NEW.name)) WHERE NEW.status <> 'rejected';
END;

CREATE TRIGGER quote_name_claims_after_delete AFTER DELETE ON quotes
BEGIN
  DELETE FROM quote_name_claims
  WHERE normalized_name = lower(trim(OLD.name))
    AND NOT EXISTS (
      SELECT 1 FROM quotes
      WHERE status <> 'rejected' AND lower(trim(name)) = lower(trim(OLD.name))
    );
END;

CREATE TABLE IF NOT EXISTS quote_correction_proposals (
  id INTEGER PRIMARY KEY AUTOINCREMENT, quote_id INTEGER NOT NULL,
  target_type TEXT NOT NULL CHECK (target_type IN ('quote', 'attribution', 'source')),
  target_id INTEGER NOT NULL, version INTEGER NOT NULL, previous_proposal_id INTEGER,
  payload TEXT NOT NULL, fingerprint TEXT NOT NULL, proposed_by INTEGER,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, applied_at DATETIME, application_id TEXT
);

CREATE TABLE IF NOT EXISTS quote_proposals (
  id INTEGER PRIMARY KEY AUTOINCREMENT, chain_id TEXT NOT NULL, version INTEGER NOT NULL, previous_proposal_id INTEGER,
  payload TEXT NOT NULL, fingerprint TEXT NOT NULL, proposed_by INTEGER NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, applied_at DATETIME,
  applied_quote_id INTEGER, applied_decision_id INTEGER, applied_by INTEGER, application_id TEXT
);
CREATE INDEX IF NOT EXISTS idx_quote_proposals_chain_version ON quote_proposals(chain_id, version);
CREATE TRIGGER IF NOT EXISTS quote_proposals_immutable BEFORE UPDATE ON quote_proposals
WHEN OLD.chain_id != NEW.chain_id OR OLD.version != NEW.version OR OLD.previous_proposal_id IS NOT NEW.previous_proposal_id
  OR OLD.payload != NEW.payload OR OLD.fingerprint != NEW.fingerprint OR OLD.proposed_by != NEW.proposed_by
  OR OLD.created_at != NEW.created_at OR (OLD.applied_at IS NOT NULL AND OLD.applied_at IS NOT NEW.applied_at)
  OR (OLD.applied_quote_id IS NOT NULL AND OLD.applied_quote_id IS NOT NEW.applied_quote_id)
  OR (OLD.applied_decision_id IS NOT NULL AND OLD.applied_decision_id IS NOT NEW.applied_decision_id)
  OR (OLD.applied_by IS NOT NULL AND OLD.applied_by IS NOT NEW.applied_by)
  OR (OLD.application_id IS NOT NULL AND OLD.application_id IS NOT NEW.application_id)
  OR (OLD.applied_at IS NULL AND (NEW.applied_at IS NULL OR NEW.applied_quote_id IS NULL OR NEW.applied_decision_id IS NULL OR NEW.applied_by IS NULL OR NEW.application_id IS NULL))
BEGIN SELECT RAISE(ABORT, 'Quote proposals are immutable'); END;
CREATE TRIGGER IF NOT EXISTS quote_proposals_no_delete BEFORE DELETE ON quote_proposals
BEGIN SELECT RAISE(ABORT, 'Quote proposals cannot be deleted'); END;
CREATE TRIGGER IF NOT EXISTS quote_proposals_version_guard BEFORE INSERT ON quote_proposals
WHEN (NEW.previous_proposal_id IS NULL AND (NEW.version != 1 OR EXISTS (SELECT 1 FROM quote_proposals WHERE chain_id = NEW.chain_id)))
  OR (NEW.previous_proposal_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM quote_proposals previous WHERE previous.id = NEW.previous_proposal_id
      AND previous.chain_id = NEW.chain_id
      AND previous.applied_at IS NULL
      AND NEW.version = previous.version + 1
      AND previous.id = (SELECT latest.id FROM quote_proposals latest WHERE latest.chain_id = NEW.chain_id ORDER BY latest.version DESC, latest.id DESC LIMIT 1)
  ))
BEGIN SELECT RAISE(ABORT, 'Quote proposal version chain is no longer current'); END;
CREATE TABLE IF NOT EXISTS quote_proposal_decisions (
  id INTEGER PRIMARY KEY AUTOINCREMENT, proposal_id INTEGER NOT NULL, fingerprint TEXT NOT NULL,
  decision TEXT NOT NULL CHECK (decision IN ('approved', 'rejected')), decided_by INTEGER NOT NULL,
  decided_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, expires_at DATETIME, reason TEXT, review_checks TEXT
);
CREATE INDEX IF NOT EXISTS idx_quote_proposal_decisions_proposal ON quote_proposal_decisions(proposal_id);
CREATE TRIGGER IF NOT EXISTS quote_proposal_decisions_guard BEFORE INSERT ON quote_proposal_decisions
WHEN NOT EXISTS (SELECT 1 FROM quote_proposals p WHERE p.id = NEW.proposal_id AND p.fingerprint = NEW.fingerprint AND p.applied_at IS NULL)
  OR EXISTS (SELECT 1 FROM quote_proposal_decisions d WHERE d.proposal_id = NEW.proposal_id AND d.decision = 'rejected')
  OR (NEW.decision = 'approved' AND EXISTS (SELECT 1 FROM quote_proposal_decisions d WHERE d.proposal_id = NEW.proposal_id AND d.decision = 'approved' AND d.expires_at > unixepoch()))
  OR (NEW.decision = 'approved' AND (NEW.expires_at IS NULL OR NEW.expires_at <= unixepoch()))
  OR (NEW.decision = 'approved' AND EXISTS (SELECT 1 FROM quote_proposals p WHERE p.id = NEW.proposal_id AND p.proposed_by = NEW.decided_by))
  OR (NEW.decision = 'approved' AND NEW.proposal_id != (SELECT latest.id FROM quote_proposals current JOIN quote_proposals latest ON latest.chain_id = current.chain_id WHERE current.id = NEW.proposal_id ORDER BY latest.version DESC, latest.id DESC LIMIT 1))
  OR (NEW.decision = 'approved' AND (json_extract(NEW.review_checks, '$.witness') IS NOT 1 OR json_extract(NEW.review_checks, '$.text') IS NOT 1
    OR json_extract(NEW.review_checks, '$.context') IS NOT 1 OR json_extract(NEW.review_checks, '$.attribution') IS NOT 1 OR json_extract(NEW.review_checks, '$.translation') IS NOT 1))
BEGIN SELECT RAISE(ABORT, 'Quote proposal decision is no longer valid'); END;
CREATE TRIGGER IF NOT EXISTS quote_proposal_decisions_no_update BEFORE UPDATE ON quote_proposal_decisions
BEGIN SELECT RAISE(ABORT, 'Quote proposal decisions are immutable'); END;
CREATE TRIGGER IF NOT EXISTS quote_proposal_decisions_no_delete BEFORE DELETE ON quote_proposal_decisions
BEGIN SELECT RAISE(ABORT, 'Quote proposal decisions cannot be deleted'); END;
CREATE TABLE IF NOT EXISTS quote_proposal_publication_reviews (
  id INTEGER PRIMARY KEY AUTOINCREMENT, proposal_id INTEGER NOT NULL, quote_id INTEGER NOT NULL UNIQUE,
  fingerprint TEXT NOT NULL, reviewed_by INTEGER NOT NULL, review_checks TEXT NOT NULL,
  reviewed_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_quote_proposal_publication_reviews_quote ON quote_proposal_publication_reviews(quote_id);
CREATE TRIGGER IF NOT EXISTS quote_proposal_publication_reviews_guard BEFORE INSERT ON quote_proposal_publication_reviews
WHEN NOT EXISTS (SELECT 1 FROM quote_proposals p JOIN quote_proposal_decisions d ON d.id = p.applied_decision_id
  WHERE p.id = NEW.proposal_id AND p.applied_quote_id = NEW.quote_id AND p.fingerprint = NEW.fingerprint
    AND d.fingerprint = p.fingerprint AND d.decided_by != NEW.reviewed_by)
  OR json_extract(NEW.review_checks, '$.witness') IS NOT 1 OR json_extract(NEW.review_checks, '$.text') IS NOT 1
  OR json_extract(NEW.review_checks, '$.context') IS NOT 1 OR json_extract(NEW.review_checks, '$.attribution') IS NOT 1
  OR json_extract(NEW.review_checks, '$.translation') IS NOT 1
BEGIN SELECT RAISE(ABORT, 'Final proposal review is incomplete or not independent'); END;
CREATE TRIGGER IF NOT EXISTS quote_proposal_publication_reviews_no_update BEFORE UPDATE ON quote_proposal_publication_reviews
BEGIN SELECT RAISE(ABORT, 'Quote proposal publication reviews are immutable'); END;
CREATE TRIGGER IF NOT EXISTS quote_proposal_publication_reviews_no_delete BEFORE DELETE ON quote_proposal_publication_reviews
BEGIN SELECT RAISE(ABORT, 'Quote proposal publication reviews cannot be deleted'); END;
CREATE TRIGGER IF NOT EXISTS quote_proposals_apply_guard BEFORE UPDATE OF applied_at ON quote_proposals
WHEN OLD.applied_at IS NULL AND NEW.applied_at IS NOT NULL
BEGIN
  SELECT RAISE(ABORT, 'A current approval without rejection is required') WHERE NOT EXISTS (SELECT 1 FROM quote_proposal_decisions d WHERE d.id = NEW.applied_decision_id AND d.proposal_id = NEW.id AND d.fingerprint = NEW.fingerprint AND d.decision = 'approved' AND d.expires_at > unixepoch() AND d.decided_by != NEW.applied_by)
    OR EXISTS (SELECT 1 FROM quote_proposal_decisions d WHERE d.proposal_id = NEW.id AND d.decision = 'rejected')
    OR EXISTS (SELECT 1 FROM quote_proposals p WHERE p.id = NEW.id AND (p.proposed_by = NEW.applied_by OR p.id != (SELECT latest.id FROM quote_proposals latest WHERE latest.chain_id = p.chain_id ORDER BY latest.version DESC, latest.id DESC LIMIT 1)))
  ;
  SELECT RAISE(ABORT, 'Quote proposal must create a pending quote') WHERE NOT EXISTS (SELECT 1 FROM quotes q WHERE q.id = NEW.applied_quote_id AND q.status = 'pending');
  SELECT RAISE(ABORT, 'Applied quote text and language must match the approved proposal') WHERE NOT EXISTS (SELECT 1 FROM quotes q WHERE q.id = NEW.applied_quote_id
    AND q.name = json_extract(NEW.payload, '$.name') AND q.language = json_extract(NEW.payload, '$.language'))
  ;
  SELECT RAISE(ABORT, 'Quote proposal creation audit record is missing') WHERE NOT EXISTS (SELECT 1 FROM quote_editorial_audit_events e WHERE e.action = 'create' AND e.target_type = 'quote' AND e.target_id = CAST(NEW.applied_quote_id AS TEXT));
END;
CREATE TRIGGER IF NOT EXISTS quote_proposal_pending_text_guard BEFORE UPDATE OF name, language ON quotes
WHEN OLD.status IN ('pending', 'draft') AND EXISTS (SELECT 1 FROM quote_proposals p WHERE p.applied_quote_id = OLD.id AND p.applied_at IS NOT NULL)
  AND (NEW.name IS NOT OLD.name OR NEW.language IS NOT OLD.language)
BEGIN SELECT RAISE(ABORT, 'Approved quote proposal text is immutable before publication'); END;
CREATE TRIGGER IF NOT EXISTS quote_proposal_withdraw_guard BEFORE UPDATE OF status ON quotes
WHEN OLD.status = 'pending' AND NEW.status = 'draft'
  AND EXISTS (SELECT 1 FROM quote_proposals p WHERE p.applied_quote_id = OLD.id AND p.applied_at IS NOT NULL)
BEGIN SELECT RAISE(ABORT, 'An applied quote proposal cannot be withdrawn before publication'); END;
CREATE TRIGGER IF NOT EXISTS quote_proposal_pending_attribution_guard BEFORE UPDATE ON quote_attributions
WHEN EXISTS (SELECT 1 FROM quote_proposals p JOIN quotes q ON q.id = p.applied_quote_id
  WHERE p.applied_quote_id = OLD.quote_id AND p.applied_at IS NOT NULL AND q.status IN ('pending', 'draft'))
  AND (OLD.quote_id IS NOT NEW.quote_id OR OLD.author_id IS NOT NEW.author_id OR OLD.reference_id IS NOT NEW.reference_id
    OR OLD.is_primary IS NOT NEW.is_primary OR OLD.notes IS NOT NEW.notes)
BEGIN SELECT RAISE(ABORT, 'Approved quote proposal attribution is immutable while pending'); END;
CREATE TRIGGER IF NOT EXISTS quote_proposal_pending_attribution_insert_guard BEFORE INSERT ON quote_attributions
WHEN EXISTS (SELECT 1 FROM quote_proposals p JOIN quotes q ON q.id = p.applied_quote_id
  WHERE p.applied_quote_id = NEW.quote_id AND p.applied_at IS NOT NULL AND q.status IN ('pending', 'draft'))
BEGIN SELECT RAISE(ABORT, 'Approved quote proposal attribution is immutable while pending'); END;
CREATE TRIGGER IF NOT EXISTS quote_proposal_pending_attribution_delete_guard BEFORE DELETE ON quote_attributions
WHEN EXISTS (SELECT 1 FROM quote_proposals p JOIN quotes q ON q.id = p.applied_quote_id
  WHERE p.applied_quote_id = OLD.quote_id AND p.applied_at IS NOT NULL AND q.status IN ('pending', 'draft'))
BEGIN SELECT RAISE(ABORT, 'Approved quote proposal attribution is immutable while pending'); END;
CREATE TRIGGER IF NOT EXISTS quote_proposal_pending_source_guard BEFORE UPDATE ON quote_sources
WHEN EXISTS (SELECT 1 FROM quote_proposals p JOIN quotes q ON q.id = p.applied_quote_id
  WHERE p.applied_quote_id = OLD.quote_id AND p.applied_at IS NOT NULL AND q.status IN ('pending', 'draft'))
  AND (OLD.quote_id IS NOT NEW.quote_id OR OLD.attribution_id IS NOT NEW.attribution_id OR OLD.occurrence_id IS NOT NEW.occurrence_id
    OR OLD.source_type IS NOT NEW.source_type OR OLD.source_medium IS NOT NEW.source_medium OR OLD.source_url IS NOT NEW.source_url
    OR OLD.label IS NOT NEW.label OR OLD.translator_name IS NOT NEW.translator_name OR OLD.notes IS NOT NEW.notes
    OR OLD.is_primary IS NOT NEW.is_primary)
BEGIN SELECT RAISE(ABORT, 'Approved quote proposal source is immutable while pending'); END;
CREATE TRIGGER IF NOT EXISTS quote_proposal_pending_source_insert_guard BEFORE INSERT ON quote_sources
WHEN EXISTS (SELECT 1 FROM quote_proposals p JOIN quotes q ON q.id = p.applied_quote_id
  WHERE p.applied_quote_id = NEW.quote_id AND p.applied_at IS NOT NULL AND q.status IN ('pending', 'draft'))
BEGIN SELECT RAISE(ABORT, 'Approved quote proposal source is immutable while pending'); END;
CREATE TRIGGER IF NOT EXISTS quote_proposal_pending_source_delete_guard BEFORE DELETE ON quote_sources
WHEN EXISTS (SELECT 1 FROM quote_proposals p JOIN quotes q ON q.id = p.applied_quote_id
  WHERE p.applied_quote_id = OLD.quote_id AND p.applied_at IS NOT NULL AND q.status IN ('pending', 'draft'))
BEGIN SELECT RAISE(ABORT, 'Approved quote proposal source is immutable while pending'); END;
CREATE TRIGGER IF NOT EXISTS quote_proposal_pending_source_locator_guard BEFORE UPDATE OF locator_type, locator_value ON quote_sources
WHEN (OLD.locator_type IS NOT NEW.locator_type OR OLD.locator_value IS NOT NEW.locator_value)
  AND EXISTS (SELECT 1 FROM quote_proposals p JOIN quotes q ON q.id = p.applied_quote_id
    WHERE p.applied_quote_id = OLD.quote_id AND p.applied_at IS NOT NULL AND q.status IN ('pending', 'draft'))
BEGIN
  SELECT RAISE(ABORT, 'Only an initially unknown quote proposal locator can be resolved while pending') WHERE OLD.locator_type IS NOT NULL OR OLD.locator_value IS NOT NULL OR NEW.locator_type IS NULL OR NEW.locator_value IS NULL
    OR NOT EXISTS (
      SELECT 1 FROM quote_proposals p
      JOIN (SELECT id, quote_id, row_number() OVER (ORDER BY id) - 1 AS ordinal FROM quote_sources WHERE quote_id = OLD.quote_id) source_position ON source_position.id = OLD.id
      JOIN json_each(p.payload, '$.source_locators') locator ON CAST(locator.key AS INTEGER) = source_position.ordinal
      WHERE p.applied_quote_id = OLD.quote_id AND json_extract(locator.value, '$.status') = 'unknown'
    );
END;
CREATE TRIGGER IF NOT EXISTS quote_proposal_pending_occurrence_update_guard BEFORE UPDATE ON quote_occurrences
WHEN EXISTS (SELECT 1 FROM quote_proposals p JOIN quotes q ON q.id = p.applied_quote_id
  WHERE p.applied_quote_id = OLD.quote_id AND p.applied_at IS NOT NULL AND q.status IN ('pending', 'draft'))
BEGIN SELECT RAISE(ABORT, 'Approved quote proposal context is immutable before publication'); END;
CREATE TRIGGER IF NOT EXISTS quote_proposal_pending_occurrence_insert_guard BEFORE INSERT ON quote_occurrences
WHEN EXISTS (SELECT 1 FROM quote_proposals p JOIN quotes q ON q.id = p.applied_quote_id
  WHERE p.applied_quote_id = NEW.quote_id AND p.applied_at IS NOT NULL AND q.status IN ('pending', 'draft'))
BEGIN SELECT RAISE(ABORT, 'Approved quote proposal context is immutable before publication'); END;
CREATE TRIGGER IF NOT EXISTS quote_proposal_pending_occurrence_delete_guard BEFORE DELETE ON quote_occurrences
WHEN EXISTS (SELECT 1 FROM quote_proposals p JOIN quotes q ON q.id = p.applied_quote_id
  WHERE p.applied_quote_id = OLD.quote_id AND p.applied_at IS NOT NULL AND q.status IN ('pending', 'draft'))
BEGIN SELECT RAISE(ABORT, 'Approved quote proposal context is immutable before publication'); END;
CREATE TRIGGER IF NOT EXISTS quote_proposal_publication_guard BEFORE UPDATE OF status ON quotes
WHEN NEW.status = 'approved' AND EXISTS (SELECT 1 FROM quote_proposals p WHERE p.applied_quote_id = OLD.id AND p.applied_at IS NOT NULL)
BEGIN
  SELECT RAISE(ABORT, 'Approved quote proposal context must match the applied proposal') WHERE EXISTS (
    SELECT 1 FROM quote_proposals p WHERE p.applied_quote_id = OLD.id AND p.applied_at IS NOT NULL
      AND ((json_extract(p.payload, '$.context') IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM quote_occurrences o WHERE o.quote_id = OLD.id AND o.context = json_extract(p.payload, '$.context')
      )) OR (json_extract(p.payload, '$.context') IS NULL AND EXISTS (
        SELECT 1 FROM quote_occurrences o WHERE o.quote_id = OLD.id AND o.context IS NOT NULL
      )))
  );
  SELECT RAISE(ABORT, 'Independent final editorial review is required') WHERE NOT EXISTS (SELECT 1 FROM quote_proposal_publication_reviews r WHERE r.quote_id = OLD.id AND r.reviewed_by = NEW.moderator_id);
  SELECT RAISE(ABORT, 'Quote proposal provenance must be verified before publication') WHERE EXISTS (SELECT 1 FROM quote_sources s WHERE s.quote_id = OLD.id AND s.verification_status NOT IN ('manually_verified', 'externally_verified'))
    OR EXISTS (SELECT 1 FROM quote_attributions a WHERE a.quote_id = OLD.id AND a.status NOT IN ('manually_verified', 'externally_verified'))
    OR NOT EXISTS (SELECT 1 FROM quote_sources s WHERE s.quote_id = OLD.id)
    OR NOT EXISTS (SELECT 1 FROM quote_attributions a WHERE a.quote_id = OLD.id)
  ;
  SELECT RAISE(ABORT, 'Unknown source locators must be resolved before publication') WHERE EXISTS (
    SELECT 1 FROM quote_proposals p WHERE p.applied_quote_id = OLD.id
      AND EXISTS (SELECT 1 FROM json_each(p.payload, '$.source_locators') locator WHERE json_extract(locator.value, '$.status') = 'unknown')
      AND (SELECT COUNT(*) FROM quote_sources s WHERE s.quote_id = OLD.id AND (s.locator_type IS NULL OR s.locator_value IS NULL))
        > (SELECT COUNT(*) FROM json_each(p.payload, '$.source_locators') locator WHERE json_extract(locator.value, '$.status') = 'not_applicable')
  );
END;
CREATE INDEX IF NOT EXISTS idx_quote_correction_proposals_quote ON quote_correction_proposals(quote_id);
CREATE TRIGGER IF NOT EXISTS quote_correction_proposals_immutable BEFORE UPDATE ON quote_correction_proposals
WHEN OLD.quote_id != NEW.quote_id OR OLD.target_type != NEW.target_type OR OLD.target_id != NEW.target_id
  OR OLD.version != NEW.version OR OLD.previous_proposal_id IS NOT NEW.previous_proposal_id
  OR OLD.payload != NEW.payload OR OLD.fingerprint != NEW.fingerprint OR OLD.proposed_by IS NOT NEW.proposed_by
  OR OLD.created_at != NEW.created_at OR (OLD.applied_at IS NOT NULL AND OLD.applied_at IS NOT NEW.applied_at)
  OR (OLD.application_id IS NOT NULL AND OLD.application_id IS NOT NEW.application_id)
  OR (OLD.applied_at IS NULL AND NEW.applied_at IS NULL AND NEW.application_id IS NOT NULL)
  OR (NEW.applied_at IS NOT NULL AND NEW.application_id IS NULL)
BEGIN SELECT RAISE(ABORT, 'Quote correction proposals are immutable'); END;
CREATE TRIGGER IF NOT EXISTS quote_correction_proposals_no_delete BEFORE DELETE ON quote_correction_proposals
BEGIN SELECT RAISE(ABORT, 'Quote correction proposals cannot be deleted'); END;
CREATE TRIGGER IF NOT EXISTS quote_correction_proposals_version_guard BEFORE INSERT ON quote_correction_proposals
WHEN (
  NEW.previous_proposal_id IS NULL AND (
    NEW.version != 1 OR EXISTS (
      SELECT 1 FROM quote_correction_proposals p
      WHERE p.quote_id = NEW.quote_id AND p.target_type = NEW.target_type AND p.target_id = NEW.target_id
    )
  )
) OR (
  NEW.previous_proposal_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM quote_correction_proposals previous
    WHERE previous.id = NEW.previous_proposal_id
      AND previous.quote_id = NEW.quote_id
      AND previous.target_type = NEW.target_type
      AND previous.target_id = NEW.target_id
      AND NEW.version = previous.version + 1
      AND previous.id = (
        SELECT latest.id FROM quote_correction_proposals latest
        WHERE latest.quote_id = NEW.quote_id AND latest.target_type = NEW.target_type AND latest.target_id = NEW.target_id
        ORDER BY latest.version DESC, latest.id DESC LIMIT 1
      )
  )
)
BEGIN SELECT RAISE(ABORT, 'Quote correction version chain is no longer current'); END;
CREATE TABLE IF NOT EXISTS quote_correction_decisions (
  id INTEGER PRIMARY KEY AUTOINCREMENT, proposal_id INTEGER NOT NULL, fingerprint TEXT NOT NULL,
  decision TEXT NOT NULL CHECK (decision IN ('approved', 'rejected')), decided_by INTEGER NOT NULL,
  decided_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, expires_at DATETIME, reason TEXT
);
CREATE INDEX IF NOT EXISTS idx_quote_correction_decisions_proposal ON quote_correction_decisions(proposal_id);
CREATE TRIGGER IF NOT EXISTS quote_correction_decisions_no_update BEFORE UPDATE ON quote_correction_decisions
BEGIN SELECT RAISE(ABORT, 'Quote correction decisions are immutable'); END;
CREATE TRIGGER IF NOT EXISTS quote_correction_decisions_no_delete BEFORE DELETE ON quote_correction_decisions
BEGIN SELECT RAISE(ABORT, 'Quote correction decisions cannot be deleted'); END;
CREATE TRIGGER IF NOT EXISTS quote_correction_decisions_guard_insert BEFORE INSERT ON quote_correction_decisions
WHEN NOT EXISTS (SELECT 1 FROM quote_correction_proposals p WHERE p.id = NEW.proposal_id AND p.fingerprint = NEW.fingerprint AND p.applied_at IS NULL)
  OR EXISTS (SELECT 1 FROM quote_correction_decisions d WHERE d.proposal_id = NEW.proposal_id AND d.decision = 'rejected')
  OR EXISTS (SELECT 1 FROM quote_correction_decisions d WHERE d.proposal_id = NEW.proposal_id AND d.decision = 'approved' AND d.expires_at > unixepoch())
  OR (NEW.decision = 'approved' AND (NEW.expires_at IS NULL OR NEW.expires_at <= unixepoch()))
  OR (NEW.decision = 'approved' AND EXISTS (SELECT 1 FROM quote_correction_proposals p WHERE p.id = NEW.proposal_id AND p.proposed_by = NEW.decided_by))
BEGIN SELECT RAISE(ABORT, 'Quote correction decision is no longer valid'); END;
CREATE TRIGGER IF NOT EXISTS quote_correction_proposals_apply_guard BEFORE UPDATE OF applied_at ON quote_correction_proposals
WHEN OLD.applied_at IS NULL AND NEW.applied_at IS NOT NULL
BEGIN
  SELECT CASE WHEN NEW.application_id IS NULL OR NOT EXISTS (SELECT 1 FROM quote_correction_decisions d WHERE d.proposal_id = NEW.id AND d.fingerprint = NEW.fingerprint AND d.decision = 'approved' AND d.expires_at > unixepoch())
    OR EXISTS (SELECT 1 FROM quote_correction_decisions d WHERE d.proposal_id = NEW.id AND d.decision = 'rejected')
    THEN RAISE(ABORT, 'A current approval without rejection is required') END;
  SELECT CASE WHEN NOT EXISTS (
    SELECT 1 FROM quote_editorial_audit_events e WHERE e.action = 'update' AND e.target_type = NEW.target_type
      AND e.target_id = CAST(NEW.target_id AS TEXT) AND e.request_id = NEW.application_id
  ) THEN RAISE(ABORT, 'Correction mutation audit record is missing') END;
  SELECT CASE WHEN NEW.target_type = 'quote' AND NOT EXISTS (
    SELECT 1 FROM quotes q WHERE q.id = NEW.target_id AND datetime(q.updated_at, 'auto') = datetime(NEW.applied_at, 'unixepoch')
      AND (json_type(NEW.payload, '$.changes.name') IS NULL OR q.name IS json_extract(NEW.payload, '$.changes.name.after'))
      AND (json_type(NEW.payload, '$.changes.language') IS NULL OR q.language IS json_extract(NEW.payload, '$.changes.language.after'))
  ) THEN RAISE(ABORT, 'Quote correction mutation was not applied') END;
  SELECT CASE WHEN NEW.target_type = 'attribution' AND NOT EXISTS (
    SELECT 1 FROM quote_attributions a WHERE a.id = NEW.target_id AND a.quote_id = NEW.quote_id AND datetime(a.updated_at, 'auto') = datetime(NEW.applied_at, 'unixepoch')
      AND (json_type(NEW.payload, '$.changes.author_id') IS NULL OR a.author_id IS json_extract(NEW.payload, '$.changes.author_id.after'))
      AND (json_type(NEW.payload, '$.changes.reference_id') IS NULL OR a.reference_id IS json_extract(NEW.payload, '$.changes.reference_id.after'))
      AND (json_type(NEW.payload, '$.changes.notes') IS NULL OR a.notes IS json_extract(NEW.payload, '$.changes.notes.after'))
  ) THEN RAISE(ABORT, 'Attribution correction mutation was not applied') END;
  SELECT CASE WHEN NEW.target_type = 'source' AND NOT EXISTS (
    SELECT 1 FROM quote_sources s WHERE s.id = NEW.target_id AND s.quote_id = NEW.quote_id AND datetime(s.updated_at, 'auto') = datetime(NEW.applied_at, 'unixepoch')
      AND (json_type(NEW.payload, '$.changes.source_type') IS NULL OR s.source_type IS json_extract(NEW.payload, '$.changes.source_type.after'))
      AND (json_type(NEW.payload, '$.changes.source_medium') IS NULL OR s.source_medium IS json_extract(NEW.payload, '$.changes.source_medium.after'))
      AND (json_type(NEW.payload, '$.changes.source_url') IS NULL OR s.source_url IS json_extract(NEW.payload, '$.changes.source_url.after'))
      AND (json_type(NEW.payload, '$.changes.label') IS NULL OR s.label IS json_extract(NEW.payload, '$.changes.label.after'))
      AND (json_type(NEW.payload, '$.changes.locator_type') IS NULL OR s.locator_type IS json_extract(NEW.payload, '$.changes.locator_type.after'))
      AND (json_type(NEW.payload, '$.changes.locator_value') IS NULL OR s.locator_value IS json_extract(NEW.payload, '$.changes.locator_value.after'))
      AND (json_type(NEW.payload, '$.changes.translator_name') IS NULL OR s.translator_name IS json_extract(NEW.payload, '$.changes.translator_name.after'))
      AND (json_type(NEW.payload, '$.changes.notes') IS NULL OR s.notes IS json_extract(NEW.payload, '$.changes.notes.after'))
  ) THEN RAISE(ABORT, 'Source correction mutation was not applied') END;
END;
CREATE TABLE IF NOT EXISTS quote_correction_apply_attempts (
  id INTEGER PRIMARY KEY AUTOINCREMENT, proposal_id INTEGER, fingerprint TEXT, actor_user_id INTEGER,
  api_key_id INTEGER, application_id TEXT, request_id TEXT, outcome TEXT NOT NULL, reason TEXT,
  occurred_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_quote_correction_attempts_proposal ON quote_correction_apply_attempts(proposal_id);
CREATE TRIGGER IF NOT EXISTS quote_correction_attempts_no_update BEFORE UPDATE ON quote_correction_apply_attempts
BEGIN SELECT RAISE(ABORT, 'Quote correction apply attempts are immutable'); END;
CREATE TRIGGER IF NOT EXISTS quote_correction_attempts_no_delete BEFORE DELETE ON quote_correction_apply_attempts
BEGIN SELECT RAISE(ABORT, 'Quote correction apply attempts cannot be deleted'); END;
CREATE TRIGGER IF NOT EXISTS quote_correction_apply_attempts_guard_applied BEFORE INSERT ON quote_correction_apply_attempts
WHEN NEW.outcome IN ('applied', 'applied_unverified', 'verified', 'verification_failed') AND NOT EXISTS (SELECT 1 FROM quote_correction_proposals p WHERE p.id = NEW.proposal_id AND p.fingerprint = NEW.fingerprint AND p.applied_at IS NOT NULL AND p.application_id = NEW.application_id)
BEGIN SELECT RAISE(ABORT, 'Applied result requires an applied proposal'); END;
CREATE TABLE IF NOT EXISTS theme_proposals (
  id INTEGER PRIMARY KEY AUTOINCREMENT, operation TEXT NOT NULL CHECK (operation IN ('create', 'update')),
  theme_id INTEGER, slug TEXT NOT NULL, supersedes_id INTEGER, base_snapshot TEXT, payload TEXT NOT NULL, digest TEXT NOT NULL,
  proposed_by INTEGER NOT NULL, api_key_id INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected', 'expired', 'revoked', 'conflicted', 'applied', 'failed')),
  created_at INTEGER NOT NULL DEFAULT (unixepoch()), expires_at INTEGER NOT NULL, approval_digest TEXT,
  approved_by INTEGER, approved_at INTEGER, decision_reason TEXT, applied_at INTEGER, application_id TEXT, failure_reason TEXT,
  expiration_actor_user_id INTEGER, expiration_api_key_id INTEGER, expiration_request_id TEXT,
  CHECK ((operation = 'create' AND theme_id IS NULL AND base_snapshot IS NULL) OR (operation = 'update' AND theme_id IS NOT NULL AND base_snapshot IS NOT NULL)),
  CHECK (approval_digest IS NULL OR approval_digest = digest),
  CHECK ((status = 'applied' AND applied_at IS NOT NULL AND application_id IS NOT NULL) OR (status != 'applied' AND applied_at IS NULL))
);
CREATE INDEX IF NOT EXISTS idx_theme_proposals_status ON theme_proposals(status, created_at);
CREATE INDEX IF NOT EXISTS idx_theme_proposals_theme ON theme_proposals(theme_id, created_at);
CREATE INDEX IF NOT EXISTS idx_theme_proposals_supersedes ON theme_proposals(supersedes_id);
CREATE TRIGGER IF NOT EXISTS theme_proposals_immutable BEFORE UPDATE ON theme_proposals
WHEN OLD.operation IS NOT NEW.operation OR OLD.theme_id IS NOT NEW.theme_id OR OLD.slug IS NOT NEW.slug
  OR OLD.supersedes_id IS NOT NEW.supersedes_id OR OLD.base_snapshot IS NOT NEW.base_snapshot OR OLD.payload IS NOT NEW.payload
  OR OLD.digest IS NOT NEW.digest OR OLD.proposed_by IS NOT NEW.proposed_by OR OLD.api_key_id IS NOT NEW.api_key_id
  OR OLD.created_at IS NOT NEW.created_at OR OLD.expires_at IS NOT NEW.expires_at
  OR (OLD.approval_digest IS NOT NULL AND OLD.approval_digest IS NOT NEW.approval_digest)
  OR (OLD.approved_by IS NOT NULL AND OLD.approved_by IS NOT NEW.approved_by)
  OR (OLD.approved_at IS NOT NULL AND OLD.approved_at IS NOT NEW.approved_at)
  OR (OLD.applied_at IS NOT NULL AND OLD.applied_at IS NOT NEW.applied_at)
  OR (OLD.application_id IS NOT NULL AND OLD.application_id IS NOT NEW.application_id)
  OR (OLD.expiration_actor_user_id IS NOT NULL AND OLD.expiration_actor_user_id IS NOT NEW.expiration_actor_user_id)
  OR (OLD.expiration_api_key_id IS NOT NULL AND OLD.expiration_api_key_id IS NOT NEW.expiration_api_key_id)
  OR (OLD.expiration_request_id IS NOT NULL AND OLD.expiration_request_id IS NOT NEW.expiration_request_id)
BEGIN SELECT RAISE(ABORT, 'Theme proposals are immutable'); END;
CREATE TRIGGER IF NOT EXISTS theme_proposals_no_delete BEFORE DELETE ON theme_proposals
BEGIN SELECT RAISE(ABORT, 'Theme proposals cannot be deleted'); END;
CREATE TRIGGER IF NOT EXISTS theme_proposals_version_guard BEFORE INSERT ON theme_proposals
WHEN (NEW.supersedes_id IS NULL AND EXISTS (SELECT 1 FROM theme_proposals p WHERE p.operation = NEW.operation
  AND ((NEW.theme_id IS NULL AND p.theme_id IS NULL AND p.slug = NEW.slug) OR p.theme_id = NEW.theme_id)
  AND p.status IN ('pending', 'approved') AND p.expires_at > unixepoch()))
  OR (NEW.supersedes_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM theme_proposals previous WHERE previous.id = NEW.supersedes_id
    AND previous.operation = NEW.operation AND previous.theme_id IS NEW.theme_id AND previous.slug = NEW.slug
    AND ((previous.status IN ('pending', 'approved') AND previous.expires_at > unixepoch()
      AND previous.id = (SELECT latest.id FROM theme_proposals latest WHERE latest.operation = NEW.operation
        AND ((NEW.theme_id IS NULL AND latest.theme_id IS NULL AND latest.slug = NEW.slug) OR latest.theme_id = NEW.theme_id)
        AND latest.status IN ('pending', 'approved') AND latest.expires_at > unixepoch()
        ORDER BY latest.id DESC LIMIT 1))
      OR ((previous.status IN ('rejected', 'expired', 'revoked', 'conflicted', 'applied', 'failed')
        OR (previous.status IN ('pending', 'approved') AND previous.expires_at <= unixepoch()))
        AND NOT EXISTS (SELECT 1 FROM theme_proposals active WHERE active.operation = NEW.operation
          AND ((NEW.theme_id IS NULL AND active.theme_id IS NULL AND active.slug = NEW.slug) OR active.theme_id = NEW.theme_id)
          AND active.status IN ('pending', 'approved') AND active.expires_at > unixepoch())))))
BEGIN SELECT RAISE(ABORT, 'Theme proposal supersedes link is not current'); END;
CREATE TRIGGER IF NOT EXISTS theme_proposals_state_guard BEFORE UPDATE OF status ON theme_proposals
WHEN NOT ((OLD.status = 'pending' AND NEW.status IN ('approved', 'rejected', 'expired', 'conflicted', 'failed'))
  OR (OLD.status = 'approved' AND NEW.status IN ('applied', 'revoked', 'expired', 'conflicted', 'failed')) OR OLD.status = NEW.status)
BEGIN SELECT RAISE(ABORT, 'Invalid theme proposal state transition'); END;
CREATE TRIGGER IF NOT EXISTS theme_proposals_decision_state_guard BEFORE UPDATE OF status ON theme_proposals
WHEN NEW.status IN ('approved', 'rejected', 'revoked')
BEGIN
  SELECT CASE WHEN NEW.status = 'approved' AND (NEW.approval_digest IS NOT NEW.digest OR NEW.approved_by IS NULL OR NEW.approved_at IS NULL
    OR NOT EXISTS (SELECT 1 FROM theme_proposal_decisions d WHERE d.proposal_id = NEW.id AND d.digest = NEW.digest
      AND d.decision = 'approved' AND d.decided_by = NEW.approved_by)) THEN RAISE(ABORT, 'Theme approval must be recorded for the exact digest') END;
  SELECT CASE WHEN NEW.status IN ('rejected', 'revoked') AND (NEW.decision_reason IS NULL OR length(trim(NEW.decision_reason)) = 0
    OR NOT EXISTS (SELECT 1 FROM theme_proposal_decisions d WHERE d.proposal_id = NEW.id AND d.digest = NEW.digest
      AND d.decision = NEW.status))
    THEN RAISE(ABORT, 'Theme rejection or revocation requires a recorded reason') END;
END;
CREATE TRIGGER IF NOT EXISTS theme_proposals_applied_guard BEFORE UPDATE OF status ON theme_proposals
WHEN NEW.status = 'applied'
BEGIN
  SELECT CASE WHEN OLD.status != 'approved' OR NEW.approval_digest IS NOT NEW.digest OR NEW.applied_at IS NULL
    OR NEW.application_id IS NULL OR NEW.expires_at <= unixepoch()
    THEN RAISE(ABORT, 'Current human approval is required') END;
  SELECT CASE WHEN NOT EXISTS (SELECT 1 FROM theme_proposal_audit a WHERE a.proposal_id = NEW.id
    AND a.action = 'applied' AND a.application_id = NEW.application_id)
    THEN RAISE(ABORT, 'Applied theme proposal audit record is missing') END;
  SELECT CASE WHEN NOT EXISTS (SELECT 1 FROM themes t WHERE t.slug = NEW.slug AND t.updated_at = NEW.applied_at)
    THEN RAISE(ABORT, 'Theme mutation was not applied') END;
END;
CREATE TABLE IF NOT EXISTS theme_proposal_decisions (
  id INTEGER PRIMARY KEY AUTOINCREMENT, proposal_id INTEGER NOT NULL, digest TEXT NOT NULL,
  decision TEXT NOT NULL CHECK (decision IN ('approved', 'rejected', 'revoked')), decided_by INTEGER NOT NULL,
  decided_at INTEGER NOT NULL DEFAULT (unixepoch()), expires_at INTEGER, reason TEXT
);
CREATE INDEX IF NOT EXISTS idx_theme_proposal_decisions_proposal ON theme_proposal_decisions(proposal_id, id);
CREATE TRIGGER IF NOT EXISTS theme_proposal_decisions_guard_insert BEFORE INSERT ON theme_proposal_decisions
WHEN NOT EXISTS (SELECT 1 FROM theme_proposals p WHERE p.id = NEW.proposal_id AND p.digest = NEW.digest
  AND ((NEW.decision IN ('approved', 'rejected') AND p.status = 'pending') OR (NEW.decision = 'revoked' AND p.status = 'approved')))
  OR (NEW.decision = 'approved' AND (NEW.expires_at IS NULL OR NEW.expires_at <= unixepoch()))
  OR (NEW.decision = 'approved' AND EXISTS (SELECT 1 FROM theme_proposals p WHERE p.id = NEW.proposal_id AND p.proposed_by = NEW.decided_by))
  OR (NEW.decision IN ('rejected', 'revoked') AND (NEW.reason IS NULL OR length(trim(NEW.reason)) = 0))
BEGIN SELECT RAISE(ABORT, 'Theme proposal decision is no longer valid'); END;
CREATE TRIGGER IF NOT EXISTS theme_proposal_decisions_no_update BEFORE UPDATE ON theme_proposal_decisions
BEGIN SELECT RAISE(ABORT, 'Theme proposal decisions are immutable'); END;
CREATE TRIGGER IF NOT EXISTS theme_proposal_decisions_no_delete BEFORE DELETE ON theme_proposal_decisions
BEGIN SELECT RAISE(ABORT, 'Theme proposal decisions are immutable'); END;
CREATE TABLE IF NOT EXISTS theme_proposal_audit (
  id INTEGER PRIMARY KEY AUTOINCREMENT, proposal_id INTEGER, action TEXT NOT NULL, outcome TEXT NOT NULL, digest TEXT,
  actor_user_id INTEGER, api_key_id INTEGER, request_id TEXT, application_id TEXT, reason TEXT, occurred_at INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX IF NOT EXISTS idx_theme_proposal_audit_proposal ON theme_proposal_audit(proposal_id, id);
CREATE TRIGGER IF NOT EXISTS theme_proposal_audit_no_update BEFORE UPDATE ON theme_proposal_audit
BEGIN SELECT RAISE(ABORT, 'Theme proposal audit records are immutable'); END;
CREATE TRIGGER IF NOT EXISTS theme_proposal_audit_no_delete BEFORE DELETE ON theme_proposal_audit
BEGIN SELECT RAISE(ABORT, 'Theme proposal audit records are immutable'); END;
CREATE TRIGGER IF NOT EXISTS theme_proposals_expiration_audit AFTER UPDATE OF status ON theme_proposals
WHEN OLD.status IN ('pending', 'approved') AND NEW.status = 'expired' AND NEW.expiration_request_id IS NOT NULL
BEGIN
  INSERT INTO theme_proposal_audit
    (proposal_id, action, outcome, digest, actor_user_id, api_key_id, request_id, application_id, reason, occurred_at)
  VALUES (NEW.id, 'expiration', 'expired', NEW.digest, NEW.expiration_actor_user_id,
    NEW.expiration_api_key_id, NEW.expiration_request_id, NULL, NEW.failure_reason, unixepoch());
END;
CREATE TRIGGER IF NOT EXISTS theme_proposal_audit_applied_guard BEFORE INSERT ON theme_proposal_audit
WHEN NEW.action = 'applied' AND NOT EXISTS (SELECT 1 FROM theme_proposals p WHERE p.id = NEW.proposal_id AND p.digest = NEW.digest
  AND p.status = 'approved' AND p.approval_digest = NEW.digest AND p.expires_at > unixepoch() AND p.application_id = NEW.application_id)
BEGIN SELECT RAISE(ABORT, 'Applied audit event requires a current claimed approval'); END;
