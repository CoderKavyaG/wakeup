import { redirect } from "next/navigation";
import { getAuthenticatedBetaStatus } from "@/lib/betaAccess";

export const dynamic = "force-dynamic";

export default async function BetaAccessPage() {
  const status = await getAuthenticatedBetaStatus();
  if (!status.authenticated || !status.user) {
    redirect("/?next=%2Fbeta-access");
  }
  if (status.decision?.allowed) {
    redirect("/dashboard");
  }

  const reason = status.decision?.reason || "beta_access_required";
  redirect(`/?beta=${encodeURIComponent(reason)}`);
}
