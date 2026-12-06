import { getAuthenticatedBetaStatus } from "@/lib/betaAccess";
import { AdminControlCenter } from "./AdminControlCenter";

export const dynamic = "force-dynamic";

export default async function AdminPage() {
  const status = await getAuthenticatedBetaStatus();
  return <AdminControlCenter adminEmail={status.user?.email || ""} />;
}
