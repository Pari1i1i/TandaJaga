ALTER TABLE document_vaults
    ADD COLUMN IF NOT EXISTS encrypted_blob BYTEA;

