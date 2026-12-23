CREATE TABLE users (
    id UUID PRIMARY KEY,
    email VARCHAR(255) NOT NULL UNIQUE,
    full_name VARCHAR(150) NOT NULL,
    password_hash TEXT NOT NULL,
    role VARCHAR(20) NOT NULL CHECK (role IN ('owner', 'security_admin')),
    is_suspended BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE sessions (
    id UUID PRIMARY KEY,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    token_hash CHAR(64) NOT NULL UNIQUE,
    csrf_token VARCHAR(64) NOT NULL,
    ip_masked VARCHAR(45) NOT NULL,
    user_agent TEXT NOT NULL,
    expires_at TIMESTAMPTZ NOT NULL,
    revoked_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_sessions_user_created ON sessions(user_id, created_at DESC);

CREATE TABLE documents (
    id UUID PRIMARY KEY,
    owner_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    title VARCHAR(200) NOT NULL,
    doc_type VARCHAR(20) NOT NULL CHECK (doc_type IN ('ektp_flat', 'ektp_selfie', 'general')),
    storage_mode VARCHAR(20) NOT NULL CHECK (storage_mode IN ('vault', 'zero_retention')),
    original_mime VARCHAR(50) NOT NULL,
    original_size_bytes BIGINT NOT NULL CHECK (original_size_bytes >= 0),
    width_px INT NOT NULL CHECK (width_px >= 0),
    height_px INT NOT NULL CHECK (height_px >= 0),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    deleted_at TIMESTAMPTZ
);

CREATE INDEX idx_documents_owner_created ON documents(owner_id, created_at DESC);

CREATE TABLE document_vaults (
    document_id UUID PRIMARY KEY REFERENCES documents(id) ON DELETE CASCADE,
    encrypted_blob_path TEXT NOT NULL,
    wrapped_dek BYTEA NOT NULL,
    dek_nonce BYTEA NOT NULL,
    content_nonce BYTEA NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE distributions (
    id UUID PRIMARY KEY,
    owner_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    document_id UUID REFERENCES documents(id) ON DELETE SET NULL,
    mode VARCHAR(20) NOT NULL CHECK (mode IN ('controlled_link', 'protected_export')),
    tracking_id VARCHAR(20) NOT NULL,
    recipient_name VARCHAR(150) NOT NULL,
    purpose VARCHAR(200) NOT NULL,
    context_mode VARCHAR(20) NOT NULL CHECK (context_mode IN ('formal', 'full_protection')),
    output_format VARCHAR(20) NOT NULL CHECK (output_format IN ('image_jpeg', 'pdf_single', 'pdf_merged', 'live_stream')),
    sha256_hash CHAR(64),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX idx_distributions_tracking_id ON distributions(tracking_id);
CREATE INDEX idx_distributions_sha256_hash ON distributions(sha256_hash) WHERE sha256_hash IS NOT NULL;
CREATE INDEX idx_distributions_owner_created ON distributions(owner_id, created_at DESC);
CREATE INDEX idx_distributions_created_at ON distributions(created_at DESC);

CREATE TABLE share_links (
    distribution_id UUID PRIMARY KEY REFERENCES distributions(id) ON DELETE CASCADE,
    share_token_hash CHAR(64) NOT NULL,
    encrypted_share_token BYTEA NOT NULL,
    token_nonce BYTEA NOT NULL,
    pin_hash TEXT,
    max_views INT NOT NULL CHECK (max_views > 0),
    views_used INT NOT NULL DEFAULT 0 CHECK (views_used >= 0),
    max_pin_attempts INT NOT NULL DEFAULT 3 CHECK (max_pin_attempts > 0),
    failed_pin_attempts INT NOT NULL DEFAULT 0 CHECK (failed_pin_attempts >= 0),
    expires_at TIMESTAMPTZ NOT NULL,
    revoked_at TIMESTAMPTZ
);

CREATE UNIQUE INDEX idx_share_links_token_hash ON share_links(share_token_hash);

CREATE TABLE distribution_redactions (
    id UUID PRIMARY KEY,
    distribution_id UUID NOT NULL REFERENCES distributions(id) ON DELETE CASCADE,
    field_label VARCHAR(60) NOT NULL,
    norm_x NUMERIC(6,5) NOT NULL CHECK (norm_x >= 0 AND norm_x <= 1),
    norm_y NUMERIC(6,5) NOT NULL CHECK (norm_y >= 0 AND norm_y <= 1),
    norm_w NUMERIC(6,5) NOT NULL CHECK (norm_w > 0 AND norm_w <= 1),
    norm_h NUMERIC(6,5) NOT NULL CHECK (norm_h > 0 AND norm_h <= 1)
);

CREATE INDEX idx_redactions_distribution ON distribution_redactions(distribution_id);

CREATE TABLE distribution_stripped_exifs (
    id UUID PRIMARY KEY,
    distribution_id UUID NOT NULL REFERENCES distributions(id) ON DELETE CASCADE,
    tag_category VARCHAR(60) NOT NULL
);

CREATE INDEX idx_stripped_exifs_distribution ON distribution_stripped_exifs(distribution_id);

CREATE TABLE access_logs (
    id UUID PRIMARY KEY,
    distribution_id UUID NOT NULL REFERENCES distributions(id) ON DELETE CASCADE,
    event_type VARCHAR(30) NOT NULL CHECK (event_type IN ('created', 'unlocked', 'pin_failed', 'auto_locked', 'revoked', 'blocked')),
    device_label VARCHAR(60) NOT NULL,
    ip_masked VARCHAR(45) NOT NULL,
    user_agent TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_access_logs_dist_created ON access_logs(distribution_id, created_at DESC);

CREATE TABLE security_audit_logs (
    id UUID PRIMARY KEY,
    actor_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
    actor_role VARCHAR(20) NOT NULL CHECK (actor_role IN ('owner', 'security_admin', 'guest')),
    action VARCHAR(50) NOT NULL,
    target_type VARCHAR(30) NOT NULL,
    target_id VARCHAR(64) NOT NULL,
    severity VARCHAR(20) NOT NULL CHECK (severity IN ('info', 'warning', 'critical', 'blocked')),
    summary_text VARCHAR(220) NOT NULL,
    ip_masked VARCHAR(45) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_security_audit_created ON security_audit_logs(created_at DESC, severity);
