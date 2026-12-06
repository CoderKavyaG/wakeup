import { redirect } from "next/navigation";
import { getAuthenticatedBetaStatus } from "@/lib/betaAccess";

export const dynamic = "force-dynamic";

export default async function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const status = await getAuthenticatedBetaStatus();
  if (!status.authenticated || !status.user) {
    redirect("/?next=%2Fadmin");
  }
  if (!status.decision?.allowed || status.user.role !== "admin") {
    redirect("/beta-access");
  }
  return <>{children}</>;
}
