import { notFound } from "next/navigation";
import { isLocalTestAuthEnabled, getLocalTestAuthConfig } from "@/lib/localTestAuth";
import { LocalTestLoginForm } from "./LocalTestLoginForm";

export const dynamic = "force-dynamic";

export default function DevTestLoginPage() {
  if (!isLocalTestAuthEnabled()) {
    notFound();
  }

  const config = getLocalTestAuthConfig();
  if (!config) {
    notFound();
  }

  return <LocalTestLoginForm defaultEmail={config.email} label={config.label} />;
}
