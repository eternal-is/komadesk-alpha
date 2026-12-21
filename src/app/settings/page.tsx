"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  Settings as SettingsIcon,
  Activity,
  Save,
  Download,
  Upload,
  Keyboard,
  Sliders,
  CheckCircle2,
  AlertCircle,
  Database,
  Loader2,
  KeyRound,
} from "lucide-react";
import {
  DEFAULT_READER_SETTINGS,
  SOURCE_META,
  type FitMode,
  type ReaderSettingsDTO,
  type ReadingDirection,
  type ReadingMode,
  type SourceId,
} from "@/lib/types";
import { useToast } from "@/components/ToastProvider";

interface SourceConfigRow {
  id: SourceId;
  name: string;
  displayAlias: string;
  badgeCode: string;
  accentColor: string;
  baseUrl: string;
  apiUrl: string | null;
  refererUrl: string;
  description: string;
  enabled: boolean;
  authToken: string | null;
  customCookie: string | null;
  status: string;
  statusNote: string;
  lastLatencyMs: number | null;
  lastCheckedAt: string | null;
}

const SHORTCUTS = [
  ["Ctrl / ⌘ + K", "Open global live search & URL importer"],
  ["Ctrl / ⌘ + B", "Collapse / expand desktop sidebar"],
  ["← / →  or  A / D", "Next / previous page inside reader"],
  ["[  /  ]", "Jump to previous / next chapter"],
  ["M", "Cycle Long Strip / Single Page / Double Spread"],
  ["R", "Toggle RTL (Manga) ↔ LTR (Webtoon)"],
  ["V", "Cycle Fit Width / Fit Height / Original"],
  ["H", "Toggle floating reader HUD"],
  ["O", "Open reader settings drawer"],
  ["F", "Enter / exit Fullscreen cinema mode"],
  ["?", "Show reader shortcut overlay"],
  ["Esc", "Close drawer or return to series"],
];

export default function SettingsPage() {
  const { toast } = useToast();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [sources, setSources] = useState<SourceConfigRow[]>([]);
  const [settings, setSettings] = useState<ReaderSettingsDTO>(DEFAULT_READER_SETTINGS);
  const [loading, setLoading] = useState(true);
  const [pinging, setPinging] = useState(false);
  const [savingSource, setSavingSource] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [srcRes, setRes] = await Promise.all([
        fetch("/api/sources"),
        fetch("/api/settings"),
      ]);
      if (srcRes.ok) {
        const d = await srcRes.json();
        setSources(d.sources ?? []);
      }
      if (setRes.ok) {
        const d = await setRes.json();
        if (d.settings) setSettings(d.settings);
      }
    } catch {
      toast("Failed to load configuration", { variant: "error" });
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    const t = setTimeout(() => {
      void loadAll();
    }, 0);
    return () => clearTimeout(t);
  }, [loadAll]);

  const handleTestAll = async () => {
    setPinging(true);
    try {
      const res = await fetch("/api/sources?ping=true");
      if (res.ok) {
        const d = await res.json();
        setSources(d.sources ?? []);
        toast("Live connectivity check finished", {
          detail: "Updated status & latency for MangaHub, MangaGeko & MangaKatana",
          variant: "success",
        });
      }
    } catch {
      toast("Health check failed", { variant: "error" });
    } finally {
      setPinging(false);
    }
  };

  const updateLocalSource = (
    id: SourceId,
    patch: Partial<SourceConfigRow>
  ) => {
    setSources((prev) => prev.map((s) => (s.id === id ? { ...s, ...patch } : s)));
  };

  const handleSaveSource = async (src: SourceConfigRow) => {
    setSavingSource(src.id);
    try {
      const res = await fetch("/api/sources", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: src.id,
          enabled: src.enabled,
          baseUrl: src.baseUrl,
          apiUrl: src.apiUrl || null,
          refererUrl: src.refererUrl,
          authToken: src.authToken || null,
          customCookie: src.customCookie || null,
        }),
      });
      if (res.ok) {
        const d = await res.json();
        if (d.source) {
          setSources((prev) => prev.map((s) => (s.id === src.id ? d.source : s)));
        }
        toast(`${src.name} configuration saved`, { variant: "success" });
      } else {
        const e = await res.json().catch(() => ({}));
        toast(e.error || "Invalid URL or payload", { variant: "error" });
      }
    } catch {
      toast("Failed to save source", { variant: "error" });
    } finally {
      setSavingSource(null);
    }
  };

  const handleSettingChange = async <K extends keyof ReaderSettingsDTO>(
    key: K,
    value: ReaderSettingsDTO[K]
  ) => {
    setSettings((prev) => ({ ...prev, [key]: value }));
    try {
      const res = await fetch("/api/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ [key]: value }),
      });
      if (!res.ok) throw new Error();
    } catch {
      toast("Could not persist setting", { variant: "error" });
    }
  };

  const handleImportBackup = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImporting(true);
    try {
      const text = await file.text();
      const json = JSON.parse(text);
      const res = await fetch("/api/backup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(json),
      });
      if (res.ok) {
        const d = (await res.json()) as { imported: number };
        toast(`Imported ${d.imported} series from backup`, { variant: "success" });
      } else {
        toast("Invalid backup JSON format", { variant: "error" });
      }
    } catch {
      toast("Failed to parse backup file", { variant: "error" });
    } finally {
      setImporting(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-[1150px] px-6 py-8 space-y-6">
        <div className="h-9 w-64 rounded-lg skeleton-shimmer" />
        <div className="h-48 rounded-2xl skeleton-shimmer" />
        <div className="h-48 rounded-2xl skeleton-shimmer" />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-[1150px] px-4 sm:px-6 lg:px-8 py-6 space-y-10 pb-16">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <SettingsIcon className="h-5 w-5 text-[#FF5722]" />
            <h1 className="font-display text-2xl font-bold tracking-tight text-white">
              Sources &amp; Settings
            </h1>
          </div>
          <p className="mt-1 text-xs text-slate-400">
            Manage MangaHub, MangaGeko, and MangaKatana (MangaKakatana) connectors, mirror URLs, optional tokens, and default desktop reader behavior.
          </p>
        </div>

        <button
          type="button"
          onClick={handleTestAll}
          disabled={pinging}
          className="inline-flex h-10 items-center gap-2 rounded-xl bg-[#FF5722] px-4 text-xs font-semibold text-white hover:bg-[#FF6E40] transition-colors disabled:opacity-60 whitespace-nowrap"
        >
          <Activity className={`h-4 w-4 ${pinging ? "animate-pulse" : ""}`} />
          {pinging ? "Testing All Sources..." : "Test All Live Sources"}
        </button>
      </div>

      {/* Section 1: Provider Connectors */}
      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-base font-semibold text-white">
            Manga Source Connectors
          </h2>
          <span className="font-mono text-[11px] text-slate-500">
            3 active adapters · Referer image proxy enabled
          </span>
        </div>

        <div className="grid grid-cols-1 gap-4">
          {sources.map((src) => {
            const meta = SOURCE_META[src.id];
            const isOnline = src.status === "online";
            const isCached = src.status === "cached";
            return (
              <div
                key={src.id}
                className="rounded-2xl border border-[#22262E] bg-[#12151B] p-5 space-y-4"
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-start gap-3">
                    <div
                      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-white/10 font-mono text-xs font-bold"
                      style={{
                        backgroundColor: `${meta.accentColor}20`,
                        color: meta.accentColor,
                      }}
                    >
                      {src.badgeCode}
                    </div>
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="font-display text-base font-semibold text-white">
                          {src.name}
                        </h3>
                        <span
                          className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 font-mono text-[10px] uppercase font-semibold ${
                            isOnline
                              ? "border-emerald-500/35 bg-emerald-500/12 text-emerald-400"
                              : isCached
                                ? "border-amber-500/35 bg-amber-500/12 text-amber-300"
                                : "border-rose-500/35 bg-rose-500/12 text-rose-300"
                          }`}
                        >
                          {isOnline ? (
                            <CheckCircle2 className="h-3 w-3" />
                          ) : isCached ? (
                            <Database className="h-3 w-3" />
                          ) : (
                            <AlertCircle className="h-3 w-3" />
                          )}
                          {src.status}
                        </span>
                        {src.lastLatencyMs !== null && src.lastLatencyMs > 0 && (
                          <span className="font-mono text-[11px] text-slate-400">
                            {src.lastLatencyMs}ms
                          </span>
                        )}
                      </div>
                      <p className="mt-1 text-xs text-slate-400">{src.description}</p>
                      {src.statusNote && (
                        <p className="mt-1 font-mono text-[11px] text-slate-500">
                          Status: {src.statusNote}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-3 shrink-0">
                    <label className="inline-flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={src.enabled}
                        onChange={(e) =>
                          updateLocalSource(src.id, { enabled: e.target.checked })
                        }
                        className="h-4 w-4 accent-[#FF5722] rounded"
                      />
                      Enabled
                    </label>
                    <button
                      type="button"
                      onClick={() => handleSaveSource(src)}
                      disabled={savingSource === src.id}
                      className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#2C323E] bg-[#181C24] px-3 text-xs font-medium text-slate-100 hover:border-[#FF5722]/60 hover:bg-[#FF5722] hover:text-white transition-colors disabled:opacity-50"
                    >
                      {savingSource === src.id ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Save className="h-3.5 w-3.5" />
                      )}
                      Save
                    </button>
                  </div>
                </div>

                {/* Editable Endpoint / Mirror / Token Fields */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
                  <div className="space-y-1">
                    <label className="text-[11px] font-medium text-slate-400">
                      Base / Mirror URL
                    </label>
                    <input
                      type="url"
                      value={src.baseUrl}
                      onChange={(e) =>
                        updateLocalSource(src.id, { baseUrl: e.target.value })
                      }
                      className="h-9 w-full rounded-xl border border-[#252A34] bg-[#0B0D10] px-3 font-mono text-xs text-slate-100 focus:border-[#FF5722]/60 focus:outline-none"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] font-medium text-slate-400">
                      Image Proxy Referer Header
                    </label>
                    <input
                      type="url"
                      value={src.refererUrl}
                      onChange={(e) =>
                        updateLocalSource(src.id, { refererUrl: e.target.value })
                      }
                      className="h-9 w-full rounded-xl border border-[#252A34] bg-[#0B0D10] px-3 font-mono text-xs text-slate-100 focus:border-[#FF5722]/60 focus:outline-none"
                    />
                  </div>

                  {src.id === "mangahub" && (
                    <>
                      <div className="space-y-1">
                        <label className="text-[11px] font-medium text-slate-400">
                          GraphQL API Endpoint
                        </label>
                        <input
                          type="url"
                          value={src.apiUrl || "https://api.mghcdn.com/graphql"}
                          onChange={(e) =>
                            updateLocalSource(src.id, { apiUrl: e.target.value })
                          }
                          className="h-9 w-full rounded-xl border border-[#252A34] bg-[#0B0D10] px-3 font-mono text-xs text-slate-100 focus:border-[#FF5722]/60 focus:outline-none"
                        />
                      </div>
                      <div className="space-y-1">
                        <label className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-400">
                          <KeyRound className="h-3 w-3 text-[#FF7A50]" />
                          Optional <code className="text-[#FF7A50]">x-mhub-access</code> Token
                        </label>
                        <input
                          type="password"
                          value={src.authToken || ""}
                          onChange={(e) =>
                            updateLocalSource(src.id, { authToken: e.target.value })
                          }
                          placeholder="Paste session token from mangahub.io browser cookie..."
                          className="h-9 w-full rounded-xl border border-[#252A34] bg-[#0B0D10] px-3 font-mono text-xs text-slate-100 placeholder:text-slate-600 focus:border-[#FF5722]/60 focus:outline-none"
                        />
                      </div>
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Section 2: Default Reader Settings */}
      <section className="rounded-2xl border border-[#22262E] bg-[#12151B] p-6 space-y-6">
        <div className="flex items-center gap-2">
          <Sliders className="h-4 w-4 text-[#FF5722]" />
          <h2 className="font-display text-base font-semibold text-white">
            Default Cinema Reader Preferences
          </h2>
          <span className="ml-auto font-mono text-[10px] text-emerald-400">
            Auto-saved to PostgreSQL
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-5 text-xs">
          <div className="space-y-2">
            <label className="font-medium text-slate-300">Default Reading Mode</label>
            <select
              value={settings.readingMode}
              onChange={(e) =>
                handleSettingChange("readingMode", e.target.value as ReadingMode)
              }
              className="h-10 w-full rounded-xl border border-[#252A34] bg-[#0B0D10] px-3 text-slate-100 focus:border-[#FF5722]/60 focus:outline-none"
            >
              <option value="long_strip">Long Strip (Vertical Webtoon)</option>
              <option value="single_page">Single Page (Paged Desktop)</option>
              <option value="double_page">Double-Page Spread (Book View)</option>
            </select>
          </div>

          <div className="space-y-2">
            <label className="font-medium text-slate-300">Paged Reading Direction</label>
            <select
              value={settings.readingDirection}
              onChange={(e) =>
                handleSettingChange(
                  "readingDirection",
                  e.target.value as ReadingDirection
                )
              }
              className="h-10 w-full rounded-xl border border-[#252A34] bg-[#0B0D10] px-3 text-slate-100 focus:border-[#FF5722]/60 focus:outline-none"
            >
              <option value="rtl">Right to Left (Japanese Manga)</option>
              <option value="ltr">Left to Right (Western / Manhwa)</option>
            </select>
          </div>

          <div className="space-y-2">
            <label className="font-medium text-slate-300">Default Image Scaling</label>
            <select
              value={settings.fitMode}
              onChange={(e) =>
                handleSettingChange("fitMode", e.target.value as FitMode)
              }
              className="h-10 w-full rounded-xl border border-[#252A34] bg-[#0B0D10] px-3 text-slate-100 focus:border-[#FF5722]/60 focus:outline-none"
            >
              <option value="fit_width">Fit Width</option>
              <option value="fit_height">Fit Viewport Height</option>
              <option value="original">Original Native Size</option>
            </select>
          </div>

          <div className="space-y-2">
            <div className="flex justify-between">
              <label className="font-medium text-slate-300">Max Container Width</label>
              <span className="font-mono text-slate-400">{settings.maxWidthPx}px</span>
            </div>
            <input
              type="range"
              min={640}
              max={1600}
              step={40}
              value={settings.maxWidthPx}
              onChange={(e) =>
                handleSettingChange("maxWidthPx", Number(e.target.value))
              }
              className="koma-slider w-full"
            />
          </div>

          <div className="space-y-2">
            <div className="flex justify-between">
              <label className="font-medium text-slate-300">Preload Pages Ahead</label>
              <span className="font-mono text-slate-400">{settings.preloadCount} pages</span>
            </div>
            <input
              type="range"
              min={1}
              max={10}
              step={1}
              value={settings.preloadCount}
              onChange={(e) =>
                handleSettingChange("preloadCount", Number(e.target.value))
              }
              className="koma-slider w-full"
            />
          </div>

          <div className="space-y-2">
            <div className="flex justify-between">
              <label className="font-medium text-slate-300">Night Reading Brightness</label>
              <span className="font-mono text-slate-400">{settings.brightness}%</span>
            </div>
            <input
              type="range"
              min={50}
              max={120}
              step={5}
              value={settings.brightness}
              onChange={(e) =>
                handleSettingChange("brightness", Number(e.target.value))
              }
              className="koma-slider w-full"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-2 text-xs">
          {[
            { key: "doublePageOffset" as const, label: "Offset Cover in Spread" },
            { key: "warmTint" as const, label: "Warm Paper Tint" },
            { key: "autoHideHud" as const, label: "Auto-Hide Floating HUD" },
            { key: "showPageNumberBadge" as const, label: "Corner Page Indicator" },
          ].map((opt) => (
            <label
              key={opt.key}
              className="flex items-center justify-between gap-2 rounded-xl border border-[#22262E] bg-[#0E1116] px-3.5 py-2.5 cursor-pointer"
            >
              <span className="text-slate-300">{opt.label}</span>
              <input
                type="checkbox"
                checked={settings[opt.key]}
                onChange={(e) => handleSettingChange(opt.key, e.target.checked)}
                className="h-4 w-4 accent-[#FF5722]"
              />
            </label>
          ))}
        </div>
      </section>

      {/* Section 3: Backup & Restore + Shortcuts */}
      <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
        <section className="lg:col-span-2 rounded-2xl border border-[#22262E] bg-[#12151B] p-6 space-y-4">
          <h2 className="font-display text-base font-semibold text-white">
            Library Backup
          </h2>
          <p className="text-xs leading-relaxed text-slate-400">
            Export your entire saved library, categories, read chapters, and reader preferences to a portable JSON file, or restore an earlier backup.
          </p>
          <div className="flex flex-col gap-2.5 pt-2">
            <a
              href="/api/backup"
              download
              className="inline-flex h-10 items-center justify-center gap-2 rounded-xl border border-[#2C323E] bg-[#181C24] px-4 text-xs font-semibold text-white hover:border-[#FF5722]/60 hover:bg-[#1E232D] transition-colors"
            >
              <Download className="h-4 w-4 text-[#FF7A50]" />
              Export KomaDesk Backup (.json)
            </a>
            <input
              ref={fileInputRef}
              type="file"
              accept="application/json,.json"
              onChange={handleImportBackup}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={importing}
              className="inline-flex h-10 items-center justify-center gap-2 rounded-xl border border-[#252A34] bg-[#0E1116] px-4 text-xs font-medium text-slate-300 hover:border-[#3A4150] hover:text-white transition-colors disabled:opacity-50"
            >
              {importing ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Upload className="h-4 w-4 text-sky-400" />
              )}
              {importing ? "Restoring..." : "Import Backup (.json)"}
            </button>
          </div>
        </section>

        <section className="lg:col-span-3 rounded-2xl border border-[#22262E] bg-[#12151B] p-6 space-y-4">
          <div className="flex items-center gap-2">
            <Keyboard className="h-4 w-4 text-[#FF5722]" />
            <h2 className="font-display text-base font-semibold text-white">
              Desktop Keyboard Shortcuts
            </h2>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2 text-xs">
            {SHORTCUTS.map(([keys, desc]) => (
              <div
                key={keys}
                className="flex items-center justify-between gap-2 border-b border-[#1D2129] py-1.5"
              >
                <span className="text-slate-300 truncate">{desc}</span>
                <kbd className="shrink-0 rounded border border-[#2A2F3A] bg-[#0B0D10] px-1.5 py-0.5 font-mono text-[10px] text-[#FF7A50]">
                  {keys}
                </kbd>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
