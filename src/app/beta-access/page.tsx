import { redirect } from "next/navigation";
import { getAuthenticatedBetaStatus } from "@/lib/betaAccess";

export const dynamic = "force-dynamic";

function mapGateReason(reason?: string): string {
  if (reason === "paused" || reason === "emergency_paused") return "paused";
  if (reason === "suspended") return "suspended";
  if (reason === "revoked") return "revoked";
  return "pending";
}

export default async function BetaAccessPage() {
  const status = await getAuthenticatedBetaStatus();
  if (!status.authenticated || !status.user) {
    redirect("/?next=%2Fdashboard");
  }
  if (status.decision?.allowed) {
    redirect("/dashboard");
  }

  const gate = mapGateReason(status.decision?.reason);
  redirect(`/?beta=${encodeURIComponent(gate)}`);
}
