import { notFound } from "next/navigation";
import { DevPreviewHarness } from "./DevPreviewHarness";

export const dynamic = "force-dynamic";

export default async function DevPreviewPage({
  searchParams,
}: {
  searchParams: Promise<{ view?: string }>;
}) {
  // Strictly disabled in production builds/runtime; returns HTTP 404.
  if (process.env.NODE_ENV === "production") {
    notFound();
  }

  const { view = "projects" } = await searchParams;
  return <DevPreviewHarness view={view} />;
}
