export interface GatewayRevokeResponse {
  ok: boolean;
  status: number;
  data?: unknown;
}

export type GatewayCallFn = (
  path: string,
  options: { method: string; body: Record<string, unknown> }
) => Promise<GatewayRevokeResponse>;

export interface GatewayRevocationSummary {
  complete: boolean;
  total: number;
  revokedCount: number;
  failedDeviceIds: string[];
  errors: Array<{ deviceId: string; error: string }>;
  recoveryAction: string | null;
}

/**
 * Revokes all active machine WebSocket sessions on Machine Gateway for a user.
 * Never silently swallows failures; returns explicit incomplete status + failed device IDs.
 */
export async function revokeMachinesOnGateway(
  deviceIds: string[],
  gatewayCall: GatewayCallFn
): Promise<GatewayRevocationSummary> {
  if (deviceIds.length === 0) {
    return {
      complete: true,
      total: 0,
      revokedCount: 0,
      failedDeviceIds: [],
      errors: [],
      recoveryAction: null,
    };
  }

  const results = await Promise.all(
    deviceIds.map(async (deviceId) => {
      try {
        const res = await gatewayCall("/internal/revoke", {
          method: "POST",
          body: { deviceId },
        });
        if (!res.ok) {
          return {
            deviceId,
            ok: false,
            error: `Gateway HTTP ${res.status}`,
          };
        }
        return { deviceId, ok: true, error: null };
      } catch (err) {
        return {
          deviceId,
          ok: false,
          error: err instanceof Error ? err.message : "Gateway unreachable",
        };
      }
    })
  );

  const failed = results.filter((r) => !r.ok);
  const failedDeviceIds = failed.map((f) => f.deviceId);

  return {
    complete: failed.length === 0,
    total: deviceIds.length,
    revokedCount: results.length - failed.length,
    failedDeviceIds,
    errors: failed.map((f) => ({ deviceId: f.deviceId, error: f.error || "Failed" })),
    recoveryAction:
      failed.length > 0
        ? "DB access is revoked (new handshakes blocked), but active WebSocket disconnect failed. Retry user access action or POST /internal/revoke when Machine Gateway is reachable."
        : null,
  };
}
