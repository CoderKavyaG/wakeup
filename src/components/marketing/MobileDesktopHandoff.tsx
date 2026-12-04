"use client";

import React, { useState } from "react";
import { Check, Copy, Monitor, Share2 } from "lucide-react";

interface MobileDesktopHandoffProps {
  variant?: "light" | "muted";
  compact?: boolean;
  className?: string;
}

export function MobileDesktopHandoff({
  variant = "light",
  compact = false,
  className = "",
}: MobileDesktopHandoffProps) {
  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState<string | null>(null);

  const getShareUrl = () => {
    if (typeof window !== "undefined") {
      return window.location.origin + "/";
    }
    const configured = process.env.NEXT_PUBLIC_APP_URL?.trim().replace(/\/$/, "");
    return configured ? `${configured}/` : "/";
  };

  const handleCopy = async () => {
    const url = getShareUrl();
    setCopyError(null);
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(url);
      } else {
        const input = document.createElement("input");
        input.value = url;
        input.style.position = "fixed";
        input.style.opacity = "0";
        document.body.appendChild(input);
        input.focus();
        input.select();
        const succeeded = document.execCommand("copy");
        document.body.removeChild(input);
        if (!succeeded) {
          throw new Error("Copy command unavailable");
        }
      }
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    } catch {
      setCopied(false);
      setCopyError(`Clipboard access unavailable. Copy manually: ${url}`);
    }
  };

  const handleShare = async () => {
    const url = getShareUrl();
    setCopyError(null);
    if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
      try {
        await navigator.share({
          title: "Wakeup Developer Workspace",
          text: "Open Wakeup on your computer for Projects OS, Cockpit (Cmd+K), and Windows Machine Control.",
          url,
        });
        return;
      } catch (err) {
        if ((err as { name?: string })?.name === "AbortError") return;
      }
    }
    await handleCopy();
  };

  const containerCls =
    variant === "muted"
      ? "border border-[#171916]/12 bg-[#ECE8DE]/75 text-[#171916]"
      : "border border-[#171916]/12 bg-[#FCFBF8]/80 text-[#171916]";

  return (
    <div className={`rounded-xl px-3.5 py-3 ${containerCls} ${className}`}>
      <div className="flex items-start gap-2.5">
        <Monitor className="mt-0.5 h-4 w-4 shrink-0 text-[#126B56]" aria-hidden="true" />
        <div className="min-w-0 flex-1">
          <p className="text-[12.5px] font-medium leading-snug text-[#171916]">
            Mobile companion &amp; desktop workspace
          </p>
          {!compact && (
            <p className="mt-0.5 text-[11.5px] leading-relaxed text-[#4C4F4A]">
              Sign in on phone for Focus tasks, Projects, Notes &amp; Ideas capture. Draggable grid widgets and Windows Machine Control run on desktop.
            </p>
          )}
          <div className="mt-2.5 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleShare}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-full border border-[#171916]/18 bg-white px-3 py-1.5 text-[12px] font-medium text-[#171916] transition-colors hover:border-[#126B56] hover:text-[#126B56] cursor-pointer"
            >
              <Share2 className="h-3.5 w-3.5 text-[#126B56]" aria-hidden="true" />
              <span>Share link</span>
            </button>
            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-full border border-[#171916]/14 bg-transparent px-3 py-1.5 text-[12px] font-medium text-[#4C4F4A] transition-colors hover:border-[#171916]/30 hover:text-[#171916] cursor-pointer"
            >
              {copied ? (
                <>
                  <Check className="h-3.5 w-3.5 text-[#10B57E]" aria-hidden="true" />
                  <span className="text-[#126B56]">Copied</span>
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Copy URL</span>
                </>
              )}
            </button>
          </div>
          {copyError && (
            <p role="alert" className="mt-2 text-[11px] leading-snug text-red-700">
              {copyError}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
