"use client";

import React, { useEffect } from "react";
import { DashboardShell } from "@/components/layout/DashboardShell";
import { GridWorkspace } from "@/components/layout/GridWorkspace";
import { useBootstrapStore } from "@/store/useBootstrapStore";

export default function DashboardHome() {
  useEffect(() => {
    const store = useBootstrapStore.getState();
    store.bootstrap();

    const handleSync = () => {
      if (typeof document !== "undefined" && document.visibilityState === "hidden") {
        return;
      }
      void useBootstrapStore.getState().refreshIfStale(5_000);
    };

    window.addEventListener("focus", handleSync);
    window.addEventListener("online", handleSync);
    document.addEventListener("visibilitychange", handleSync);

    return () => {
      window.removeEventListener("focus", handleSync);
      window.removeEventListener("online", handleSync);
      document.removeEventListener("visibilitychange", handleSync);
    };
  }, []);

  return (
    <DashboardShell>
      <GridWorkspace />
    </DashboardShell>
  );
}
