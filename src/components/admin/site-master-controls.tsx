'use client';

/**
 * File: src/components/admin/site-master-controls.tsx
 * Purpose: Admin Console interactive client UI module for tournament, player, or treasury operations.
 * Exports: SiteMasterControls.
 * APIs: /api/v1/admin/cms, /api/v1/tournaments, /api/v1/admin/notifications/push, /api/v1/cron/cache-cl...
 * Client Component ('use client') | Hooks: useState, useRouter.
 * Scope: Mounted inside /[locale]/admin/* routes and guarded by /ffadmin or /staff-admin session access.
 * Note: Preserves existing runtime behavior cleanly without altering app logic.
 */

import { useState } from 'react';
import { toast } from 'sonner';
import {
  Rocket,
  SlidersHorizontal,
  BellRing,
  RefreshCw,
  Palette,
  Eye,
  EyeOff,
  ExternalLink,
  Save,
  Type,
  Wrench,
  Power,
} from 'lucide-react';
import { useRouter } from '@/i18n/navigation';
import type { SiteSettings, Tournament } from '@/types/database';
import { ConfirmActionDialog } from '@/components/admin/confirm-action-dialog';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';

const THEME_QUICK_PRESETS = [
  {
    name: 'Booyah Inferno',
    primaryColor: '#FF7A00',
    secondaryColor: '#FFB800',
    accentColor: '#FF2E4C',
    backgroundColor: '#08090F',
    surfaceColor: '#131622',
  },
  {
    name: 'Electric Cyber',
    primaryColor: '#00D2FF',
    secondaryColor: '#8B5CF6',
    accentColor: '#22D3EE',
    backgroundColor: '#060913',
    surfaceColor: '#0F172A',
  },
  {
    name: 'Crimson Redzone',
    primaryColor: '#F43F5E',
    secondaryColor: '#F59E0B',
    accentColor: '#FB7185',
    backgroundColor: '#0B060D',
    surfaceColor: '#1B1020',
  },
  {
    name: 'Emerald Tactical',
    primaryColor: '#10B981',
    secondaryColor: '#FFB800',
    accentColor: '#34D399',
    backgroundColor: '#050D0B',
    surfaceColor: '#0B1D19',
  },
];

const FONT_PRESETS: Array<{
  id: SiteSettings['theme_config']['typography'];
  label: string;
}> = [
  { id: 'inter-rajdhani', label: 'Oxanium + Outfit (Tactical Esports)' },
  { id: 'space-grotesk', label: 'Orbitron + Space Grotesk (Cyber HUD)' },
  { id: 'system-esports', label: 'Chakra Petch + Outfit (Pro Arena)' },
];

const SECTION_LABELS: Record<string, string> = {
  hero: 'Hero Banner',
  stats: 'Live Counters',
  registration_open: 'Open Tournaments',
  live_matches: 'Live Lobbies',
  upcoming: 'Upcoming Slots',
  featured: 'Featured Spotlight',
  top_players: 'Leaderboard Preview',
  champions: 'Champions Hall',
  how_it_works: 'Rules & Steps',
  announcements: 'Announcements',
  faq: 'FAQ Accordion',
  contact: 'Support Contact',
};

export function SiteMasterControls({
  initialSettings,
  tournaments,
}: {
  initialSettings: SiteSettings;
  tournaments: Array<Pick<Tournament, 'id' | 'title_en' | 'slug' | 'status'>>;
}) {
  const router = useRouter();
  const [settings, setSettings] = useState<SiteSettings>(initialSettings);
  const [broadcastTitle, setBroadcastTitle] = useState('');
  const [broadcastMsg, setBroadcastMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirmState, setConfirmState] = useState<{
    title: string;
    description: string;
    confirmLabel: string;
    variant: 'danger' | 'warning' | 'primary';
    onConfirm: () => Promise<void>;
  } | null>(null);

  const saveSiteChanges = async (mode: 'draft' | 'publish', nextSettings: SiteSettings = settings) => {
    setBusy(true);
    try {
      const res = await fetch('/api/v1/admin/cms', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode, settings: nextSettings }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || 'Could not save site controls');
        return;
      }
      toast.success(mode === 'draft' ? 'Site settings saved as Draft!' : 'Whole site updated & published live!');
      router.refresh();
    } finally {
      setBusy(false);
    }
  };

  const toggleSection = (sectionId: string) => {
    setSettings((prev) => ({
      ...prev,
      homepage_config: {
        ...prev.homepage_config,
        sections: prev.homepage_config.sections.map((s) =>
          s.id === sectionId ? { ...s, visible: !s.visible } : s
        ),
      },
    }));
  };

  const toggleTournamentReg = async (tId: string, nextStatus: Tournament['status']) => {
    setBusy(true);
    try {
      const res = await fetch('/api/v1/tournaments', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: tId, status: nextStatus }),
      });
      if (!res.ok) {
        toast.error('Could not update tournament status');
        return;
      }
      toast.success(`Tournament status set to ${nextStatus}`);
      router.refresh();
    } finally {
      setBusy(false);
    }
  };

  const sendQuickBroadcast = async () => {
    if (broadcastTitle.trim().length < 2 || broadcastMsg.trim().length < 4) {
      toast.error('Enter both broadcast title & message.');
      return;
    }
    setBusy(true);
    try {
      const res = await fetch('/api/v1/admin/notifications/push', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'broadcast',
          targetScope: 'all',
          titleEn: broadcastTitle.trim(),
          messageEn: broadcastMsg.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || 'Broadcast failed');
        return;
      }
      toast.success(`Alert sent to ${data.notifiedUsers} active player(s)!`);
      setBroadcastTitle('');
      setBroadcastMsg('');
    } finally {
      setBusy(false);
    }
  };

  const runCachePurge = async () => {
    setBusy(true);
    try {
      const res = await fetch('/api/v1/cron/cache-cleanup', { method: 'POST' });
      if (!res.ok) {
        toast.error('Cache clear failed');
        return;
      }
      toast.success('Site cache & 10-day retention tags cleared!');
      router.refresh();
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card className="border-cyan-400/35 bg-slate-950/85 shadow-xl">
      <CardHeader className="z-20 flex flex-row flex-wrap items-center justify-between gap-4 rounded-t-2xl border-b border-slate-800/80 bg-slate-950/95 pb-4 backdrop-blur lg:sticky lg:top-16">
        <div>
          <CardTitle className="flex items-center gap-2 text-lg text-cyan-300 sm:text-xl">
            <SlidersHorizontal className="h-5 w-5" />
            <span>100% Site Master Control Switchboard</span>
          </CardTitle>
          <CardDescription className="mt-1">
            Control live site branding, ticker bar, homepage section visibility, theme presets, tournament registration toggles, alerts &amp; cache from one panel.
          </CardDescription>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" variant="outline" className="h-8 whitespace-nowrap" asChild>
            <a href="/en" target="_blank" rel="noopener noreferrer">
              <ExternalLink className="h-3.5 w-3.5" /> View Live Site
            </a>
          </Button>
          <Button
            size="sm"
            variant="outline"
            className="h-8 whitespace-nowrap"
            disabled={busy}
            onClick={() =>
              setConfirmState({
                title: 'Run 10-Day Cache & Transient Cleanup?',
                description:
                  'Clears read notifications older than 10 days and refreshes all public website caches. Balances and ledgers remain intact.',
                confirmLabel: 'Confirm & Clear Cache',
                variant: 'warning',
                onConfirm: async () => {
                  await runCachePurge();
                },
              })
            }
          >
            <RefreshCw className="h-3.5 w-3.5 text-cyan-300" /> Clear Cache (10d)
          </Button>
          <Button
            size="sm"
            variant="secondary"
            className="h-8 whitespace-nowrap"
            disabled={busy}
            onClick={() => void saveSiteChanges('draft')}
          >
            <Save className="h-3.5 w-3.5 text-amber-300" /> Save Draft
          </Button>
          <Button
            size="sm"
            className="h-8 whitespace-nowrap"
            disabled={busy}
            onClick={() =>
              setConfirmState({
                title: 'Confirm & Publish Whole Site Controls?',
                description:
                  'Your selected theme skin, typography, ticker bar, and homepage visibility settings will go live immediately.',
                confirmLabel: 'Confirm & Publish Live',
                variant: 'primary',
                onConfirm: async () => {
                  await saveSiteChanges('publish');
                },
              })
            }
          >
            <Rocket className="h-3.5 w-3.5" /> Confirm &amp; Publish Live
          </Button>
        </div>
      </CardHeader>

      <CardContent className="space-y-6 pt-5">
        {/* Maintenance Mode Switch */}
        <div
          className={`rounded-2xl border p-4 transition-colors ${
            settings.homepage_config.maintenance?.enabled
              ? 'border-rose-500/50 bg-rose-500/10'
              : 'border-emerald-500/35 bg-emerald-500/5'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div
                className={`flex h-10 w-10 items-center justify-center rounded-xl border ${
                  settings.homepage_config.maintenance?.enabled
                    ? 'border-rose-400/50 bg-rose-500/20 text-rose-300'
                    : 'border-emerald-400/40 bg-emerald-500/15 text-emerald-300'
                }`}
              >
                <Wrench className="h-5 w-5" />
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <p className="text-sm font-bold text-white">Site Under Maintenance Mode</p>
                  <Badge variant={settings.homepage_config.maintenance?.enabled ? 'danger' : 'success'}>
                    {settings.homepage_config.maintenance?.enabled ? 'MAINTENANCE ON' : 'SITE LIVE'}
                  </Badge>
                </div>
                <p className="text-xs text-slate-300">
                  Turn ON anytime during updates/server upgrades. Public visitors see the Maintenance page while Admin Console (/en/admin &amp; /en/ffadmin) stays unlocked for you.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button size="sm" variant="outline" asChild>
                <a href="/en/maintenance" target="_blank" rel="noopener noreferrer">
                  <ExternalLink className="h-3.5 w-3.5" /> Preview Page
                </a>
              </Button>
              <Button
                size="sm"
                variant={settings.homepage_config.maintenance?.enabled ? 'default' : 'destructive'}
                disabled={busy}
                onClick={() => {
                  const currentlyOn = Boolean(settings.homepage_config.maintenance?.enabled);
                  const nextMaintenance = {
                    enabled: !currentlyOn,
                    titleEn:
                      settings.homepage_config.maintenance?.titleEn || 'Squad War Arena Under Maintenance',
                    titleHi:
                      settings.homepage_config.maintenance?.titleHi || 'Squad War एरिना मेंटेनेंस पर है',
                    messageEn:
                      settings.homepage_config.maintenance?.messageEn ||
                      'We are upgrading custom room servers and security checks. All balances and registrations are 100% safe.',
                    messageHi:
                      settings.homepage_config.maintenance?.messageHi ||
                      'हम कस्टम रूम सर्वर और सुरक्षा अपग्रेड कर रहे हैं। सभी बैलेंस और रजिस्ट्रेशन सुरक्षित हैं।',
                    etaText: settings.homepage_config.maintenance?.etaText || 'Back online shortly',
                  };
                  const nextSettings: SiteSettings = {
                    ...settings,
                    homepage_config: {
                      ...settings.homepage_config,
                      maintenance: nextMaintenance,
                    },
                  };
                  setConfirmState({
                    title: currentlyOn ? 'Turn OFF Maintenance & Reopen Live Site?' : 'Turn ON Site Maintenance Mode?',
                    description: currentlyOn
                      ? 'Public visitors will immediately regain access to the entire Squad War website.'
                      : 'Public visitors will immediately see the Under Maintenance page. Your Admin Console & /ffadmin remain fully accessible.',
                    confirmLabel: currentlyOn ? 'Confirm & Reopen Site' : 'Confirm & Enable Maintenance',
                    variant: currentlyOn ? 'primary' : 'danger',
                    onConfirm: async () => {
                      setSettings(nextSettings);
                      await saveSiteChanges('publish', nextSettings);
                    },
                  });
                }}
              >
                <Power className="h-3.5 w-3.5" />
                <span>
                  {settings.homepage_config.maintenance?.enabled
                    ? 'Turn OFF Maintenance (Go Live)'
                    : 'Turn ON Maintenance Mode'}
                </span>
              </Button>
            </div>
          </div>

          <div className="mt-3 grid gap-2.5 sm:grid-cols-3">
            <Input
              value={settings.homepage_config.maintenance?.titleEn ?? 'Squad War Arena Under Maintenance'}
              onChange={(e) =>
                setSettings((p) => ({
                  ...p,
                  homepage_config: {
                    ...p.homepage_config,
                    maintenance: {
                      enabled: Boolean(p.homepage_config.maintenance?.enabled),
                      titleEn: e.target.value,
                      titleHi: p.homepage_config.maintenance?.titleHi ?? 'Squad War एरिना मेंटेनेंस पर है',
                      messageEn:
                        p.homepage_config.maintenance?.messageEn ??
                        'We are upgrading custom room servers and security checks.',
                      messageHi:
                        p.homepage_config.maintenance?.messageHi ??
                        'हम कस्टम रूम सर्वर और सुरक्षा अपग्रेड कर रहे हैं।',
                      etaText: p.homepage_config.maintenance?.etaText ?? 'Back online shortly',
                    },
                  },
                }))
              }
              placeholder="Maintenance Title (EN)"
            />
            <Input
              value={
                settings.homepage_config.maintenance?.messageEn ??
                'We are upgrading custom room servers and security checks.'
              }
              onChange={(e) =>
                setSettings((p) => ({
                  ...p,
                  homepage_config: {
                    ...p.homepage_config,
                    maintenance: {
                      enabled: Boolean(p.homepage_config.maintenance?.enabled),
                      titleEn:
                        p.homepage_config.maintenance?.titleEn ?? 'Squad War Arena Under Maintenance',
                      titleHi: p.homepage_config.maintenance?.titleHi ?? 'Squad War एरिना मेंटेनेंस पर है',
                      messageEn: e.target.value,
                      messageHi:
                        p.homepage_config.maintenance?.messageHi ??
                        'हम कस्टम रूम सर्वर और सुरक्षा अपग्रेड कर रहे हैं।',
                      etaText: p.homepage_config.maintenance?.etaText ?? 'Back online shortly',
                    },
                  },
                }))
              }
              placeholder="Maintenance Message (EN)"
            />
            <Input
              value={settings.homepage_config.maintenance?.etaText ?? 'Back online shortly'}
              onChange={(e) =>
                setSettings((p) => ({
                  ...p,
                  homepage_config: {
                    ...p.homepage_config,
                    maintenance: {
                      enabled: Boolean(p.homepage_config.maintenance?.enabled),
                      titleEn:
                        p.homepage_config.maintenance?.titleEn ?? 'Squad War Arena Under Maintenance',
                      titleHi: p.homepage_config.maintenance?.titleHi ?? 'Squad War एरिना मेंटेनेंस पर है',
                      messageEn:
                        p.homepage_config.maintenance?.messageEn ??
                        'We are upgrading custom room servers and security checks.',
                      messageHi:
                        p.homepage_config.maintenance?.messageHi ??
                        'हम कस्टम रूम सर्वर और सुरक्षा अपग्रेड कर रहे हैं।',
                      etaText: e.target.value,
                    },
                  },
                }))
              }
              placeholder="Estimated Return (e.g. Back in 30 mins)"
            />
          </div>
        </div>

        {/* Row 1: Site Identity, Ticker, Theme Presets */}
        <div className="grid gap-4 lg:grid-cols-3">
          <div className="space-y-2 rounded-xl border border-slate-800 bg-slate-900/50 p-3.5">
            <Label className="text-xs text-slate-300">Website Name &amp; Spotlight Slug</Label>
            <Input
              value={settings.site_name}
              onChange={(e) => setSettings((p) => ({ ...p, site_name: e.target.value }))}
              placeholder="Squad War"
            />
            <Input
              value={settings.homepage_config.featuredTournamentSlug ?? ''}
              onChange={(e) =>
                setSettings((p) => ({
                  ...p,
                  homepage_config: { ...p.homepage_config, featuredTournamentSlug: e.target.value },
                }))
              }
              placeholder="Featured spotlight slug (optional)"
              className="text-xs"
            />
          </div>

          <div className="space-y-2 rounded-xl border border-slate-800 bg-slate-900/50 p-3.5">
            <div className="flex items-center justify-between">
              <Label className="text-xs text-slate-300">Live Arena Ticker Bar</Label>
              <button
                type="button"
                onClick={() =>
                  setSettings((p) => ({
                    ...p,
                    homepage_config: { ...p.homepage_config, showTicker: !p.homepage_config.showTicker },
                  }))
                }
                className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold cursor-pointer ${
                  settings.homepage_config.showTicker
                    ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/40'
                    : 'bg-slate-800 text-slate-400 border border-slate-700'
                }`}
              >
                {settings.homepage_config.showTicker ? 'TICKER ON' : 'TICKER OFF'}
              </button>
            </div>
            <Input
              value={settings.homepage_config.tickerTextEn ?? ''}
              onChange={(e) =>
                setSettings((p) => ({
                  ...p,
                  homepage_config: { ...p.homepage_config, tickerTextEn: e.target.value },
                }))
              }
              placeholder="Announcement bar text..."
            />
          </div>

          <div className="space-y-2 rounded-xl border border-slate-800 bg-slate-900/50 p-3.5">
            <Label className="flex items-center gap-1.5 text-xs text-slate-300">
              <Palette className="h-3.5 w-3.5 text-amber-300" /> Theme Skin &amp; Attractive Gaming Font
            </Label>
            <div className="grid grid-cols-2 gap-1.5">
              {THEME_QUICK_PRESETS.map((preset) => (
                <button
                  key={preset.name}
                  type="button"
                  onClick={() => {
                    const next: SiteSettings = {
                      ...settings,
                      theme_config: {
                        ...settings.theme_config,
                        primaryColor: preset.primaryColor,
                        secondaryColor: preset.secondaryColor,
                        accentColor: preset.accentColor,
                        backgroundColor: preset.backgroundColor,
                        surfaceColor: preset.surfaceColor,
                      },
                    };
                    setSettings(next);
                    setConfirmState({
                      title: `Apply "${preset.name}" Theme Skin?`,
                      description: 'This updates primary colors across all public and dashboard views immediately.',
                      confirmLabel: 'Confirm & Apply Skin',
                      variant: 'primary',
                      onConfirm: async () => {
                        await saveSiteChanges('publish', next);
                      },
                    });
                  }}
                  className="flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-950/70 px-2.5 py-1.5 text-[11px] font-semibold text-slate-200 hover:border-amber-400 cursor-pointer"
                >
                  <span
                    className="h-2.5 w-2.5 shrink-0 rounded-full"
                    style={{ backgroundColor: preset.primaryColor }}
                  />
                  <span className="truncate">{preset.name}</span>
                </button>
              ))}
            </div>
            <div className="pt-1">
              <Label className="mb-1 flex items-center gap-1 text-[11px] text-cyan-300">
                <Type className="h-3 w-3" /> Font Style
              </Label>
              <select
                value={settings.theme_config.typography}
                onChange={(e) => {
                  const nextFont = e.target.value as SiteSettings['theme_config']['typography'];
                  const next: SiteSettings = {
                    ...settings,
                    theme_config: { ...settings.theme_config, typography: nextFont },
                  };
                  setSettings(next);
                  setConfirmState({
                    title: 'Apply New Typography Font Style?',
                    description: 'Switch the website display & body fonts across all pages immediately.',
                    confirmLabel: 'Confirm & Apply Font',
                    variant: 'primary',
                    onConfirm: async () => {
                      await saveSiteChanges('publish', next);
                    },
                  });
                }}
                className="h-8 w-full rounded-lg border border-slate-700 bg-slate-950 px-2 text-xs text-white"
              >
                {FONT_PRESETS.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.label}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>

        {/* Row 2: Homepage Sections On/Off Matrix */}
        <div className="space-y-2 rounded-xl border border-slate-800 bg-slate-900/40 p-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-bold uppercase tracking-wider text-slate-300">
              Website Section Visibility Switches (Click to Show / Hide + Publish)
            </p>
            <Badge variant="muted">Click Publish Above to Apply</Badge>
          </div>
          <div className="flex flex-wrap gap-2">
            {settings.homepage_config.sections.map((sec) => (
              <button
                key={sec.id}
                type="button"
                onClick={() => toggleSection(sec.id)}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition cursor-pointer ${
                  sec.visible
                    ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-200'
                    : 'border-slate-700 bg-slate-950/60 text-slate-500'
                }`}
              >
                {sec.visible ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
                <span>{SECTION_LABELS[sec.id] ?? sec.id}</span>
              </button>
            ))}
          </div>
        </div>

        {/* Row 3: Quick Tournament Status + 1-Click Broadcast */}
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="space-y-2 rounded-xl border border-slate-800 bg-slate-900/40 p-3.5">
            <p className="text-xs font-bold uppercase tracking-wider text-amber-300">
              Quick Tournament Registration Switches
            </p>
            {tournaments.length === 0 ? (
              <p className="text-xs text-slate-500">No tournaments created yet.</p>
            ) : (
              <div className="max-h-36 space-y-1.5 overflow-y-auto pr-1">
                {tournaments.slice(0, 6).map((t) => (
                  <div
                    key={t.id}
                    className="flex items-center justify-between gap-2 rounded-lg bg-slate-950/70 px-3 py-1.5 text-xs"
                  >
                    <span className="truncate font-medium text-white">{t.title_en}</span>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <Badge variant={t.status === 'registration_open' ? 'success' : 'muted'}>
                        {t.status}
                      </Badge>
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={busy}
                        className="h-7 px-2 text-[11px]"
                        onClick={() => {
                          const nextStatus =
                            t.status === 'registration_open' ? 'registration_closed' : 'registration_open';
                          setConfirmState({
                            title: `${nextStatus === 'registration_open' ? 'Open' : 'Close'} Tournament Registration?`,
                            description: `Change "${t.title_en}" status to ${nextStatus}.`,
                            confirmLabel: 'Confirm & Save',
                            variant: nextStatus === 'registration_closed' ? 'warning' : 'primary',
                            onConfirm: async () => {
                              await toggleTournamentReg(t.id, nextStatus);
                            },
                          });
                        }}
                      >
                        {t.status === 'registration_open' ? 'Close' : 'Open'}
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="space-y-2 rounded-xl border border-slate-800 bg-slate-900/40 p-3.5">
            <p className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-violet-300">
              <BellRing className="h-3.5 w-3.5" /> 1-Click Global Player Alert / Push Broadcast
            </p>
            <div className="flex flex-col gap-2 sm:flex-row">
              <Input
                value={broadcastTitle}
                onChange={(e) => setBroadcastTitle(e.target.value)}
                placeholder="Alert Title (e.g. Custom Room Live!)"
                className="sm:w-1/2"
              />
              <Input
                value={broadcastMsg}
                onChange={(e) => setBroadcastMsg(e.target.value)}
                placeholder="Short message to all active players..."
                className="sm:w-1/2"
              />
            </div>
            <Button
              size="sm"
              variant="secondary"
              disabled={busy}
              onClick={() => {
                if (broadcastTitle.trim().length < 2 || broadcastMsg.trim().length < 4) {
                  toast.error('Enter both broadcast title & message.');
                  return;
                }
                setConfirmState({
                  title: 'Broadcast Alert to ALL Active Players?',
                  description: `Title: "${broadcastTitle.trim()}" — This sends an instant In-App & Web Push alert to all active players.`,
                  confirmLabel: 'Confirm & Send Broadcast',
                  variant: 'warning',
                  onConfirm: async () => {
                    await sendQuickBroadcast();
                  },
                });
              }}
            >
              <BellRing className="h-3.5 w-3.5 text-violet-300" /> Broadcast Alert to All Players
            </Button>
          </div>
        </div>
      </CardContent>

      <ConfirmActionDialog
        open={Boolean(confirmState)}
        title={confirmState?.title ?? ''}
        description={confirmState?.description ?? ''}
        confirmLabel={confirmState?.confirmLabel}
        variant={confirmState?.variant}
        busy={busy}
        onCancel={() => setConfirmState(null)}
        onConfirm={async () => {
          if (!confirmState) return;
          await confirmState.onConfirm();
          setConfirmState(null);
        }}
      />
    </Card>
  );
}
