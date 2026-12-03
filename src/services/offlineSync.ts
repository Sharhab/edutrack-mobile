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

export async function syncPendingAttendanceOperations(
  token: string,
  partition: AccountPartition,
): Promise<SyncSummary> {
  const operations = await offlineRepository.listPendingOperations(partition);
  const summary: SyncSummary = { synced: 0, failed: 0, conflicts: 0 };

  for (const item of operations) {
    // Conflicts require review; do not automatically replay them.
    if (item.status === "conflict" || item.status === "syncing" || item.status === "synced") {
      continue;
    }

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
        await offlineRepository.markOperationConflict(item.operationId, error.message);
        summary.conflicts += 1;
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
