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
  if (!status.decision?.allowed) {
    redirect(`/?beta=${encodeURIComponent(status.decision?.reason || "beta_access_required")}`);
  }
  if (status.user.role !== "admin") {
    redirect("/dashboard");
  }
  return <>{children}</>;
}
