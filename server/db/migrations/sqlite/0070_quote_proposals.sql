CREATE TABLE quote_proposals (
  id INTEGER PRIMARY KEY AUTOINCREMENT, version INTEGER NOT NULL, previous_proposal_id INTEGER,
  payload TEXT NOT NULL, fingerprint TEXT NOT NULL, proposed_by INTEGER NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, applied_at DATETIME,
  applied_quote_id INTEGER, application_id TEXT
);
CREATE INDEX idx_quote_proposals_previous ON quote_proposals(previous_proposal_id);
CREATE TRIGGER quote_proposals_immutable BEFORE UPDATE ON quote_proposals
WHEN OLD.version != NEW.version OR OLD.previous_proposal_id IS NOT NEW.previous_proposal_id
  OR OLD.payload != NEW.payload OR OLD.fingerprint != NEW.fingerprint OR OLD.proposed_by != NEW.proposed_by
  OR OLD.created_at != NEW.created_at OR (OLD.applied_at IS NOT NULL AND OLD.applied_at IS NOT NEW.applied_at)
  OR (OLD.applied_quote_id IS NOT NULL AND OLD.applied_quote_id IS NOT NEW.applied_quote_id)
  OR (OLD.application_id IS NOT NULL AND OLD.application_id IS NOT NEW.application_id)
  OR (OLD.applied_at IS NULL AND (NEW.applied_at IS NULL OR NEW.applied_quote_id IS NULL OR NEW.application_id IS NULL))
BEGIN SELECT RAISE(ABORT, 'Quote proposals are immutable'); END;
CREATE TRIGGER quote_proposals_no_delete BEFORE DELETE ON quote_proposals
BEGIN SELECT RAISE(ABORT, 'Quote proposals cannot be deleted'); END;
CREATE TRIGGER quote_proposals_version_guard BEFORE INSERT ON quote_proposals
WHEN (NEW.previous_proposal_id IS NULL AND (NEW.version != 1 OR EXISTS (SELECT 1 FROM quote_proposals)))
  OR (NEW.previous_proposal_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM quote_proposals previous WHERE previous.id = NEW.previous_proposal_id
      AND NEW.version = previous.version + 1
      AND previous.id = (SELECT latest.id FROM quote_proposals latest ORDER BY latest.version DESC, latest.id DESC LIMIT 1)
  ))
BEGIN SELECT RAISE(ABORT, 'Quote proposal version chain is no longer current'); END;

CREATE TABLE quote_proposal_decisions (
  id INTEGER PRIMARY KEY AUTOINCREMENT, proposal_id INTEGER NOT NULL, fingerprint TEXT NOT NULL,
  decision TEXT NOT NULL CHECK (decision IN ('approved', 'rejected')), decided_by INTEGER NOT NULL,
  decided_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, expires_at DATETIME, reason TEXT, review_checks TEXT
);
CREATE INDEX idx_quote_proposal_decisions_proposal ON quote_proposal_decisions(proposal_id);
CREATE TRIGGER quote_proposal_decisions_guard BEFORE INSERT ON quote_proposal_decisions
WHEN NOT EXISTS (SELECT 1 FROM quote_proposals p WHERE p.id = NEW.proposal_id AND p.fingerprint = NEW.fingerprint AND p.applied_at IS NULL)
  OR EXISTS (SELECT 1 FROM quote_proposal_decisions d WHERE d.proposal_id = NEW.proposal_id AND d.decision = 'rejected')
  OR EXISTS (SELECT 1 FROM quote_proposal_decisions d WHERE d.proposal_id = NEW.proposal_id AND d.decision = 'approved' AND d.expires_at > unixepoch())
  OR (NEW.decision = 'approved' AND (NEW.expires_at IS NULL OR NEW.expires_at <= unixepoch()))
  OR (NEW.decision = 'approved' AND EXISTS (SELECT 1 FROM quote_proposals p WHERE p.id = NEW.proposal_id AND p.proposed_by = NEW.decided_by))
  OR (NEW.decision = 'approved' AND NEW.proposal_id != (SELECT id FROM quote_proposals ORDER BY version DESC, id DESC LIMIT 1))
  OR (NEW.decision = 'approved' AND (json_extract(NEW.review_checks, '$.witness') IS NOT 1 OR json_extract(NEW.review_checks, '$.text') IS NOT 1
    OR json_extract(NEW.review_checks, '$.context') IS NOT 1 OR json_extract(NEW.review_checks, '$.attribution') IS NOT 1 OR json_extract(NEW.review_checks, '$.translation') IS NOT 1))
BEGIN SELECT RAISE(ABORT, 'Quote proposal decision is no longer valid'); END;
CREATE TRIGGER quote_proposal_decisions_no_update BEFORE UPDATE ON quote_proposal_decisions
BEGIN SELECT RAISE(ABORT, 'Quote proposal decisions are immutable'); END;
CREATE TRIGGER quote_proposal_decisions_no_delete BEFORE DELETE ON quote_proposal_decisions
BEGIN SELECT RAISE(ABORT, 'Quote proposal decisions cannot be deleted'); END;
CREATE TRIGGER quote_proposals_apply_guard BEFORE UPDATE OF applied_at ON quote_proposals
WHEN OLD.applied_at IS NULL AND NEW.applied_at IS NOT NULL
BEGIN
  SELECT CASE WHEN NOT EXISTS (SELECT 1 FROM quote_proposal_decisions d WHERE d.proposal_id = NEW.id AND d.fingerprint = NEW.fingerprint AND d.decision = 'approved' AND d.expires_at > unixepoch())
    OR EXISTS (SELECT 1 FROM quote_proposal_decisions d WHERE d.proposal_id = NEW.id AND d.decision = 'rejected')
    OR NEW.id != (SELECT id FROM quote_proposals ORDER BY version DESC, id DESC LIMIT 1)
    THEN RAISE(ABORT, 'A current approval without rejection is required') END;
  SELECT CASE WHEN NOT EXISTS (SELECT 1 FROM quotes q WHERE q.id = NEW.applied_quote_id AND q.status = 'pending')
    THEN RAISE(ABORT, 'Quote proposal must create a pending quote') END;
  SELECT CASE WHEN NOT EXISTS (SELECT 1 FROM quote_editorial_audit_events e WHERE e.action = 'create' AND e.target_type = 'quote' AND e.target_id = CAST(NEW.applied_quote_id AS TEXT))
    THEN RAISE(ABORT, 'Quote proposal creation audit record is missing') END;
END;
