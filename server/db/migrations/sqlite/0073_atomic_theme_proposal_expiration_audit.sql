ALTER TABLE theme_proposals ADD COLUMN expiration_actor_user_id INTEGER;
ALTER TABLE theme_proposals ADD COLUMN expiration_api_key_id INTEGER;
ALTER TABLE theme_proposals ADD COLUMN expiration_request_id TEXT;

DROP TRIGGER theme_proposals_immutable;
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
  OR (OLD.expiration_actor_user_id IS NOT NULL AND OLD.expiration_actor_user_id IS NOT NEW.expiration_actor_user_id)
  OR (OLD.expiration_api_key_id IS NOT NULL AND OLD.expiration_api_key_id IS NOT NEW.expiration_api_key_id)
  OR (OLD.expiration_request_id IS NOT NULL AND OLD.expiration_request_id IS NOT NEW.expiration_request_id)
BEGIN SELECT RAISE(ABORT, 'Theme proposals are immutable'); END;

CREATE TRIGGER theme_proposals_expiration_audit
AFTER UPDATE OF status ON theme_proposals
WHEN OLD.status IN ('pending', 'approved') AND NEW.status = 'expired' AND NEW.expiration_request_id IS NOT NULL
BEGIN
  INSERT INTO theme_proposal_audit
    (proposal_id, action, outcome, digest, actor_user_id, api_key_id, request_id, application_id, reason, occurred_at)
  VALUES (NEW.id, 'expiration', 'expired', NEW.digest, NEW.expiration_actor_user_id,
    NEW.expiration_api_key_id, NEW.expiration_request_id, NULL, NEW.failure_reason, unixepoch());
END;
