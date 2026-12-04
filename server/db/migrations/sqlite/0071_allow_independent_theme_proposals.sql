DROP TRIGGER IF EXISTS theme_proposals_version_guard;
CREATE TRIGGER theme_proposals_version_guard
BEFORE INSERT ON theme_proposals
WHEN (NEW.supersedes_id IS NULL AND EXISTS (
  SELECT 1 FROM theme_proposals p WHERE p.operation = NEW.operation
    AND ((NEW.theme_id IS NULL AND p.theme_id IS NULL AND p.slug = NEW.slug) OR p.theme_id = NEW.theme_id)
    AND p.status IN ('pending', 'approved') AND p.expires_at > unixepoch()
)) OR (NEW.supersedes_id IS NOT NULL AND NOT EXISTS (
  SELECT 1 FROM theme_proposals previous WHERE previous.id = NEW.supersedes_id
    AND previous.operation = NEW.operation AND previous.theme_id IS NEW.theme_id AND previous.slug = NEW.slug
    AND (
      (previous.status IN ('pending', 'approved') AND previous.expires_at > unixepoch()
        AND previous.id = (SELECT latest.id FROM theme_proposals latest
          WHERE latest.operation = NEW.operation
            AND ((NEW.theme_id IS NULL AND latest.theme_id IS NULL AND latest.slug = NEW.slug) OR latest.theme_id = NEW.theme_id)
            AND latest.status IN ('pending', 'approved') AND latest.expires_at > unixepoch()
          ORDER BY latest.id DESC LIMIT 1))
      OR ((previous.status IN ('rejected', 'expired', 'revoked', 'conflicted', 'applied', 'failed')
          OR (previous.status IN ('pending', 'approved') AND previous.expires_at <= unixepoch()))
        AND NOT EXISTS (SELECT 1 FROM theme_proposals active
          WHERE active.operation = NEW.operation
            AND ((NEW.theme_id IS NULL AND active.theme_id IS NULL AND active.slug = NEW.slug) OR active.theme_id = NEW.theme_id)
            AND active.status IN ('pending', 'approved') AND active.expires_at > unixepoch()))
    )
))
BEGIN SELECT RAISE(ABORT, 'Theme proposal supersedes link is not current'); END;
