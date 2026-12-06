import { redirect } from "next/navigation";
import { getAuthenticatedBetaStatus } from "@/lib/betaAccess";
import { BetaAccessClient } from "./BetaAccessClient";

export const dynamic = "force-dynamic";

export default async function BetaAccessPage() {
  const status = await getAuthenticatedBetaStatus();
  if (!status.authenticated || !status.user) {
    redirect("/?next=%2Fbeta-access");
  }
  if (status.decision?.allowed) {
    redirect("/dashboard");
  }

  return (
    <BetaAccessClient
      email={status.user.email}
      reason={status.decision?.reason}
    />
  );
}
