import { getDatabase } from "./client";

export type AccountPartition = {
  accountId: string;
  schoolId?: string | null;
};

export type CachedRecord<T> = {
  key: string;
  value: T;
  fetchedAt: string;
  expiresAt: string | null;
  isStale: boolean;
};

export type OutboxItem = {
  operationId: string;
  accountId: string;
  schoolId: string;
  feature: string;
  operation: string;
  payload: unknown;
  status: "pending" | "syncing" | "synced" | "conflict" | "failed";
  attempts: number;
  createdAt: string;
  lastError: string | null;
};

function partitionValues(partition: AccountPartition) {
  return [partition.accountId, partition.schoolId ?? ""] as const;
}

async function ensurePartition(partition: AccountPartition) {
  if (!partition.accountId) throw new Error("An authenticated account is required for offline storage.");
  const database = await getDatabase();
  const [accountId, schoolId] = partitionValues(partition);
  await database.runAsync(
    `INSERT INTO account_partitions (account_id, school_id, last_used_at)
     VALUES (?, ?, CURRENT_TIMESTAMP)
     ON CONFLICT(account_id, school_id)
     DO UPDATE SET last_used_at = CURRENT_TIMESTAMP`,
    accountId,
    schoolId,
  );
}

export const offlineRepository = {
  async putCache<T>(
    partition: AccountPartition,
    resource: string,
    key: string,
    value: T,
    ttlMs: number | null = 15 * 60 * 1000,
  ) {
    await ensurePartition(partition);
    const database = await getDatabase();
    const now = new Date();
    const expiresAt = ttlMs === null ? null : new Date(now.getTime() + ttlMs).toISOString();
    const [accountId, schoolId] = partitionValues(partition);

    await database.runAsync(
      `INSERT INTO cached_records
        (account_id, school_id, resource, record_key, payload_json, fetched_at, expires_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(account_id, school_id, resource, record_key)
       DO UPDATE SET payload_json = excluded.payload_json,
         fetched_at = excluded.fetched_at, expires_at = excluded.expires_at`,
      accountId,
      schoolId,
      resource,
      key,
      JSON.stringify(value),
      now.toISOString(),
      expiresAt,
    );
  },

  async deleteCache(
    partition: AccountPartition,
    resource: string,
    key: string,
  ) {
    await ensurePartition(partition);
    const database = await getDatabase();
    const [accountId, schoolId] = partitionValues(partition);
    const result = await database.runAsync(
      `DELETE FROM cached_records
       WHERE account_id = ? AND school_id = ? AND resource = ? AND record_key = ?`,
      accountId,
      schoolId,
      resource,
      key,
    );
    return result.changes > 0;
  },

  async getCache<T>(
    partition: AccountPartition,
    resource: string,
    key: string,
    options: { allowStale?: boolean } = {},
  ): Promise<CachedRecord<T> | null> {
    await ensurePartition(partition);
    const database = await getDatabase();
    const [accountId, schoolId] = partitionValues(partition);
    const row = await database.getFirstAsync<{
      payload_json: string;
      fetched_at: string;
      expires_at: string | null;
    }>(
      `SELECT payload_json, fetched_at, expires_at FROM cached_records
       WHERE account_id = ? AND school_id = ? AND resource = ? AND record_key = ?`,
      accountId,
      schoolId,
      resource,
      key,
    );

    if (!row) return null;
    const isStale = Boolean(row.expires_at && new Date(row.expires_at).getTime() <= Date.now());
    if (isStale && !options.allowStale) return null;

    try {
      return {
        key,
        value: JSON.parse(row.payload_json) as T,
        fetchedAt: row.fetched_at,
        expiresAt: row.expires_at,
        isStale,
      };
    } catch {
      await database.runAsync(
        `DELETE FROM cached_records WHERE account_id = ? AND school_id = ?
         AND resource = ? AND record_key = ?`,
        accountId,
        schoolId,
        resource,
        key,
      );
      return null;
    }
  },

  async enqueueAttendanceRegister(
    partition: AccountPartition,
    operation: string,
    payload: unknown,
  ): Promise<string> {
    if (!["save-class-register", "update-register-draft"].includes(operation)) {
      throw new Error("This attendance action cannot be queued for offline execution.");
    }

    await ensurePartition(partition);
    const database = await getDatabase();
    const operationId = `op_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 12)}`;
    const [accountId, schoolId] = partitionValues(partition);

    await database.runAsync(
      `INSERT INTO sync_outbox
        (operation_id, account_id, school_id, feature, operation, payload_json)
       VALUES (?, ?, ?, 'attendance-register', ?, ?)`,
      operationId,
      accountId,
      schoolId,
      operation,
      JSON.stringify(payload),
    );
    return operationId;
  },

  async listPendingOperations(partition: AccountPartition): Promise<OutboxItem[]> {
    await ensurePartition(partition);
    const database = await getDatabase();
    const [accountId, schoolId] = partitionValues(partition);
    const rows = await database.getAllAsync<{
      operation_id: string;
      account_id: string;
      school_id: string;
      feature: string;
      operation: string;
      payload_json: string;
      status: OutboxItem["status"];
      attempts: number;
      created_at: string;
      last_error: string | null;
    }>(
      `SELECT * FROM sync_outbox
       WHERE account_id = ? AND school_id = ?
       AND status IN ('pending', 'failed', 'syncing', 'conflict')
       ORDER BY created_at ASC`,
      accountId,
      schoolId,
    );

    return rows.map((row) => ({
      operationId: row.operation_id,
      accountId: row.account_id,
      schoolId: row.school_id,
      feature: row.feature,
      operation: row.operation,
      payload: JSON.parse(row.payload_json),
      status: row.status,
      attempts: row.attempts,
      createdAt: row.created_at,
      lastError: row.last_error,
    }));
  },

  async markOperationProcessing(operationId: string) {
    const database = await getDatabase();
    await database.runAsync(
      `UPDATE sync_outbox SET status = 'syncing', attempts = attempts + 1,
       last_error = NULL, updated_at = CURRENT_TIMESTAMP WHERE operation_id = ?`,
      operationId,
    );
  },

  async markOperationSynced(operationId: string) {
    const database = await getDatabase();
    await database.runAsync(
      `UPDATE sync_outbox SET status = 'synced', last_error = NULL,
       updated_at = CURRENT_TIMESTAMP WHERE operation_id = ?`,
      operationId,
    );
  },

  async markOperationFailed(operationId: string, message: string) {
    const database = await getDatabase();
    await database.runAsync(
      `UPDATE sync_outbox SET status = 'failed',
       last_error = ?, updated_at = CURRENT_TIMESTAMP WHERE operation_id = ?`,
      message.slice(0, 1000),
      operationId,
    );
  },

  async markOperationConflict(operationId: string, message: string) {
    const database = await getDatabase();
    await database.runAsync(
      `UPDATE sync_outbox SET status = 'conflict',
       last_error = ?, updated_at = CURRENT_TIMESTAMP WHERE operation_id = ?`,
      message.slice(0, 1000),
      operationId,
    );
  },


  async discardOperation(partition: AccountPartition, operationId: string) {
    await ensurePartition(partition);
    const database = await getDatabase();
    const [accountId, schoolId] = partitionValues(partition);
    const result = await database.runAsync(
      `DELETE FROM sync_outbox
       WHERE operation_id = ? AND account_id = ? AND school_id = ?
       AND status IN ('conflict', 'failed')`,
      operationId,
      accountId,
      schoolId,
    );
    return result.changes > 0;
  },

  async clearAccountPartition(partition: AccountPartition) {
    const database = await getDatabase();
    const [accountId, schoolId] = partitionValues(partition);
    await database.runAsync(
      "DELETE FROM account_partitions WHERE account_id = ? AND school_id = ?",
      accountId,
      schoolId,
    );
  },
};
