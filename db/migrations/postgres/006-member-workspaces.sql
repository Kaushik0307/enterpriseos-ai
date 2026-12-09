CREATE SCHEMA enterpriseos_identity;
REVOKE ALL ON SCHEMA enterpriseos_identity FROM PUBLIC;
CREATE TABLE enterpriseos_identity.members (
  subject UUID NOT NULL,
  organization VARCHAR(24) NOT NULL REFERENCES enterpriseos_Organizations(code),
  display_name VARCHAR(254) NOT NULL,
  roles VARCHAR(200) NOT NULL,
  owner BOOLEAN NOT NULL DEFAULT FALSE,
  PRIMARY KEY (subject, organization)
);
CREATE INDEX enterpriseos_members_organization ON enterpriseos_identity.members (organization);
CREATE TABLE enterpriseos_identity.sessions (
  token_hash VARCHAR(64) PRIMARY KEY,
  subject UUID NOT NULL,
  organization VARCHAR(24) NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  FOREIGN KEY (subject, organization) REFERENCES enterpriseos_identity.members(subject, organization) ON DELETE CASCADE
);
CREATE INDEX enterpriseos_member_sessions_expiry ON enterpriseos_identity.sessions (expires_at);
CREATE INDEX enterpriseos_member_sessions_member ON enterpriseos_identity.sessions (subject, organization);
CREATE TABLE enterpriseos_identity.invites (
  token_hash VARCHAR(64) PRIMARY KEY,
  recipient_hash VARCHAR(64) NOT NULL,
  organization VARCHAR(24) NOT NULL REFERENCES enterpriseos_Organizations(code),
  created_by UUID NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  FOREIGN KEY (created_by, organization) REFERENCES enterpriseos_identity.members(subject, organization) ON DELETE CASCADE
);
CREATE INDEX enterpriseos_member_invites_expiry ON enterpriseos_identity.invites (organization, expires_at);
CREATE INDEX enterpriseos_member_invites_creator ON enterpriseos_identity.invites (created_by, organization);
