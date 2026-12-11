CREATE TABLE theme_proposals (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  operation TEXT NOT NULL CHECK (operation IN ('create', 'update')),
  theme_id INTEGER,
  slug TEXT NOT NULL,
  supersedes_id INTEGER,
  base_snapshot TEXT,
  payload TEXT NOT NULL,
  digest TEXT NOT NULL,
  proposed_by INTEGER NOT NULL,
  api_key_id INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected', 'expired', 'revoked', 'conflicted', 'applied', 'failed')),
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  expires_at INTEGER NOT NULL,
  approval_digest TEXT,
  approved_by INTEGER,
  approved_at INTEGER,
  decision_reason TEXT,
  applied_at INTEGER,
  application_id TEXT,
  failure_reason TEXT,
  CHECK ((operation = 'create' AND theme_id IS NULL AND base_snapshot IS NULL) OR (operation = 'update' AND theme_id IS NOT NULL AND base_snapshot IS NOT NULL)),
  CHECK (approval_digest IS NULL OR approval_digest = digest),
  CHECK ((status = 'applied' AND applied_at IS NOT NULL AND application_id IS NOT NULL) OR (status != 'applied' AND applied_at IS NULL))
);
CREATE INDEX idx_theme_proposals_status ON theme_proposals(status, created_at);
CREATE INDEX idx_theme_proposals_theme ON theme_proposals(theme_id, created_at);
CREATE INDEX idx_theme_proposals_supersedes ON theme_proposals(supersedes_id);

CREATE TRIGGER theme_proposals_immutable
BEFORE UPDATE ON theme_proposals
WHEN OLD.operation IS NOT NEW.operation OR OLD.theme_id IS NOT NEW.theme_id OR OLD.slug IS NOT NEW.slug
  OR OLD.supersedes_id IS NOT NEW.supersedes_id OR OLD.base_snapshot IS NOT NEW.base_snapshot
  OR OLD.payload IS NOT NEW.payload OR OLD.digest IS NOT NEW.digest OR OLD.proposed_by IS NOT NEW.proposed_by
  OR OLD.api_key_id IS NOT NEW.api_key_id OR OLD.created_at IS NOT NEW.created_at OR OLD.expires_at IS NOT NEW.expires_at
  OR (OLD.approval_digest IS NOT NULL AND OLD.approval_digest IS NOT NEW.approval_digest)
  OR (OLD.approved_by IS NOT NULL AND OLD.approved_by IS NOT NEW.approved_by)
  OR (OLD.approved_at IS NOT NULL AND OLD.approved_at IS NOT NEW.approved_at)
  OR (OLD.applied_at IS NOT NULL AND OLD.applied_at IS NOT NEW.applied_at)
  OR (OLD.application_id IS NOT NULL AND OLD.application_id IS NOT NEW.application_id)
BEGIN SELECT RAISE(ABORT, 'Theme proposals are immutable'); END;
CREATE TRIGGER theme_proposals_no_delete BEFORE DELETE ON theme_proposals
BEGIN SELECT RAISE(ABORT, 'Theme proposals cannot be deleted'); END;
CREATE TRIGGER theme_proposals_version_guard
BEFORE INSERT ON theme_proposals
WHEN (NEW.supersedes_id IS NULL AND EXISTS (
  SELECT 1 FROM theme_proposals p WHERE p.operation = NEW.operation
    AND ((NEW.theme_id IS NULL AND p.theme_id IS NULL AND p.slug = NEW.slug) OR p.theme_id = NEW.theme_id)
)) OR (NEW.supersedes_id IS NOT NULL AND NOT EXISTS (
  SELECT 1 FROM theme_proposals previous WHERE previous.id = NEW.supersedes_id
    AND previous.operation = NEW.operation AND previous.theme_id IS NEW.theme_id AND previous.slug = NEW.slug
    AND previous.id = (SELECT latest.id FROM theme_proposals latest
      WHERE latest.operation = NEW.operation
        AND ((NEW.theme_id IS NULL AND latest.theme_id IS NULL AND latest.slug = NEW.slug) OR latest.theme_id = NEW.theme_id)
      ORDER BY latest.id DESC LIMIT 1)
))
BEGIN SELECT RAISE(ABORT, 'Theme proposal supersedes link is not current'); END;
CREATE TRIGGER theme_proposals_state_guard
BEFORE UPDATE OF status ON theme_proposals
WHEN NOT (
  (OLD.status = 'pending' AND NEW.status IN ('approved', 'rejected', 'expired', 'conflicted', 'failed')) OR
  (OLD.status = 'approved' AND NEW.status IN ('applied', 'revoked', 'expired', 'conflicted', 'failed')) OR
  OLD.status = NEW.status
)
BEGIN SELECT RAISE(ABORT, 'Invalid theme proposal state transition'); END;
CREATE TRIGGER theme_proposals_decision_state_guard
BEFORE UPDATE OF status ON theme_proposals
WHEN NEW.status IN ('approved', 'rejected', 'revoked')
BEGIN
  SELECT CASE WHEN NEW.status = 'approved' AND (NEW.approval_digest IS NOT NEW.digest OR NEW.approved_by IS NULL
    OR NEW.approved_at IS NULL OR NOT EXISTS (SELECT 1 FROM theme_proposal_decisions d
      WHERE d.proposal_id = NEW.id AND d.digest = NEW.digest AND d.decision = 'approved' AND d.decided_by = NEW.approved_by))
    THEN RAISE(ABORT, 'Theme approval must be recorded for the exact digest') END;
  SELECT CASE WHEN NEW.status IN ('rejected', 'revoked') AND (NEW.decision_reason IS NULL OR length(trim(NEW.decision_reason)) = 0
    OR NOT EXISTS (SELECT 1 FROM theme_proposal_decisions d WHERE d.proposal_id = NEW.id
      AND d.digest = NEW.digest AND d.decision = NEW.status))
    THEN RAISE(ABORT, 'Theme rejection or revocation requires a recorded reason') END;
END;
CREATE TRIGGER theme_proposals_applied_guard
BEFORE UPDATE OF status ON theme_proposals
WHEN NEW.status = 'applied'
BEGIN
  SELECT CASE WHEN OLD.status != 'approved' OR NEW.approval_digest IS NOT NEW.digest
    OR NEW.applied_at IS NULL OR NEW.application_id IS NULL OR NEW.expires_at <= unixepoch()
    THEN RAISE(ABORT, 'Current human approval is required') END;
  SELECT CASE WHEN NOT EXISTS (
    SELECT 1 FROM theme_proposal_audit a
    WHERE a.proposal_id = NEW.id AND a.action = 'applied' AND a.application_id = NEW.application_id
  ) THEN RAISE(ABORT, 'Applied theme proposal audit record is missing') END;
  SELECT CASE WHEN NOT EXISTS (
    SELECT 1 FROM themes t WHERE t.slug = NEW.slug AND t.updated_at = NEW.applied_at
  ) THEN RAISE(ABORT, 'Theme mutation was not applied') END;
END;

CREATE TABLE theme_proposal_decisions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  proposal_id INTEGER NOT NULL,
  digest TEXT NOT NULL,
  decision TEXT NOT NULL CHECK (decision IN ('approved', 'rejected', 'revoked')),
  decided_by INTEGER NOT NULL,
  decided_at INTEGER NOT NULL DEFAULT (unixepoch()),
  expires_at INTEGER,
  reason TEXT
);
CREATE INDEX idx_theme_proposal_decisions_proposal ON theme_proposal_decisions(proposal_id, id);
CREATE TRIGGER theme_proposal_decisions_guard_insert
BEFORE INSERT ON theme_proposal_decisions
WHEN NOT EXISTS (
  SELECT 1 FROM theme_proposals p WHERE p.id = NEW.proposal_id AND p.digest = NEW.digest
    AND ((NEW.decision IN ('approved', 'rejected') AND p.status = 'pending') OR (NEW.decision = 'revoked' AND p.status = 'approved'))
) OR (NEW.decision = 'approved' AND (NEW.expires_at IS NULL OR NEW.expires_at <= unixepoch()))
  OR (NEW.decision = 'approved' AND EXISTS (SELECT 1 FROM theme_proposals p WHERE p.id = NEW.proposal_id AND p.proposed_by = NEW.decided_by))
  OR (NEW.decision IN ('rejected', 'revoked') AND (NEW.reason IS NULL OR length(trim(NEW.reason)) = 0))
BEGIN SELECT RAISE(ABORT, 'Theme proposal decision is no longer valid'); END;
CREATE TRIGGER theme_proposal_decisions_no_update BEFORE UPDATE ON theme_proposal_decisions
BEGIN SELECT RAISE(ABORT, 'Theme proposal decisions are immutable'); END;
CREATE TRIGGER theme_proposal_decisions_no_delete BEFORE DELETE ON theme_proposal_decisions
BEGIN SELECT RAISE(ABORT, 'Theme proposal decisions cannot be deleted'); END;

CREATE TABLE theme_proposal_audit (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  proposal_id INTEGER,
  action TEXT NOT NULL,
  outcome TEXT NOT NULL,
  digest TEXT,
  actor_user_id INTEGER,
  api_key_id INTEGER,
  request_id TEXT,
  application_id TEXT,
  reason TEXT,
  occurred_at INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX idx_theme_proposal_audit_proposal ON theme_proposal_audit(proposal_id, id);
CREATE TRIGGER theme_proposal_audit_no_update BEFORE UPDATE ON theme_proposal_audit
BEGIN SELECT RAISE(ABORT, 'Theme proposal audit records are immutable'); END;
CREATE TRIGGER theme_proposal_audit_no_delete BEFORE DELETE ON theme_proposal_audit
BEGIN SELECT RAISE(ABORT, 'Theme proposal audit records cannot be deleted'); END;
CREATE TRIGGER theme_proposal_audit_applied_guard
BEFORE INSERT ON theme_proposal_audit
WHEN NEW.action = 'applied' AND NOT EXISTS (
  SELECT 1 FROM theme_proposals p WHERE p.id = NEW.proposal_id AND p.digest = NEW.digest
    AND p.status = 'approved' AND p.approval_digest = NEW.digest AND p.expires_at > unixepoch()
    AND p.application_id = NEW.application_id
)
BEGIN SELECT RAISE(ABORT, 'Applied audit event requires a current claimed approval'); END;
