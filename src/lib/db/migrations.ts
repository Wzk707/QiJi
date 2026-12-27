export interface SqlMigration {
  version: number;
  name: string;
  sql: string;
}

export const SQLITE_MIGRATIONS: readonly SqlMigration[] = [
  {
    version: 1,
    name: "001_enterprise_initial_schema",
    sql: `
      CREATE TABLE IF NOT EXISTS schema_migrations (
        version INTEGER PRIMARY KEY,
        name TEXT NOT NULL,
        applied_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS items (
        id TEXT PRIMARY KEY,
        type TEXT NOT NULL CHECK (type IN ('lost', 'found')),
        title TEXT NOT NULL,
        category TEXT NOT NULL,
        location TEXT NOT NULL,
        campus_place_id TEXT,
        location_detail TEXT,
        color TEXT NOT NULL DEFAULT '',
        tags_json TEXT NOT NULL DEFAULT '[]',
        description TEXT NOT NULL,
        image_url TEXT,
        status TEXT NOT NULL CHECK (status IN ('open', 'verifying', 'claimed', 'resolved')),
        is_demo INTEGER NOT NULL DEFAULT 0 CHECK (is_demo IN (0, 1)),
        can_verify INTEGER NOT NULL DEFAULT 0 CHECK (can_verify IN (0, 1)),
        occurred_at TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        owner_id TEXT,
        secret_hint TEXT,
        private_place TEXT,
        private_time TEXT,
        contact_info TEXT,
        has_reported_time INTEGER,
        first_matched_at TEXT,
        embedding_json TEXT,
        embedding_model TEXT,
        embedding_dim INTEGER,
        embedding_updated_at TEXT
      );
      CREATE INDEX IF NOT EXISTS idx_items_type_status_created ON items(type, status, created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_items_place ON items(campus_place_id);
      CREATE INDEX IF NOT EXISTS idx_items_owner ON items(owner_id);

      CREATE TABLE IF NOT EXISTS claims (
        id TEXT PRIMARY KEY,
        item_id TEXT NOT NULL REFERENCES items(id) ON DELETE CASCADE,
        claimant_name TEXT NOT NULL,
        passed INTEGER NOT NULL DEFAULT 0 CHECK (passed IN (0, 1)),
        status TEXT NOT NULL CHECK (status IN ('pending', 'approved', 'rejected')),
        method TEXT CHECK (method IS NULL OR method IN ('automatic', 'manual')),
        evidence TEXT,
        applicant_id TEXT,
        finder_id TEXT,
        failures INTEGER NOT NULL DEFAULT 0,
        score INTEGER,
        round_json TEXT,
        note TEXT,
        claimant_confirmed INTEGER NOT NULL DEFAULT 0 CHECK (claimant_confirmed IN (0, 1)),
        finder_confirmed INTEGER NOT NULL DEFAULT 0 CHECK (finder_confirmed IN (0, 1)),
        resolved_at TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_claims_item ON claims(item_id, status);
      CREATE INDEX IF NOT EXISTS idx_claims_applicant ON claims(applicant_id);
      CREATE INDEX IF NOT EXISTS idx_claims_finder ON claims(finder_id);

      CREATE TABLE IF NOT EXISTS point_ledger (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        actor_id TEXT NOT NULL,
        claim_id TEXT NOT NULL REFERENCES claims(id) ON DELETE CASCADE,
        item_id TEXT NOT NULL REFERENCES items(id) ON DELETE CASCADE,
        delta INTEGER NOT NULL CHECK (delta > 0),
        reason TEXT NOT NULL,
        created_at TEXT NOT NULL,
        UNIQUE(claim_id, reason)
      );
      CREATE INDEX IF NOT EXISTS idx_point_ledger_actor ON point_ledger(actor_id);

      CREATE TABLE IF NOT EXISTS agent_tasks (
        id TEXT PRIMARY KEY,
        session_id TEXT,
        intent TEXT NOT NULL DEFAULT 'lost' CHECK (intent IN ('lost', 'found')),
        details_json TEXT NOT NULL,
        clues_json TEXT NOT NULL,
        embedding_json TEXT,
        initial_json TEXT NOT NULL DEFAULT '[]',
        updates_json TEXT NOT NULL DEFAULT '[]',
        seq INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_agent_tasks_session ON agent_tasks(session_id);

      CREATE TABLE IF NOT EXISTS agent_photo_drafts (
        id TEXT NOT NULL,
        session_id TEXT NOT NULL,
        embedding_json TEXT NOT NULL,
        expires_at INTEGER NOT NULL,
        PRIMARY KEY (id, session_id)
      );
      CREATE INDEX IF NOT EXISTS idx_agent_photo_expires ON agent_photo_drafts(expires_at);

      CREATE TABLE IF NOT EXISTS claim_notices (
        id TEXT PRIMARY KEY,
        recipient TEXT NOT NULL,
        item_id TEXT NOT NULL,
        title TEXT NOT NULL,
        text TEXT NOT NULL,
        created_at TEXT NOT NULL,
        seq INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_claim_notices_recipient ON claim_notices(recipient, seq DESC);

      CREATE TABLE IF NOT EXISTS idempotency_keys (
        scope TEXT NOT NULL,
        key_hash TEXT NOT NULL,
        payload_hash TEXT NOT NULL,
        status_code INTEGER NOT NULL,
        response_json TEXT NOT NULL,
        created_at TEXT NOT NULL,
        expires_at INTEGER NOT NULL,
        PRIMARY KEY (scope, key_hash)
      );
      CREATE INDEX IF NOT EXISTS idx_idempotency_expires ON idempotency_keys(expires_at);

      CREATE TABLE IF NOT EXISTS background_jobs (
        id TEXT PRIMARY KEY,
        kind TEXT NOT NULL,
        dedupe_key TEXT,
        payload_json TEXT NOT NULL,
        status TEXT NOT NULL CHECK (status IN ('pending', 'running', 'completed', 'failed')),
        attempts INTEGER NOT NULL DEFAULT 0,
        max_attempts INTEGER NOT NULL DEFAULT 3,
        last_error TEXT,
        run_after INTEGER NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_jobs_status_run_after ON background_jobs(status, run_after);
      CREATE UNIQUE INDEX IF NOT EXISTS idx_jobs_active_dedupe
        ON background_jobs(kind, dedupe_key)
        WHERE dedupe_key IS NOT NULL AND status IN ('pending', 'running');

      CREATE TABLE IF NOT EXISTS audit_logs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        request_id TEXT NOT NULL,
        actor_id TEXT NOT NULL,
        actor_role TEXT NOT NULL,
        action TEXT NOT NULL,
        resource_type TEXT NOT NULL,
        resource_id TEXT NOT NULL,
        outcome TEXT NOT NULL CHECK (outcome IN ('success', 'denied', 'failed')),
        metadata_json TEXT NOT NULL DEFAULT '{}',
        created_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_audit_logs_created ON audit_logs(created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_audit_logs_resource ON audit_logs(resource_type, resource_id);
    `,
  },
  {
    version: 2,
    name: "002_job_worker_lease",
    sql: `
      ALTER TABLE background_jobs ADD COLUMN worker_pid INTEGER;
      ALTER TABLE background_jobs ADD COLUMN worker_id TEXT;
      ALTER TABLE background_jobs ADD COLUMN lease_until INTEGER;
      CREATE INDEX IF NOT EXISTS idx_jobs_running_lease ON background_jobs(status, lease_until);
    `,
  },
  {
    version: 3,
    name: "003_fencing_tokens",
    sql: `
      ALTER TABLE idempotency_keys ADD COLUMN owner_token TEXT;
      ALTER TABLE background_jobs ADD COLUMN claim_token TEXT;
    `,
  },
  {
    version: 4,
    name: "004_claim_manual_review",
    sql: "ALTER TABLE claims ADD COLUMN review_json TEXT;",
  },
  {
    version: 5,
    name: "005_bikes_and_parking_violations",
    sql: `
      CREATE TABLE IF NOT EXISTS bikes (
        id TEXT PRIMARY KEY,
        owner_id TEXT NOT NULL,
        brand TEXT NOT NULL,
        vehicle_type TEXT NOT NULL,
        color TEXT NOT NULL,
        image_url TEXT,
        frame_number TEXT NOT NULL,
        parking_zone_id TEXT,
        parking_zone_label TEXT,
        messages_json TEXT NOT NULL DEFAULT '[]',
        created_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_bikes_owner ON bikes(owner_id);

      CREATE TABLE IF NOT EXISTS parking_violations (
        id TEXT PRIMARY KEY,
        reporter_id TEXT NOT NULL,
        campus_place_id TEXT,
        location_label TEXT NOT NULL,
        violation_type TEXT NOT NULL,
        description TEXT,
        image_url TEXT,
        status TEXT NOT NULL CHECK (status IN ('pending', 'resolved')),
        created_at TEXT NOT NULL,
        resolved_at TEXT
      );
      CREATE INDEX IF NOT EXISTS idx_violations_status_created ON parking_violations(status, created_at DESC);
    `,
  },
  {
    version: 6,
    name: "006_shared_bikes_and_borrows",
    sql: `
      CREATE TABLE IF NOT EXISTS shared_bikes (
        id TEXT PRIMARY KEY,
        code TEXT NOT NULL,
        label TEXT NOT NULL,
        vehicle_type TEXT NOT NULL CHECK (vehicle_type IN ('自行车', '电动车')),
        color TEXT NOT NULL,
        parking_zone_id TEXT NOT NULL,
        parking_zone_label TEXT NOT NULL,
        status TEXT NOT NULL CHECK (status IN ('available', 'borrowed', 'maintenance')),
        current_borrower_id TEXT,
        borrowed_at TEXT
      );
      CREATE INDEX IF NOT EXISTS idx_shared_bikes_zone ON shared_bikes(parking_zone_id, status);

      CREATE TABLE IF NOT EXISTS borrow_records (
        id TEXT PRIMARY KEY,
        bike_id TEXT NOT NULL,
        bike_code TEXT NOT NULL,
        bike_label TEXT NOT NULL,
        vehicle_type TEXT NOT NULL,
        borrower_id TEXT NOT NULL,
        from_zone_id TEXT NOT NULL,
        from_zone_label TEXT NOT NULL,
        to_zone_id TEXT,
        to_zone_label TEXT,
        borrowed_at TEXT NOT NULL,
        returned_at TEXT,
        status TEXT NOT NULL CHECK (status IN ('active', 'returned'))
      );
      CREATE INDEX IF NOT EXISTS idx_borrow_records_borrower ON borrow_records(borrower_id, borrowed_at DESC);
    `,
  },
  {
    version: 7,
    name: "007_governance_closed_loop",
    sql: `
      CREATE TABLE IF NOT EXISTS parking_violations_v7 (
        id TEXT PRIMARY KEY,
        reporter_id TEXT NOT NULL,
        campus_place_id TEXT,
        location_label TEXT NOT NULL,
        violation_type TEXT NOT NULL,
        description TEXT,
        image_url TEXT,
        status TEXT NOT NULL CHECK (status IN ('pending', 'notified', 'resolved')),
        linked_bike_id TEXT,
        notified_at TEXT,
        resolution_note TEXT,
        created_at TEXT NOT NULL,
        resolved_at TEXT
      );
      INSERT INTO parking_violations_v7 (
        id, reporter_id, campus_place_id, location_label, violation_type, description, image_url, status, created_at, resolved_at
      )
      SELECT id, reporter_id, campus_place_id, location_label, violation_type, description, image_url, status, created_at, resolved_at
      FROM parking_violations;
      DROP TABLE parking_violations;
      ALTER TABLE parking_violations_v7 RENAME TO parking_violations;
      CREATE INDEX IF NOT EXISTS idx_violations_status_created ON parking_violations(status, created_at DESC);

      CREATE TABLE IF NOT EXISTS zombie_bikes (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        campus_place_id TEXT,
        location_label TEXT NOT NULL,
        description TEXT,
        image_url TEXT,
        stage TEXT NOT NULL CHECK (stage IN ('reported', 'public_notice', 'impounded', 'cleared')),
        notice_until TEXT,
        reporter_id TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_zombie_bikes_stage ON zombie_bikes(stage, updated_at DESC);
    `,
  },
  {
    version: 8,
    name: "008_hash_legacy_session_actors",
    sql: "SELECT 1;",
  },
  {
    version: 9,
    name: "009_violation_evidence",
    sql: "ALTER TABLE parking_violations ADD COLUMN evidence_json TEXT;",
  },
  {
    version: 10,
    name: "010_batch_relocations",
    sql: "CREATE TABLE relocations (id TEXT PRIMARY KEY, moved_at TEXT NOT NULL, payload TEXT NOT NULL);",
  },
  {
    version: 11,
    name: "011_relocation_revisions",
    sql: "ALTER TABLE relocations ADD COLUMN revision TEXT NOT NULL DEFAULT ''; ALTER TABLE bikes ADD COLUMN scene_vector TEXT;",
  },
  {
    version: 12,
    name: "012_early_transfer_record",
    sql: "ALTER TABLE zombie_bikes ADD COLUMN early_transfer_json TEXT;",
  },
];
