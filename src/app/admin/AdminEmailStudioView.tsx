"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  Check,
  Eye,
  GitCompare,
  History,
  Mail,
  Monitor,
  Moon,
  Palette,
  RotateCcw,
  Save,
  Send,
  Smartphone,
  Sun,
  Upload,
} from "lucide-react";

interface StyleTokens {
  accentColor: string;
  backgroundColor: string;
  surfaceColor: string;
  textColor: string;
  secondaryTextColor: string;
  fontFamily: "sans" | "serif" | "mono_accent";
  buttonStyle: "sharp" | "rounded" | "pill" | "text_link";
  maxWidth: number;
  spacing: "compact" | "editorial" | "airy";
  logoVariant: "light" | "dark";
  logoHeight: number;
  dividerStyle: "hairline" | "none" | "short_rule";
}

interface TemplateContent {
  templateKey: string;
  category: "transactional" | "update";
  name: string;
  purpose: string;
  triggerLabel: string;
  subject: string;
  preheader: string;
  greeting: string;
  headline: string;
  bodyMarkdown: string;
  founderNote: string;
  signature: string;
  ctaLabel: string | null;
  footerNote: string;
  socialHandle: string;
  referralCopy: string | null;
  styleTokens: StyleTokens;
}

interface StudioTemplateItem {
  templateKey: string;
  category: "transactional" | "update";
  name: string;
  purpose: string;
  triggerLabel: string;
  status: "PUBLISHED" | "DRAFT";
  publishedVersion: number;
  lastUpdated: string | null;
  lastUpdatedBy: string;
  published: TemplateContent;
  draft: TemplateContent | null;
  versions: Array<{
    id: string;
    version: number;
    status: string;
    subject: string;
    updatedByEmail: string | null;
    publishedAt: string | null;
    createdAt: string;
  }>;
  metrics: {
    sent: number;
    delivered: number;
    bounced: number;
    complained: number;
    failed: number;
  };
}

export function AdminEmailStudioView() {
  const [templates, setTemplates] = useState<StudioTemplateItem[]>([]);
  const [allowedTestRecipient, setAllowedTestRecipient] = useState("");
  const [selectedKey, setSelectedKey] = useState<string>("waitlist_verification");
  const [draft, setDraft] = useState<TemplateContent | null>(null);
  const [editorTab, setEditorTab] = useState<"content" | "style" | "compare" | "history">("content");
  const [previewWidth, setPreviewWidth] = useState<"desktop" | "mobile">("desktop");
  const [darkClient, setDarkClient] = useState(false);
  const [sampleMode, setSampleMode] = useState<"default" | "long">("default");
  const [previewView, setPreviewView] = useState<"html" | "text">("html");
  const [previewRendered, setPreviewRendered] = useState<{
    subject: string;
    html: string;
    text: string;
  } | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmTestOpen, setConfirmTestOpen] = useState(false);

  const loadLibrary = useCallback(async () => {
    const res = await fetch("/api/admin/email-studio", { cache: "no-store" });
    if (!res.ok) return;
    const json = await res.json();
    const list = (json.templates || []) as StudioTemplateItem[];
    setTemplates(list);
    setAllowedTestRecipient(json.allowedTestRecipient || "");
    const active = list.find((t) => t.templateKey === selectedKey) || list[0];
    if (active) {
      setDraft(structuredClone(active.draft || active.published));
    }
  }, [selectedKey]);

  useEffect(() => {
    void loadLibrary();
  }, [loadLibrary]);

  const currentItem = templates.find((t) => t.templateKey === selectedKey) || null;

  const refreshPreview = useCallback(async () => {
    if (!draft) return;
    setPreviewError(null);
    const res = await fetch("/api/admin/email-studio/preview", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        templateKey: draft.templateKey,
        draft,
        sampleMode,
        darkClient,
      }),
    });
    const json = await res.json().catch(() => null);
    if (!res.ok) {
      setPreviewError(json?.error || "Preview failed.");
      return;
    }
    setPreviewRendered(json.rendered);
  }, [draft, sampleMode, darkClient]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void refreshPreview();
    }, 180);
    return () => clearTimeout(timer);
  }, [refreshPreview]);

  function selectTemplate(item: StudioTemplateItem) {
    setSelectedKey(item.templateKey);
    setDraft(structuredClone(item.draft || item.published));
    setNotice(null);
    setConfirmTestOpen(false);
  }

  async function handleSaveOrPublish(action: "SAVE_DRAFT" | "PUBLISH") {
    if (!draft) return;
    setBusy(true);
    setNotice(null);
    try {
      const res = await fetch("/api/admin/email-studio", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action,
          templateKey: draft.templateKey,
          draft,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setNotice(json?.error || `Failed to ${action.toLowerCase()}.`);
      } else {
        setNotice(
          action === "PUBLISH"
            ? `Published ${draft.name} (v${json.published?.version}).`
            : `Saved draft for ${draft.name}.`
        );
        await loadLibrary();
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleRevert(versionId: string) {
    if (!draft) return;
    setBusy(true);
    setNotice(null);
    try {
      const res = await fetch("/api/admin/email-studio", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "REVERT",
          templateKey: draft.templateKey,
          versionId,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setNotice(json?.error || "Revert failed.");
      } else {
        setNotice(`Reverted ${draft.name} (created v${json.published?.version}).`);
        await loadLibrary();
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleTestSend() {
    if (!draft || !allowedTestRecipient) return;
    setBusy(true);
    setNotice(null);
    try {
      const res = await fetch("/api/admin/email-studio", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "TEST_SEND",
          templateKey: draft.templateKey,
          draft,
          confirm: true,
          destinationEmail: allowedTestRecipient,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setNotice(json?.error || "Test send failed.");
      } else {
        setNotice(
          `Test email processed (${json.mode}) to ${allowedTestRecipient}.`
        );
        setConfirmTestOpen(false);
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      {notice && (
        <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/10 px-4 py-2.5 text-xs text-emerald-200">
          {notice}
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-12">
        {/* Email Library */}
        <aside className="lg:col-span-3 space-y-2">
          <div className="rounded-xl border border-white/[0.06] bg-[#0d0d10] p-3 space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-white/50">
                Email Library
              </span>
              <span className="font-mono text-[10px] text-white/35">
                {templates.length} templates
              </span>
            </div>
            <div className="space-y-1.5">
              {templates.map((item) => {
                const active = item.templateKey === selectedKey;
                return (
                  <button
                    key={item.templateKey}
                    type="button"
                    onClick={() => selectTemplate(item)}
                    className={`w-full rounded-lg border p-2.5 text-left transition cursor-pointer ${
                      active
                        ? "border-emerald-500/40 bg-white/[0.06]"
                        : "border-white/[0.05] bg-black/25 hover:border-white/15"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-xs font-semibold text-white">
                        {item.name}
                      </span>
                      <span
                        className={`shrink-0 rounded-full px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase ${
                          item.status === "DRAFT"
                            ? "bg-amber-500/20 text-amber-300"
                            : "bg-emerald-500/15 text-emerald-300"
                        }`}
                      >
                        {item.status}
                      </span>
                    </div>
                    <div className="mt-1 truncate text-[11px] text-white/55">
                      {item.published.subject}
                    </div>
                    <div className="mt-1.5 flex items-center justify-between font-mono text-[9px] text-white/40">
                      <span>{item.triggerLabel}</span>
                      <span>
                        {item.metrics.sent + item.metrics.delivered} sent
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {currentItem && (
            <div className="rounded-xl border border-white/[0.06] bg-[#0d0d10] p-3 space-y-2 text-xs">
              <div className="font-mono text-[10px] font-bold uppercase tracking-wider text-white/50">
                Delivery &amp; Retention Stats
              </div>
              <div className="grid grid-cols-2 gap-1.5 font-mono text-[11px]">
                <div className="rounded bg-black/30 px-2 py-1.5">
                  <div className="text-[9px] text-white/40">SENT</div>
                  <div className="text-white">{currentItem.metrics.sent}</div>
                </div>
                <div className="rounded bg-black/30 px-2 py-1.5">
                  <div className="text-[9px] text-white/40">DELIVERED</div>
                  <div className="text-emerald-400">{currentItem.metrics.delivered}</div>
                </div>
                <div className="rounded bg-black/30 px-2 py-1.5">
                  <div className="text-[9px] text-white/40">BOUNCED</div>
                  <div className="text-amber-300">{currentItem.metrics.bounced}</div>
                </div>
                <div className="rounded bg-black/30 px-2 py-1.5">
                  <div className="text-[9px] text-white/40">FAILED</div>
                  <div className="text-rose-300">{currentItem.metrics.failed}</div>
                </div>
              </div>
            </div>
          )}
        </aside>

        {/* Structured Editor + Live Preview */}
        {draft && (
          <div className="lg:col-span-9 space-y-4">
            {/* Toolbar */}
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/[0.06] bg-[#0d0d10] p-3">
              <div className="flex items-center rounded-full border border-white/5 bg-black/40 p-0.5">
                {(
                  [
                    ["content", "Content", Mail],
                    ["style", "Visual Tokens", Palette],
                    ["compare", "Compare", GitCompare],
                    ["history", "Versions", History],
                  ] as const
                ).map(([id, label, Icon]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setEditorTab(id)}
                    className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 font-mono text-[10px] font-bold uppercase cursor-pointer ${
                      editorTab === id
                        ? "bg-white text-black"
                        : "text-white/55 hover:text-white"
                    }`}
                  >
                    <Icon className="h-3 w-3" />
                    <span>{label}</span>
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleSaveOrPublish("SAVE_DRAFT")}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/[0.04] px-3 py-1.5 text-xs font-medium text-white hover:bg-white/[0.08] cursor-pointer disabled:opacity-50"
                >
                  <Save className="h-3.5 w-3.5" />
                  <span>Save Draft</span>
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleSaveOrPublish("PUBLISH")}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-black hover:bg-emerald-400 cursor-pointer disabled:opacity-50"
                >
                  <Upload className="h-3.5 w-3.5" />
                  <span>Publish</span>
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setConfirmTestOpen((v) => !v)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-black/40 px-3 py-1.5 text-xs font-medium text-white/85 hover:text-white cursor-pointer"
                >
                  <Send className="h-3.5 w-3.5" />
                  <span>Send Test</span>
                </button>
              </div>
            </div>

            {confirmTestOpen && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-100">
                <div>
                  Restricted test send target:{" "}
                  <strong className="font-mono text-white">
                    {allowedTestRecipient}
                  </strong>{" "}
                  (clearly marked [TEST]; never uses real user tokens).
                </div>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleTestSend()}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-amber-400 px-3 py-1.5 font-semibold text-black cursor-pointer"
                >
                  <Check className="h-3.5 w-3.5" />
                  <span>Confirm Test Send</span>
                </button>
              </div>
            )}

            <div className="grid gap-4 xl:grid-cols-2">
              {/* Left: Structured Controls */}
              <div className="rounded-xl border border-white/[0.06] bg-[#0d0d10] p-4 space-y-3">
                {editorTab === "content" && (
                  <div className="space-y-2.5 text-xs">
                    <div className="font-mono text-[10px] text-white/45">
                      Allowed variables:{" "}
                      <code>{"{{firstName}} {{verificationUrl}} {{invitationUrl}} {{referralUrl}} {{expiryHours}} {{approvedEmail}}"}</code>
                    </div>
                    {[
                      ["Subject", "subject"],
                      ["Preheader", "preheader"],
                      ["Greeting", "greeting"],
                      ["Headline", "headline"],
                    ].map(([lbl, field]) => (
                      <label key={field} className="block space-y-1">
                        <span className="font-mono text-[10px] uppercase text-white/45">
                          {lbl}
                        </span>
                        <input
                          type="text"
                          value={String((draft as unknown as Record<string, unknown>)[field] || "")}
                          onChange={(e) =>
                            setDraft({ ...draft, [field]: e.target.value })
                          }
                          className="w-full rounded-lg border border-white/10 bg-black/40 px-3 py-2 text-xs text-white"
                        />
                      </label>
                    ))}
                    <label className="block space-y-1">
                      <span className="font-mono text-[10px] uppercase text-white/45">
                        Main Body
                      </span>
                      <textarea
                        rows={5}
                        value={draft.bodyMarkdown}
                        onChange={(e) =>
                          setDraft({ ...draft, bodyMarkdown: e.target.value })
                        }
                        className="w-full rounded-lg border border-white/10 bg-black/40 px-3 py-2 text-xs text-white"
                      />
                    </label>
                    <label className="block space-y-1">
                      <span className="font-mono text-[10px] uppercase text-white/45">
                        Founder Voice Note
                      </span>
                      <textarea
                        rows={5}
                        value={draft.founderNote}
                        onChange={(e) =>
                          setDraft({ ...draft, founderNote: e.target.value })
                        }
                        className="w-full rounded-lg border border-white/10 bg-black/40 px-3 py-2 text-xs text-white"
                      />
                    </label>
                    <div className="grid grid-cols-2 gap-2">
                      <label className="block space-y-1">
                        <span className="font-mono text-[10px] uppercase text-white/45">
                          CTA Label
                        </span>
                        <input
                          type="text"
                          value={draft.ctaLabel || ""}
                          onChange={(e) =>
                            setDraft({
                              ...draft,
                              ctaLabel: e.target.value || null,
                            })
                          }
                          placeholder="(none)"
                          className="w-full rounded-lg border border-white/10 bg-black/40 px-3 py-2 text-xs text-white"
                        />
                      </label>
                      <label className="block space-y-1">
                        <span className="font-mono text-[10px] uppercase text-white/45">
                          Social Handle
                        </span>
                        <input
                          type="text"
                          value={draft.socialHandle}
                          onChange={(e) =>
                            setDraft({ ...draft, socialHandle: e.target.value })
                          }
                          className="w-full rounded-lg border border-white/10 bg-black/40 px-3 py-2 text-xs text-white"
                        />
                      </label>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <label className="block space-y-1">
                        <span className="font-mono text-[10px] uppercase text-white/45">
                          Signature
                        </span>
                        <input
                          type="text"
                          value={draft.signature}
                          onChange={(e) =>
                            setDraft({ ...draft, signature: e.target.value })
                          }
                          className="w-full rounded-lg border border-white/10 bg-black/40 px-3 py-2 text-xs text-white"
                        />
                      </label>
                      <label className="block space-y-1">
                        <span className="font-mono text-[10px] uppercase text-white/45">
                          Footer Note
                        </span>
                        <input
                          type="text"
                          value={draft.footerNote}
                          onChange={(e) =>
                            setDraft({ ...draft, footerNote: e.target.value })
                          }
                          className="w-full rounded-lg border border-white/10 bg-black/40 px-3 py-2 text-xs text-white"
                        />
                      </label>
                    </div>
                    {draft.templateKey === "waitlist_welcome" && (
                      <label className="block space-y-1">
                        <span className="font-mono text-[10px] uppercase text-white/45">
                          Referral Message
                        </span>
                        <textarea
                          rows={2}
                          value={draft.referralCopy || ""}
                          onChange={(e) =>
                            setDraft({
                              ...draft,
                              referralCopy: e.target.value || null,
                            })
                          }
                          className="w-full rounded-lg border border-white/10 bg-black/40 px-3 py-2 text-xs text-white"
                        />
                      </label>
                    )}
                  </div>
                )}

                {editorTab === "style" && (
                  <div className="space-y-3 text-xs">
                    <div className="grid grid-cols-2 gap-3">
                      <label className="space-y-1">
                        <span className="font-mono text-[10px] uppercase text-white/45">
                          Brand Accent
                        </span>
                        <select
                          value={draft.styleTokens.accentColor}
                          onChange={(e) =>
                            setDraft({
                              ...draft,
                              styleTokens: {
                                ...draft.styleTokens,
                                accentColor: e.target.value,
                              },
                            })
                          }
                          className="w-full rounded-lg border border-white/10 bg-black/40 px-2.5 py-2 text-xs text-white"
                        >
                          <option value="#0E684E">Wakeup Emerald (#0E684E)</option>
                          <option value="#141413">Obsidian Ink (#141413)</option>
                          <option value="#7C5CFC">Cockpit Violet (#7C5CFC)</option>
                          <option value="#0284C7">Ocean Blue (#0284C7)</option>
                        </select>
                      </label>
                      <label className="space-y-1">
                        <span className="font-mono text-[10px] uppercase text-white/45">
                          Outer Canvas
                        </span>
                        <select
                          value={draft.styleTokens.backgroundColor}
                          onChange={(e) =>
                            setDraft({
                              ...draft,
                              styleTokens: {
                                ...draft.styleTokens,
                                backgroundColor: e.target.value,
                              },
                            })
                          }
                          className="w-full rounded-lg border border-white/10 bg-black/40 px-2.5 py-2 text-xs text-white"
                        >
                          <option value="#FAFAFA">Crisp Neutral (#FAFAFA)</option>
                          <option value="#FFFFFF">Pure White (#FFFFFF)</option>
                          <option value="#F5F3ED">Warm Paper (#F5F3ED)</option>
                        </select>
                      </label>
                      <label className="space-y-1">
                        <span className="font-mono text-[10px] uppercase text-white/45">
                          Typography
                        </span>
                        <select
                          value={draft.styleTokens.fontFamily}
                          onChange={(e) =>
                            setDraft({
                              ...draft,
                              styleTokens: {
                                ...draft.styleTokens,
                                fontFamily: e.target.value as StyleTokens["fontFamily"],
                              },
                            })
                          }
                          className="w-full rounded-lg border border-white/10 bg-black/40 px-2.5 py-2 text-xs text-white"
                        >
                          <option value="sans">Humanist Sans</option>
                          <option value="serif">Editorial Serif</option>
                          <option value="mono_accent">Sans + Mono</option>
                        </select>
                      </label>
                      <label className="space-y-1">
                        <span className="font-mono text-[10px] uppercase text-white/45">
                          Button Style
                        </span>
                        <select
                          value={draft.styleTokens.buttonStyle}
                          onChange={(e) =>
                            setDraft({
                              ...draft,
                              styleTokens: {
                                ...draft.styleTokens,
                                buttonStyle: e.target.value as StyleTokens["buttonStyle"],
                              },
                            })
                          }
                          className="w-full rounded-lg border border-white/10 bg-black/40 px-2.5 py-2 text-xs text-white"
                        >
                          <option value="sharp">Sharp Editorial (4px)</option>
                          <option value="rounded">Rounded (8px)</option>
                          <option value="pill">Pill (999px)</option>
                          <option value="text_link">Minimal Text Link</option>
                        </select>
                      </label>
                      <label className="space-y-1">
                        <span className="font-mono text-[10px] uppercase text-white/45">
                          Spacing
                        </span>
                        <select
                          value={draft.styleTokens.spacing}
                          onChange={(e) =>
                            setDraft({
                              ...draft,
                              styleTokens: {
                                ...draft.styleTokens,
                                spacing: e.target.value as StyleTokens["spacing"],
                              },
                            })
                          }
                          className="w-full rounded-lg border border-white/10 bg-black/40 px-2.5 py-2 text-xs text-white"
                        >
                          <option value="compact">Compact</option>
                          <option value="editorial">Editorial</option>
                          <option value="airy">Airy</option>
                        </select>
                      </label>
                      <label className="space-y-1">
                        <span className="font-mono text-[10px] uppercase text-white/45">
                          Divider Style
                        </span>
                        <select
                          value={draft.styleTokens.dividerStyle}
                          onChange={(e) =>
                            setDraft({
                              ...draft,
                              styleTokens: {
                                ...draft.styleTokens,
                                dividerStyle: e.target.value as StyleTokens["dividerStyle"],
                              },
                            })
                          }
                          className="w-full rounded-lg border border-white/10 bg-black/40 px-2.5 py-2 text-xs text-white"
                        >
                          <option value="hairline">Full Hairline</option>
                          <option value="short_rule">Short Accent Rule</option>
                          <option value="none">None</option>
                        </select>
                      </label>
                    </div>
                  </div>
                )}

                {editorTab === "compare" && currentItem && (
                  <div className="space-y-3 text-xs">
                    <div className="font-mono text-[10px] uppercase text-white/45">
                      Draft vs Published Comparison
                    </div>
                    {[
                      ["Subject", currentItem.published.subject, draft.subject],
                      ["Headline", currentItem.published.headline, draft.headline],
                      ["Body", currentItem.published.bodyMarkdown, draft.bodyMarkdown],
                      ["Founder Note", currentItem.published.founderNote, draft.founderNote],
                    ].map(([label, pubVal, draftVal]) => {
                      const changed = pubVal !== draftVal;
                      return (
                        <div
                          key={label}
                          className="rounded-lg border border-white/[0.06] bg-black/30 p-2.5 space-y-1"
                        >
                          <div className="flex items-center justify-between">
                            <span className="font-mono text-[10px] text-white/50">
                              {label}
                            </span>
                            <span
                              className={`font-mono text-[9px] uppercase ${
                                changed ? "text-amber-300" : "text-white/35"
                              }`}
                            >
                              {changed ? "Modified" : "Unchanged"}
                            </span>
                          </div>
                          {changed ? (
                            <div className="grid gap-1.5 text-[11px]">
                              <div className="rounded bg-rose-500/10 p-1.5 text-rose-200">
                                Published: {pubVal}
                              </div>
                              <div className="rounded bg-emerald-500/10 p-1.5 text-emerald-200">
                                Draft: {draftVal}
                              </div>
                            </div>
                          ) : (
                            <div className="truncate text-[11px] text-white/60">
                              {draftVal}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}

                {editorTab === "history" && currentItem && (
                  <div className="space-y-2 text-xs">
                    <div className="font-mono text-[10px] uppercase text-white/45">
                      Saved Versions
                    </div>
                    {currentItem.versions.length === 0 ? (
                      <p className="text-white/45">
                        Using built-in default template. Save a draft or publish to create version history.
                      </p>
                    ) : (
                      currentItem.versions.map((v) => (
                        <div
                          key={v.id}
                          className="flex items-center justify-between gap-2 rounded-lg border border-white/[0.06] bg-black/30 px-3 py-2"
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 font-mono text-[11px]">
                              <span className="text-white">v{v.version}</span>
                              <span className="text-emerald-400">{v.status}</span>
                            </div>
                            <div className="truncate text-[11px] text-white/55">
                              {v.subject} · {v.updatedByEmail || "system"}
                            </div>
                          </div>
                          {v.status !== "PUBLISHED" && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handleRevert(v.id)}
                              className="inline-flex items-center gap-1 rounded border border-white/15 px-2 py-1 text-[11px] text-white/80 hover:text-white cursor-pointer"
                            >
                              <RotateCcw className="h-3 w-3" />
                              <span>Revert</span>
                            </button>
                          )}
                        </div>
                      ))
                    )}
                  </div>
                )}
              </div>

              {/* Right: Live Exact Renderer Preview */}
              <div className="rounded-xl border border-white/[0.06] bg-[#0d0d10] p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <Eye className="h-3.5 w-3.5 text-emerald-400" />
                    <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-white/75">
                      Live Renderer Preview
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        setPreviewWidth((w) => (w === "desktop" ? "mobile" : "desktop"))
                      }
                      className="inline-flex items-center gap-1 rounded border border-white/10 bg-black/40 px-2 py-1 font-mono text-[10px] text-white/80 cursor-pointer"
                    >
                      {previewWidth === "desktop" ? (
                        <Monitor className="h-3 w-3" />
                      ) : (
                        <Smartphone className="h-3 w-3" />
                      )}
                      <span>{previewWidth}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setDarkClient((d) => !d)}
                      className="inline-flex items-center gap-1 rounded border border-white/10 bg-black/40 px-2 py-1 font-mono text-[10px] text-white/80 cursor-pointer"
                    >
                      {darkClient ? (
                        <Moon className="h-3 w-3" />
                      ) : (
                        <Sun className="h-3 w-3" />
                      )}
                      <span>{darkClient ? "Dark" : "Light"}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setSampleMode((m) => (m === "default" ? "long" : "default"))
                      }
                      className="rounded border border-white/10 bg-black/40 px-2 py-1 font-mono text-[10px] text-white/80 cursor-pointer"
                    >
                      {sampleMode === "default" ? "Sample" : "Long Email"}
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setPreviewView((v) => (v === "html" ? "text" : "html"))
                      }
                      className="rounded border border-white/10 bg-black/40 px-2 py-1 font-mono text-[10px] text-white/80 cursor-pointer"
                    >
                      {previewView === "html" ? "Plain Text" : "HTML"}
                    </button>
                  </div>
                </div>

                {previewError && (
                  <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
                    {previewError}
                  </div>
                )}

                {previewRendered && (
                  <div className="space-y-2">
                    <div className="rounded-lg border border-white/[0.06] bg-black/30 px-3 py-2 text-xs">
                      <span className="font-mono text-[10px] uppercase text-white/40">
                        Subject:{" "}
                      </span>
                      <span className="font-medium text-white">
                        {previewRendered.subject}
                      </span>
                    </div>

                    {previewView === "html" ? (
                      <div className="flex justify-center overflow-x-auto rounded-lg border border-white/[0.06] bg-black/40 p-2">
                        <iframe
                          title="Email Live Preview"
                          sandbox=""
                          srcDoc={previewRendered.html}
                          style={{
                            width: previewWidth === "mobile" ? "375px" : "100%",
                            height: "580px",
                            border: "none",
                            borderRadius: "8px",
                            background: "#FFFFFF",
                          }}
                        />
                      </div>
                    ) : (
                      <pre className="h-[580px] overflow-y-auto whitespace-pre-wrap rounded-lg border border-white/[0.06] bg-black/40 p-3 font-mono text-[11px] text-white/80">
                        {previewRendered.text}
                      </pre>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
