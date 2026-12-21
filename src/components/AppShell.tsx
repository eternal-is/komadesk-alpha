"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Compass,
  Flame,
  Library,
  Globe,
  Bell,
  History,
  Settings,
  Search,
  PanelLeftClose,
  PanelLeftOpen,
  Link2,
  Menu,
  X,
} from "lucide-react";
import { SOURCE_META, type SourceId } from "@/lib/types";
import { CommandPalette } from "./CommandPalette";

interface SourceStatusChip {
  id: SourceId;
  badgeCode: string;
  name: string;
  status: string;
  enabled: boolean;
  lastLatencyMs: number | null;
}

const NAV_ITEMS = [
  { href: "/", label: "Discover", icon: Compass },
  { href: "/featured", label: "Featured", icon: Flame },
  { href: "/library", label: "Library", icon: Library },
  { href: "/browse", label: "Browse Sources", icon: Globe },
  { href: "/updates", label: "Updates", icon: Bell },
  { href: "/history", label: "History", icon: History },
  { href: "/settings", label: "Sources & Settings", icon: Settings },
];

function KomaLogo({ compact }: { compact?: boolean }) {
  return (
    <Link href="/" className="flex items-center gap-2.5 min-w-0 group">
      <div className="relative flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#FF5722] shadow-lg shadow-[#FF5722]/20 transition-transform group-hover:scale-[1.03]">
        {/* Crisp geometric manga koma-panel + katana slash mark */}
        <svg
          width="18"
          height="18"
          viewBox="0 0 24 24"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          aria-hidden="true"
        >
          <rect x="3" y="3" width="7.5" height="9" rx="1.2" fill="#0B0D10" />
          <rect x="13" y="3" width="8" height="5.5" rx="1.2" fill="#0B0D10" />
          <rect x="3" y="14.5" width="7.5" height="6.5" rx="1.2" fill="#0B0D10" />
          <path d="M13 11L21 11V21H13V11Z" fill="#0B0D10" />
          <path d="M10.5 21L21.5 2.5" stroke="#FFFFFF" strokeWidth="2.1" strokeLinecap="round" />
        </svg>
      </div>
      {!compact && (
        <div className="flex flex-col min-w-0">
          <span className="font-display text-[15px] font-bold tracking-tight text-white leading-none">
            Koma<span className="text-[#FF5722]">Desk</span>
          </span>
          <span className="text-[10px] font-mono uppercase tracking-widest text-slate-500 mt-0.5">
            Desktop Reader
          </span>
        </div>
      )}
    </Link>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const isReaderRoute = pathname?.startsWith("/read/");

  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [paletteMode, setPaletteMode] = useState<"search" | "url">("search");
  const [sources, setSources] = useState<SourceStatusChip[]>([]);
  const [unreadTotal, setUnreadTotal] = useState<number>(0);

  // Global keyboard shortcuts: Ctrl/Cmd+K -> spotlight, Ctrl/Cmd+B -> sidebar toggle
  useEffect(() => {
    if (isReaderRoute) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteMode("search");
        setPaletteOpen((prev) => !prev);
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "b") {
        e.preventDefault();
        setCollapsed((prev) => !prev);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isReaderRoute]);

  // Fetch source health dots + unread count cleanly
  useEffect(() => {
    if (isReaderRoute) return;
    let cancelled = false;

    const loadMeta = async () => {
      try {
        const [srcRes, libRes] = await Promise.all([
          fetch("/api/sources"),
          fetch("/api/library"),
        ]);
        if (!cancelled && srcRes.ok) {
          const d = (await srcRes.json()) as { sources?: SourceStatusChip[] };
          if (d.sources) setSources(d.sources);
        }
        if (!cancelled && libRes.ok) {
          const d = (await libRes.json()) as { totalUnread?: number };
          if (typeof d.totalUnread === "number") setUnreadTotal(d.totalUnread);
        }
      } catch {
        // silent
      }
    };

    loadMeta();
    return () => {
      cancelled = true;
    };
  }, [pathname, isReaderRoute]);

  // Mobile drawer closes directly when clicking any nav Link below

  // Full distraction-free canvas on /read/...
  if (isReaderRoute) {
    return <>{children}</>;
  }

  const isNavActive = (href: string) => {
    if (href === "/") return pathname === "/";
    return pathname === href || pathname?.startsWith(`${href}/`);
  };

  return (
    <div className="flex min-h-screen w-full bg-[#0B0D10] text-slate-100">
      {/* Desktop Persistent Left Rail */}
      <aside
        className={`hidden md:flex fixed inset-y-0 left-0 z-40 flex-col border-r border-[#22262E] bg-[#101216] transition-[width] duration-200 ${
          collapsed ? "w-[68px]" : "w-[228px]"
        }`}
      >
        {/* Brand Header */}
        <div
          className={`flex h-14 items-center border-b border-[#1D2129] ${
            collapsed ? "justify-center px-2" : "justify-between px-4"
          }`}
        >
          <KomaLogo compact={collapsed} />
          {!collapsed && (
            <button
              type="button"
              onClick={() => setCollapsed(true)}
              className="rounded-lg p-1.5 text-slate-500 hover:bg-[#1B1F27] hover:text-slate-200 transition-colors"
              title="Collapse sidebar (Ctrl+B)"
              aria-label="Collapse sidebar"
            >
              <PanelLeftClose className="h-4 w-4" />
            </button>
          )}
        </div>

        {/* Navigation Links */}
        <nav className="flex-1 space-y-1 overflow-y-auto px-2.5 py-3">
          {collapsed && (
            <button
              type="button"
              onClick={() => setCollapsed(false)}
              className="mb-2 flex w-full items-center justify-center rounded-lg p-2 text-slate-500 hover:bg-[#1B1F27] hover:text-slate-200 transition-colors"
              title="Expand sidebar (Ctrl+B)"
              aria-label="Expand sidebar"
            >
              <PanelLeftOpen className="h-4 w-4" />
            </button>
          )}

          {!collapsed && (
            <p className="px-2.5 pb-1 text-[10px] font-semibold uppercase tracking-widest text-slate-500">
              Workspace
            </p>
          )}

          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = isNavActive(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                title={collapsed ? item.label : undefined}
                className={`relative flex items-center gap-3 rounded-xl px-2.5 py-2.5 text-[13px] font-medium transition-all ${
                  collapsed ? "justify-center" : ""
                } ${
                  active
                    ? "bg-[#1B1F27] text-white shadow-sm shadow-black/20"
                    : "text-slate-400 hover:bg-[#161920] hover:text-slate-100"
                }`}
              >
                {active && (
                  <span className="absolute left-0 top-2 bottom-2 w-[3px] rounded-r-full bg-[#FF5722]" />
                )}
                <Icon
                  className={`h-[18px] w-[18px] shrink-0 ${
                    active ? "text-[#FF5722]" : "text-slate-400"
                  }`}
                />
                {!collapsed && <span className="flex-1 truncate">{item.label}</span>}
                {!collapsed && item.href === "/library" && unreadTotal > 0 && (
                  <span className="rounded-md bg-[#FF5722]/15 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[#FF7A50]">
                    {unreadTotal}
                  </span>
                )}
              </Link>
            );
          })}

          {/* Direct Source Shortcuts */}
          {!collapsed && (
            <div className="pt-5">
              <p className="px-2.5 pb-1.5 text-[10px] font-semibold uppercase tracking-widest text-slate-500">
                Active Sources
              </p>
              <div className="space-y-1">
                {(["mangahub", "mangageko", "mangakatana"] as SourceId[]).map((sid) => {
                  const meta = SOURCE_META[sid];
                  const liveInfo = sources.find((s) => s.id === sid);
                  const statusLabel =
                    liveInfo?.status === "online"
                      ? "LIVE"
                      : liveInfo?.status === "cached"
                        ? "CACHE"
                        : liveInfo?.status === "degraded"
                          ? "LIMIT"
                          : "IDLE";
                  return (
                    <Link
                      key={sid}
                      href={`/browse?source=${sid}`}
                      className="flex items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-xs text-slate-400 hover:bg-[#161920] hover:text-slate-100 transition-colors"
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <span className={`h-2 w-2 rounded-full shrink-0 ${meta.dotClass}`} />
                        <span className="truncate font-medium">{meta.name}</span>
                      </span>
                      <span
                        className={`font-mono text-[9px] uppercase tracking-wider px-1.5 py-0.5 rounded ${
                          liveInfo?.status === "online"
                            ? "bg-emerald-500/10 text-emerald-400"
                            : "bg-slate-800 text-slate-400"
                        }`}
                      >
                        {statusLabel}
                      </span>
                    </Link>
                  );
                })}
              </div>
            </div>
          )}
        </nav>

        {/* Bottom Shortcut Strip */}
        <div className="border-t border-[#1D2129] p-2.5">
          {collapsed ? (
            <div className="flex flex-col items-center gap-1.5 py-1">
              {(["mangahub", "mangageko", "mangakatana"] as SourceId[]).map((sid) => (
                <span
                  key={sid}
                  title={SOURCE_META[sid].name}
                  className={`h-2 w-2 rounded-full ${SOURCE_META[sid].dotClass}`}
                />
              ))}
            </div>
          ) : (
            <button
              type="button"
              onClick={() => {
                setPaletteMode("search");
                setPaletteOpen(true);
              }}
              className="flex w-full items-center justify-between rounded-xl border border-[#22262E] bg-[#14171C] px-3 py-2 text-xs text-slate-400 hover:border-[#343B49] hover:text-slate-200 transition-colors"
            >
              <span className="flex items-center gap-2">
                <Search className="h-3.5 w-3.5" />
                Quick Search
              </span>
              <kbd className="rounded border border-[#2A2F3A] bg-[#0B0D10] px-1.5 py-0.5 font-mono text-[10px] text-slate-400">
                ⌘K
              </kbd>
            </button>
          )}
        </div>
      </aside>

      {/* Mobile Slide-out Drawer */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-50 md:hidden bg-black/70 backdrop-blur-sm"
          onClick={() => setMobileOpen(false)}
        >
          <aside
            className="flex h-full w-64 flex-col border-r border-[#22262E] bg-[#101216]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex h-14 items-center justify-between border-b border-[#1D2129] px-4">
              <KomaLogo />
              <button
                type="button"
                onClick={() => setMobileOpen(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <nav className="flex-1 space-y-1 p-3">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = isNavActive(item.href);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => setMobileOpen(false)}
                    className={`flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium ${
                      active
                        ? "bg-[#1B1F27] text-white"
                        : "text-slate-400 hover:bg-[#161920] hover:text-white"
                    }`}
                  >
                    <Icon className={`h-4 w-4 ${active ? "text-[#FF5722]" : ""}`} />
                    {item.label}
                  </Link>
                );
              })}
            </nav>
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div
        className={`flex min-w-0 flex-1 flex-col transition-[margin] duration-200 ${
          collapsed ? "md:ml-[68px]" : "md:ml-[228px]"
        }`}
      >
        {/* Sleek Sticky Top Utility Bar */}
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-3 border-b border-[#22262E]/80 bg-[#0B0D10]/85 px-4 sm:px-6 backdrop-blur-md">
          <div className="flex items-center gap-3 flex-1 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="md:hidden rounded-lg p-1.5 text-slate-400 hover:bg-[#1B1F27] hover:text-white"
              aria-label="Open menu"
            >
              <Menu className="h-5 w-5" />
            </button>

            <button
              type="button"
              onClick={() => {
                setPaletteMode("search");
                setPaletteOpen(true);
              }}
              className="flex h-9 w-full max-w-md items-center gap-2.5 rounded-xl border border-[#22262E] bg-[#13161B] px-3 text-left text-xs sm:text-[13px] text-slate-400 hover:border-[#343B49] hover:text-slate-200 transition-colors"
            >
              <Search className="h-4 w-4 text-slate-500 shrink-0" />
              <span className="flex-1 truncate">
                Search MangaHub, MangaGeko, MangaKatana...
              </span>
              <kbd className="hidden sm:inline-flex items-center rounded border border-[#2A2F3A] bg-[#0B0D10] px-1.5 py-0.5 font-mono text-[10px] text-slate-500">
                Ctrl K
              </kbd>
            </button>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                setPaletteMode("url");
                setPaletteOpen(true);
              }}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[#22262E] bg-[#13161B] px-3 text-xs font-medium text-slate-300 hover:border-[#FF5722]/50 hover:text-white transition-colors whitespace-nowrap"
              title="Open any manga directly by pasting its URL"
            >
              <Link2 className="h-3.5 w-3.5 text-[#FF7A50]" />
              <span className="hidden sm:inline">Open URL</span>
            </button>

            <Link
              href="/settings"
              className="hidden lg:inline-flex h-9 items-center gap-2 rounded-xl border border-[#22262E] bg-[#13161B] px-3 text-xs text-slate-400 hover:border-[#343B49] hover:text-slate-200 transition-colors whitespace-nowrap"
              title="Source connectivity status"
            >
              {(["mangahub", "mangageko", "mangakatana"] as SourceId[]).map((sid) => {
                const info = sources.find((s) => s.id === sid);
                return (
                  <span key={sid} className="inline-flex items-center gap-1 font-mono text-[10px]">
                    <span
                      className={`h-1.5 w-1.5 rounded-full ${
                        info?.status === "offline"
                          ? "bg-rose-500"
                          : SOURCE_META[sid].dotClass
                      }`}
                    />
                    {SOURCE_META[sid].badgeCode}
                  </span>
                );
              })}
            </Link>
          </div>
        </header>

        {/* Page Container */}
        <main className="flex-1 min-w-0">{children}</main>
      </div>

      {/* Global Raycast-style Command Palette */}
      <CommandPalette
        open={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        initialMode={paletteMode}
      />
    </div>
  );
}
