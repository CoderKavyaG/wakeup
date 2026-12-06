import { redirect } from "next/navigation";
import { getAuthenticatedBetaStatus } from "@/lib/betaAccess";

export const dynamic = "force-dynamic";

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const status = await getAuthenticatedBetaStatus();
  if (!status.authenticated) {
    redirect("/?next=%2Fdashboard");
  }
  if (!status.decision?.allowed) {
    redirect("/beta-access");
  }
  return <>{children}</>;
}
