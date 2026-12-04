import { apiRequest, ApiError } from "@/api/client";
import {
  offlineRepository,
  type AccountPartition,
} from "@/database/offlineRepository";

export type SyncSummary = {
  synced: number;
  failed: number;
  conflicts: number;
};

// Manual sync and reconnect listeners can fire at the same time. Share one
// synchronization pass per account/school partition to avoid self-generated
// HTTP 409 responses and duplicate in-flight requests.
const activeSyncs = new Map<string, Promise<SyncSummary>>();

async function runSync(
  token: string,
  partition: AccountPartition,
): Promise<SyncSummary> {
  const operations = await offlineRepository.listPendingOperations(partition);
  const summary: SyncSummary = { synced: 0, failed: 0, conflicts: 0 };

  for (const item of operations) {
    if (item.status === "conflict" || item.status === "synced") continue;

    await offlineRepository.markOperationProcessing(item.operationId);
    try {
      await apiRequest("/mobile-sync/operations", {
        method: "POST",
        token,
        body: {
          operationId: item.operationId,
          feature: item.feature,
          operation: item.operation,
          payload: item.payload,
        },
      });
      await offlineRepository.markOperationSynced(item.operationId);
      summary.synced += 1;
    } catch (error) {
      if (error instanceof ApiError && error.status === 409) {
        // The backend also uses 409 while the same operation is still being
        // processed. That is retryable, not a data conflict.
        if (/still processing|already being processed/i.test(error.message)) {
          await offlineRepository.markOperationFailed(item.operationId, error.message);
          summary.failed += 1;
        } else {
          await offlineRepository.markOperationConflict(item.operationId, error.message);
          summary.conflicts += 1;
        }
      } else {
        await offlineRepository.markOperationFailed(
          item.operationId,
          error instanceof Error ? error.message : "Synchronization failed",
        );
        summary.failed += 1;
      }
    }
  }

  return summary;
}

export function syncPendingAttendanceOperations(
  token: string,
  partition: AccountPartition,
): Promise<SyncSummary> {
  const key = `${partition.accountId}::${partition.schoolId ?? ""}`;
  const active = activeSyncs.get(key);
  if (active) return active;

  const pending = runSync(token, partition).finally(() => {
    if (activeSyncs.get(key) === pending) activeSyncs.delete(key);
  });
  activeSyncs.set(key, pending);
  return pending;
}
