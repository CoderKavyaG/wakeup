import { redirect } from "next/navigation";
import { getAuthenticatedBetaStatus } from "@/lib/betaAccess";

export const dynamic = "force-dynamic";

export default async function PairLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const status = await getAuthenticatedBetaStatus();
  if (!status.authenticated) {
    redirect("/?next=%2Fpair");
  }
  if (!status.decision?.allowed) {
    redirect(`/?beta=${encodeURIComponent(status.decision?.reason || "beta_access_required")}`);
  }
  return <>{children}</>;
}
