CREATE TABLE quote_proposals (
  id INTEGER PRIMARY KEY AUTOINCREMENT, chain_id TEXT NOT NULL, version INTEGER NOT NULL, previous_proposal_id INTEGER,
  payload TEXT NOT NULL, fingerprint TEXT NOT NULL, proposed_by INTEGER NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, applied_at DATETIME,
  applied_quote_id INTEGER, applied_decision_id INTEGER, applied_by INTEGER, application_id TEXT
);
CREATE INDEX idx_quote_proposals_chain_version ON quote_proposals(chain_id, version);
CREATE TRIGGER quote_proposals_immutable BEFORE UPDATE ON quote_proposals
WHEN OLD.chain_id != NEW.chain_id OR OLD.version != NEW.version OR OLD.previous_proposal_id IS NOT NEW.previous_proposal_id
  OR OLD.payload != NEW.payload OR OLD.fingerprint != NEW.fingerprint OR OLD.proposed_by != NEW.proposed_by
  OR OLD.created_at != NEW.created_at OR (OLD.applied_at IS NOT NULL AND OLD.applied_at IS NOT NEW.applied_at)
  OR (OLD.applied_quote_id IS NOT NULL AND OLD.applied_quote_id IS NOT NEW.applied_quote_id)
  OR (OLD.applied_decision_id IS NOT NULL AND OLD.applied_decision_id IS NOT NEW.applied_decision_id)
  OR (OLD.applied_by IS NOT NULL AND OLD.applied_by IS NOT NEW.applied_by)
  OR (OLD.application_id IS NOT NULL AND OLD.application_id IS NOT NEW.application_id)
  OR (OLD.applied_at IS NULL AND (NEW.applied_at IS NULL OR NEW.applied_quote_id IS NULL OR NEW.applied_decision_id IS NULL OR NEW.applied_by IS NULL OR NEW.application_id IS NULL))
BEGIN SELECT RAISE(ABORT, 'Quote proposals are immutable'); END;
CREATE TRIGGER quote_proposals_no_delete BEFORE DELETE ON quote_proposals
BEGIN SELECT RAISE(ABORT, 'Quote proposals cannot be deleted'); END;
CREATE TRIGGER quote_proposals_version_guard BEFORE INSERT ON quote_proposals
WHEN (NEW.previous_proposal_id IS NULL AND (NEW.version != 1 OR EXISTS (SELECT 1 FROM quote_proposals WHERE chain_id = NEW.chain_id)))
  OR (NEW.previous_proposal_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM quote_proposals previous WHERE previous.id = NEW.previous_proposal_id
      AND previous.chain_id = NEW.chain_id
      AND previous.applied_at IS NULL
      AND NEW.version = previous.version + 1
      AND previous.id = (SELECT latest.id FROM quote_proposals latest WHERE latest.chain_id = NEW.chain_id ORDER BY latest.version DESC, latest.id DESC LIMIT 1)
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
  OR (NEW.decision = 'approved' AND EXISTS (SELECT 1 FROM quote_proposal_decisions d WHERE d.proposal_id = NEW.proposal_id AND d.decision = 'approved' AND d.expires_at > unixepoch()))
  OR (NEW.decision = 'approved' AND (NEW.expires_at IS NULL OR NEW.expires_at <= unixepoch()))
  OR (NEW.decision = 'approved' AND EXISTS (SELECT 1 FROM quote_proposals p WHERE p.id = NEW.proposal_id AND p.proposed_by = NEW.decided_by))
  OR (NEW.decision = 'approved' AND NEW.proposal_id != (SELECT latest.id FROM quote_proposals current JOIN quote_proposals latest ON latest.chain_id = current.chain_id WHERE current.id = NEW.proposal_id ORDER BY latest.version DESC, latest.id DESC LIMIT 1))
  OR (NEW.decision = 'approved' AND (json_extract(NEW.review_checks, '$.witness') IS NOT 1 OR json_extract(NEW.review_checks, '$.text') IS NOT 1
    OR json_extract(NEW.review_checks, '$.context') IS NOT 1 OR json_extract(NEW.review_checks, '$.attribution') IS NOT 1 OR json_extract(NEW.review_checks, '$.translation') IS NOT 1))
BEGIN SELECT RAISE(ABORT, 'Quote proposal decision is no longer valid'); END;
CREATE TRIGGER quote_proposal_decisions_no_update BEFORE UPDATE ON quote_proposal_decisions
BEGIN SELECT RAISE(ABORT, 'Quote proposal decisions are immutable'); END;
CREATE TRIGGER quote_proposal_decisions_no_delete BEFORE DELETE ON quote_proposal_decisions
BEGIN SELECT RAISE(ABORT, 'Quote proposal decisions cannot be deleted'); END;
CREATE TABLE quote_proposal_publication_reviews (
  id INTEGER PRIMARY KEY AUTOINCREMENT, proposal_id INTEGER NOT NULL, quote_id INTEGER NOT NULL UNIQUE,
  fingerprint TEXT NOT NULL, reviewed_by INTEGER NOT NULL, review_checks TEXT NOT NULL,
  reviewed_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX idx_quote_proposal_publication_reviews_quote ON quote_proposal_publication_reviews(quote_id);
CREATE TRIGGER quote_proposal_publication_reviews_guard BEFORE INSERT ON quote_proposal_publication_reviews
WHEN NOT EXISTS (SELECT 1 FROM quote_proposals p JOIN quote_proposal_decisions d ON d.id = p.applied_decision_id
  WHERE p.id = NEW.proposal_id AND p.applied_quote_id = NEW.quote_id AND p.fingerprint = NEW.fingerprint
    AND d.fingerprint = p.fingerprint AND d.decided_by != NEW.reviewed_by)
  OR json_extract(NEW.review_checks, '$.witness') IS NOT 1 OR json_extract(NEW.review_checks, '$.text') IS NOT 1
  OR json_extract(NEW.review_checks, '$.context') IS NOT 1 OR json_extract(NEW.review_checks, '$.attribution') IS NOT 1
  OR json_extract(NEW.review_checks, '$.translation') IS NOT 1
BEGIN SELECT RAISE(ABORT, 'Final proposal review is incomplete or not independent'); END;
CREATE TRIGGER quote_proposal_publication_reviews_no_update BEFORE UPDATE ON quote_proposal_publication_reviews
BEGIN SELECT RAISE(ABORT, 'Quote proposal publication reviews are immutable'); END;
CREATE TRIGGER quote_proposal_publication_reviews_no_delete BEFORE DELETE ON quote_proposal_publication_reviews
BEGIN SELECT RAISE(ABORT, 'Quote proposal publication reviews cannot be deleted'); END;
CREATE TRIGGER quote_proposals_apply_guard BEFORE UPDATE OF applied_at ON quote_proposals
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
CREATE TRIGGER quote_proposal_pending_text_guard BEFORE UPDATE OF name, language ON quotes
WHEN OLD.status IN ('pending', 'draft') AND EXISTS (SELECT 1 FROM quote_proposals p WHERE p.applied_quote_id = OLD.id AND p.applied_at IS NOT NULL)
  AND (NEW.name IS NOT OLD.name OR NEW.language IS NOT OLD.language)
BEGIN SELECT RAISE(ABORT, 'Approved quote proposal text is immutable before publication'); END;
CREATE TRIGGER quote_proposal_withdraw_guard BEFORE UPDATE OF status ON quotes
WHEN OLD.status = 'pending' AND NEW.status = 'draft'
  AND EXISTS (SELECT 1 FROM quote_proposals p WHERE p.applied_quote_id = OLD.id AND p.applied_at IS NOT NULL)
BEGIN SELECT RAISE(ABORT, 'An applied quote proposal cannot be withdrawn before publication'); END;
CREATE TRIGGER quote_proposal_pending_attribution_guard BEFORE UPDATE ON quote_attributions
WHEN EXISTS (SELECT 1 FROM quote_proposals p JOIN quotes q ON q.id = p.applied_quote_id
  WHERE p.applied_quote_id = OLD.quote_id AND p.applied_at IS NOT NULL AND q.status IN ('pending', 'draft'))
  AND (OLD.quote_id IS NOT NEW.quote_id OR OLD.author_id IS NOT NEW.author_id OR OLD.reference_id IS NOT NEW.reference_id
    OR OLD.is_primary IS NOT NEW.is_primary OR OLD.notes IS NOT NEW.notes)
BEGIN SELECT RAISE(ABORT, 'Approved quote proposal attribution is immutable while pending'); END;
CREATE TRIGGER quote_proposal_pending_attribution_insert_guard BEFORE INSERT ON quote_attributions
WHEN EXISTS (SELECT 1 FROM quote_proposals p JOIN quotes q ON q.id = p.applied_quote_id
  WHERE p.applied_quote_id = NEW.quote_id AND p.applied_at IS NOT NULL AND q.status IN ('pending', 'draft'))
BEGIN SELECT RAISE(ABORT, 'Approved quote proposal attribution is immutable while pending'); END;
CREATE TRIGGER quote_proposal_pending_attribution_delete_guard BEFORE DELETE ON quote_attributions
WHEN EXISTS (SELECT 1 FROM quote_proposals p JOIN quotes q ON q.id = p.applied_quote_id
  WHERE p.applied_quote_id = OLD.quote_id AND p.applied_at IS NOT NULL AND q.status IN ('pending', 'draft'))
BEGIN SELECT RAISE(ABORT, 'Approved quote proposal attribution is immutable while pending'); END;
CREATE TRIGGER quote_proposal_pending_source_guard BEFORE UPDATE ON quote_sources
WHEN EXISTS (SELECT 1 FROM quote_proposals p JOIN quotes q ON q.id = p.applied_quote_id
  WHERE p.applied_quote_id = OLD.quote_id AND p.applied_at IS NOT NULL AND q.status IN ('pending', 'draft'))
  AND (OLD.quote_id IS NOT NEW.quote_id OR OLD.attribution_id IS NOT NEW.attribution_id OR OLD.occurrence_id IS NOT NEW.occurrence_id
    OR OLD.source_type IS NOT NEW.source_type OR OLD.source_medium IS NOT NEW.source_medium OR OLD.source_url IS NOT NEW.source_url
    OR OLD.label IS NOT NEW.label OR OLD.translator_name IS NOT NEW.translator_name OR OLD.notes IS NOT NEW.notes
    OR OLD.is_primary IS NOT NEW.is_primary)
BEGIN SELECT RAISE(ABORT, 'Approved quote proposal source is immutable while pending'); END;
CREATE TRIGGER quote_proposal_pending_source_insert_guard BEFORE INSERT ON quote_sources
WHEN EXISTS (SELECT 1 FROM quote_proposals p JOIN quotes q ON q.id = p.applied_quote_id
  WHERE p.applied_quote_id = NEW.quote_id AND p.applied_at IS NOT NULL AND q.status IN ('pending', 'draft'))
BEGIN SELECT RAISE(ABORT, 'Approved quote proposal source is immutable while pending'); END;
CREATE TRIGGER quote_proposal_pending_source_delete_guard BEFORE DELETE ON quote_sources
WHEN EXISTS (SELECT 1 FROM quote_proposals p JOIN quotes q ON q.id = p.applied_quote_id
  WHERE p.applied_quote_id = OLD.quote_id AND p.applied_at IS NOT NULL AND q.status IN ('pending', 'draft'))
BEGIN SELECT RAISE(ABORT, 'Approved quote proposal source is immutable while pending'); END;
CREATE TRIGGER quote_proposal_pending_source_locator_guard BEFORE UPDATE OF locator_type, locator_value ON quote_sources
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
CREATE TRIGGER quote_proposal_pending_occurrence_update_guard BEFORE UPDATE ON quote_occurrences
WHEN EXISTS (SELECT 1 FROM quote_proposals p JOIN quotes q ON q.id = p.applied_quote_id
  WHERE p.applied_quote_id = OLD.quote_id AND p.applied_at IS NOT NULL AND q.status IN ('pending', 'draft'))
BEGIN SELECT RAISE(ABORT, 'Approved quote proposal context is immutable before publication'); END;
CREATE TRIGGER quote_proposal_pending_occurrence_insert_guard BEFORE INSERT ON quote_occurrences
WHEN EXISTS (SELECT 1 FROM quote_proposals p JOIN quotes q ON q.id = p.applied_quote_id
  WHERE p.applied_quote_id = NEW.quote_id AND p.applied_at IS NOT NULL AND q.status IN ('pending', 'draft'))
BEGIN SELECT RAISE(ABORT, 'Approved quote proposal context is immutable before publication'); END;
CREATE TRIGGER quote_proposal_pending_occurrence_delete_guard BEFORE DELETE ON quote_occurrences
WHEN EXISTS (SELECT 1 FROM quote_proposals p JOIN quotes q ON q.id = p.applied_quote_id
  WHERE p.applied_quote_id = OLD.quote_id AND p.applied_at IS NOT NULL AND q.status IN ('pending', 'draft'))
BEGIN SELECT RAISE(ABORT, 'Approved quote proposal context is immutable before publication'); END;
CREATE TRIGGER quote_proposal_publication_guard BEFORE UPDATE OF status ON quotes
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
