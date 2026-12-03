import * as SQLite from "expo-sqlite";

const DATABASE_NAME = "edutrack-mobile.db";
const SCHEMA_VERSION = 1;

let databasePromise: Promise<SQLite.SQLiteDatabase> | null = null;

async function migrate(database: SQLite.SQLiteDatabase) {
  const current = await database.getFirstAsync<{ user_version: number }>("PRAGMA user_version");
  const version = current?.user_version ?? 0;

  if (version < 1) {
    await database.withExclusiveTransactionAsync(async (transaction) => {
      await transaction.execAsync(`
        CREATE TABLE IF NOT EXISTS account_partitions (
          account_id TEXT NOT NULL,
          school_id TEXT NOT NULL DEFAULT '',
          created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
          last_used_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
          PRIMARY KEY (account_id, school_id)
        );

        CREATE TABLE IF NOT EXISTS cached_records (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          account_id TEXT NOT NULL,
          school_id TEXT NOT NULL DEFAULT '',
          resource TEXT NOT NULL,
          record_key TEXT NOT NULL,
          payload_json TEXT NOT NULL,
          fetched_at TEXT NOT NULL,
          expires_at TEXT,
          UNIQUE (account_id, school_id, resource, record_key),
          FOREIGN KEY (account_id, school_id)
            REFERENCES account_partitions(account_id, school_id)
            ON DELETE CASCADE
        );

        CREATE INDEX IF NOT EXISTS idx_cached_records_partition
          ON cached_records(account_id, school_id, resource, expires_at);

        CREATE TABLE IF NOT EXISTS sync_outbox (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          operation_id TEXT NOT NULL UNIQUE,
          account_id TEXT NOT NULL,
          school_id TEXT NOT NULL DEFAULT '',
          feature TEXT NOT NULL,
          operation TEXT NOT NULL,
          payload_json TEXT NOT NULL,
          status TEXT NOT NULL DEFAULT 'pending'
            CHECK (status IN ('pending', 'syncing', 'synced', 'conflict', 'failed')),
          attempts INTEGER NOT NULL DEFAULT 0,
          created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
          updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
          last_error TEXT,
          FOREIGN KEY (account_id, school_id)
            REFERENCES account_partitions(account_id, school_id)
            ON DELETE CASCADE
        );

        CREATE INDEX IF NOT EXISTS idx_outbox_pending
          ON sync_outbox(account_id, school_id, status, created_at);

        PRAGMA user_version = 1;
      `);
    });
  }
}

export async function getDatabase(): Promise<SQLite.SQLiteDatabase> {
  if (!databasePromise) {
    databasePromise = (async () => {
      const database = await SQLite.openDatabaseAsync(DATABASE_NAME);
      await database.execAsync("PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;");
      await migrate(database);
      return database;
    })().catch((error) => {
      databasePromise = null;
      throw error;
    });
  }
  return databasePromise;
}

export const DATABASE_SCHEMA_VERSION = SCHEMA_VERSION;
