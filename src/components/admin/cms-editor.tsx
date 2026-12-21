'use client';

/**
 * File: src/components/admin/cms-editor.tsx
 * Purpose: Admin Console interactive client UI module for tournament, player, or treasury operations.
 * Exports: CmsWebsiteEditor.
 * APIs: /api/v1/admin/cms.
 * Client Component ('use client') | Hooks: useState, useRouter.
 * Scope: Mounted inside /[locale]/admin/* routes and guarded by /ffadmin or /staff-admin session access.
 * Note: Preserves existing runtime behavior cleanly without altering app logic.
 */

import { useState } from 'react';
import { toast } from 'sonner';
import {
  Paintbrush,
  Eye,
  Save,
  Rocket,
  ArrowUp,
  ArrowDown,
  Plus,
  Trash2,
  RotateCcw,
  Sparkles,
} from 'lucide-react';
import { useLocale } from 'next-intl';
import { useRouter } from '@/i18n/navigation';
import type { SiteSettings, SiteThemeConfig } from '@/types/database';
import { DEFAULT_SITE_SETTINGS } from '@/features/website-editor/defaults';
import { ARENAX_POSTER_PRESETS } from '@/lib/utilities/posters';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Button } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';

const THEME_PRESETS: Array<{ name: string; config: Partial<SiteThemeConfig> }> = [
  {
    name: 'Booyah Inferno (Free Fire Default)',
    config: {
      primaryColor: '#FF7A00',
      secondaryColor: '#FFB800',
      accentColor: '#FF2E4C',
      backgroundColor: '#08090F',
      surfaceColor: '#131622',
    },
  },
  {
    name: 'Electric Cyber',
    config: {
      primaryColor: '#00D2FF',
      secondaryColor: '#8B5CF6',
      accentColor: '#22D3EE',
      backgroundColor: '#060913',
      surfaceColor: '#0F172A',
    },
  },
  {
    name: 'Crimson Redzone',
    config: {
      primaryColor: '#F43F5E',
      secondaryColor: '#F59E0B',
      accentColor: '#FB7185',
      backgroundColor: '#0B060D',
      surfaceColor: '#1B1020',
    },
  },
  {
    name: 'Emerald Tactical',
    config: {
      primaryColor: '#10B981',
      secondaryColor: '#FFB800',
      accentColor: '#34D399',
      backgroundColor: '#050D0B',
      surfaceColor: '#0B1D19',
    },
  },
];

export function CmsWebsiteEditor({
  initialSettings,
  isSuperAdmin,
  tournaments = [],
}: {
  initialSettings: SiteSettings;
  isSuperAdmin: boolean;
  tournaments?: Array<{ slug: string; title_en: string }>;
}) {
  const locale = useLocale();
  const router = useRouter();
  const [settings, setSettings] = useState<SiteSettings>(initialSettings);
  const [busy, setBusy] = useState(false);

  const saveCms = async (mode: 'draft' | 'publish') => {
    setBusy(true);
    try {
      const res = await fetch('/api/v1/admin/cms', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode,
          settings: {
            site_name: settings.site_name,
            logo_url: settings.logo_url,
            favicon_url: settings.favicon_url,
            theme_config: settings.theme_config,
            homepage_config: settings.homepage_config,
            footer_config: settings.footer_config,
            contact_config: settings.contact_config,
            social_config: settings.social_config,
          },
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || 'Failed to save CMS settings');
        return;
      }
      toast.success(
        mode === 'publish'
          ? 'Website settings published live!'
          : 'Draft saved! Click Preview Draft to inspect changes.'
      );
      router.refresh();
    } finally {
      setBusy(false);
    }
  };

  const moveSection = (index: number, delta: -1 | 1) => {
    const sorted = [...settings.homepage_config.sections].sort((a, b) => a.order - b.order);
    const target = index + delta;
    if (target < 0 || target >= sorted.length) return;
    const temp = sorted[index];
    sorted[index] = sorted[target];
    sorted[target] = temp;
    const reindexed = sorted.map((s, idx) => ({ ...s, order: idx + 1 }));
    setSettings((prev) => ({
      ...prev,
      homepage_config: { ...prev.homepage_config, sections: reindexed },
    }));
  };

  const steps = settings.homepage_config.steps ?? DEFAULT_SITE_SETTINGS.homepage_config.steps ?? [];

  return (
    <div className="space-y-6">
      <div className="z-20 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-800/80 bg-slate-950/90 px-5 py-4 backdrop-blur lg:sticky lg:top-16">
        <div>
          <h1 className="flex items-center gap-2 font-display text-2xl font-bold text-white sm:text-3xl">
            <Paintbrush className="h-6 w-6 text-cyan-400" />
            <span>Full Website Customization Studio</span>
          </h1>
          <p className="text-xs text-slate-400 sm:text-sm">
            Customize theme colors, typography, font scale, hero posters, ticker, sections, stages, FAQs, and footer without touching code.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="ghost"
            size="sm"
            className="h-8 whitespace-nowrap"
            onClick={() => {
              setSettings(DEFAULT_SITE_SETTINGS);
              toast.info('Loaded ArenaX default configuration (save or publish to apply).');
            }}
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>Reset Defaults</span>
          </Button>
          <Button variant="outline" size="sm" className="h-8 whitespace-nowrap" asChild>
            <a href={`/${locale}/admin/cms/preview`} target="_blank" rel="noopener noreferrer">
              <Eye className="h-3.5 w-3.5" />
              <span>Preview Draft</span>
            </a>
          </Button>
          <Button variant="secondary" size="sm" className="h-8 whitespace-nowrap" disabled={busy || !isSuperAdmin} onClick={() => saveCms('draft')}>
            <Save className="h-3.5 w-3.5" />
            <span>Save Draft</span>
          </Button>
          <Button size="sm" className="h-8 whitespace-nowrap" disabled={busy || !isSuperAdmin} onClick={() => saveCms('publish')}>
            <Rocket className="h-3.5 w-3.5" />
            <span>Publish Live</span>
          </Button>
        </div>
      </div>

      {!isSuperAdmin && (
        <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-200">
          Read-only view: Only a Super Admin can modify or publish global website settings.
        </div>
      )}

      <Tabs defaultValue="theme">
        <TabsList className="h-auto flex-wrap">
          <TabsTrigger value="theme">Theme & Typography</TabsTrigger>
          <TabsTrigger value="hero">Hero, Ticker & Posters</TabsTrigger>
          <TabsTrigger value="sections">Sections & Titles</TabsTrigger>
          <TabsTrigger value="steps">Pipeline Stages</TabsTrigger>
          <TabsTrigger value="faqs">Bilingual FAQs</TabsTrigger>
          <TabsTrigger value="branding">Branding & Social</TabsTrigger>
          <TabsTrigger value="footer">Footer & Legal</TabsTrigger>
        </TabsList>

        <TabsContent value="theme">
          <div className="grid gap-6 lg:grid-cols-12">
            <Card className="lg:col-span-8">
              <CardHeader>
                <CardTitle>Theme Palette, Typography & Scale</CardTitle>
                <CardDescription>Apply a 1-click esports theme preset or fine-tune every token.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-6">
                <div className="flex flex-wrap gap-2">
                  {THEME_PRESETS.map((preset) => (
                    <Button
                      key={preset.name}
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() =>
                        setSettings((s) => ({
                          ...s,
                          theme_config: { ...s.theme_config, ...preset.config },
                        }))
                      }
                    >
                      <Sparkles className="h-3.5 w-3.5 text-cyan-400" />
                      <span>{preset.name}</span>
                    </Button>
                  ))}
                </div>

                <div className="grid gap-4 sm:grid-cols-3">
                  {[
                    { key: 'primaryColor', label: 'Primary Accent' },
                    { key: 'secondaryColor', label: 'Secondary Accent' },
                    { key: 'accentColor', label: 'Highlight Accent' },
                    { key: 'backgroundColor', label: 'Primary Background' },
                    { key: 'surfaceColor', label: 'Card Surface' },
                    { key: 'textColor', label: 'Primary Text' },
                    { key: 'mutedColor', label: 'Muted Text' },
                  ].map((item) => {
                    const val =
                      (settings.theme_config[item.key as keyof typeof settings.theme_config] as string) || '#00D2FF';
                    return (
                      <div key={item.key} className="space-y-1.5">
                        <Label>{item.label}</Label>
                        <div className="flex gap-2">
                          <input
                            type="color"
                            value={val}
                            onChange={(e) =>
                              setSettings((s) => ({
                                ...s,
                                theme_config: { ...s.theme_config, [item.key]: e.target.value },
                              }))
                            }
                            className="h-10 w-12 cursor-pointer rounded border border-slate-700 bg-transparent"
                          />
                          <Input
                            value={val}
                            onChange={(e) =>
                              setSettings((s) => ({
                                ...s,
                                theme_config: { ...s.theme_config, [item.key]: e.target.value },
                              }))
                            }
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="grid gap-4 sm:grid-cols-3">
                  <div className="space-y-1.5">
                    <Label>Typography Pair</Label>
                    <select
                      value={settings.theme_config.typography}
                      onChange={(e) =>
                        setSettings((s) => ({
                          ...s,
                          theme_config: {
                            ...s.theme_config,
                            typography: e.target.value as SiteThemeConfig['typography'],
                          },
                        }))
                      }
                      className="h-10 w-full rounded-lg border border-slate-700 bg-slate-950/80 px-3 text-sm text-white"
                    >
                      <option value="inter-rajdhani">Inter + Rajdhani (Esports)</option>
                      <option value="space-grotesk">Space Grotesk (Modern)</option>
                      <option value="system-esports">Clean System + Rajdhani</option>
                    </select>
                  </div>
                  <div className="space-y-1.5">
                    <Label>Text Size Scale</Label>
                    <select
                      value={settings.theme_config.fontScale ?? 'standard'}
                      onChange={(e) =>
                        setSettings((s) => ({
                          ...s,
                          theme_config: {
                            ...s.theme_config,
                            fontScale: e.target.value as SiteThemeConfig['fontScale'],
                          },
                        }))
                      }
                      className="h-10 w-full rounded-lg border border-slate-700 bg-slate-950/80 px-3 text-sm text-white"
                    >
                      <option value="compact">Compact (15px)</option>
                      <option value="standard">Standard (16px)</option>
                      <option value="large">Large Readable (17px)</option>
                    </select>
                  </div>
                  <div className="space-y-1.5">
                    <Label>Border Radius</Label>
                    <select
                      value={settings.theme_config.borderRadius}
                      onChange={(e) =>
                        setSettings((s) => ({
                          ...s,
                          theme_config: { ...s.theme_config, borderRadius: e.target.value },
                        }))
                      }
                      className="h-10 w-full rounded-lg border border-slate-700 bg-slate-950/80 px-3 text-sm text-white"
                    >
                      <option value="6px">Sharp (6px)</option>
                      <option value="12px">Balanced (12px)</option>
                      <option value="18px">Rounded (18px)</option>
                    </select>
                  </div>
                </div>

                <label className="flex items-center gap-2 text-sm text-slate-300">
                  <input
                    type="checkbox"
                    checked={settings.theme_config.showGridPattern !== false}
                    onChange={(e) =>
                      setSettings((s) => ({
                        ...s,
                        theme_config: { ...s.theme_config, showGridPattern: e.target.checked },
                      }))
                    }
                  />
                  <span>Show Tactical Grid Backdrop Pattern</span>
                </label>
              </CardContent>
            </Card>

            <Card className="lg:col-span-4">
              <CardHeader>
                <CardTitle>Live Theme Preview</CardTitle>
              </CardHeader>
              <CardContent>
                <div
                  className="space-y-4 border p-5 transition-all"
                  style={{
                    backgroundColor: settings.theme_config.backgroundColor,
                    borderColor: `${settings.theme_config.primaryColor}55`,
                    borderRadius: settings.theme_config.borderRadius,
                  }}
                >
                  <div
                    className="p-4"
                    style={{
                      backgroundColor: settings.theme_config.surfaceColor,
                      borderRadius: settings.theme_config.borderRadius,
                    }}
                  >
                    <span
                      className="inline-block rounded-full px-2.5 py-0.5 text-[11px] font-bold"
                      style={{
                        backgroundColor: `${settings.theme_config.primaryColor}22`,
                        color: settings.theme_config.primaryColor,
                      }}
                    >
                      LIVE PREVIEW
                    </span>
                    <h4
                      className="mt-2 font-display text-2xl font-bold"
                      style={{ color: settings.theme_config.textColor ?? '#F8FAFC' }}
                    >
                      {settings.site_name} Championship
                    </h4>
                    <p
                      className="mt-1 text-xs"
                      style={{ color: settings.theme_config.mutedColor ?? '#94A3B8' }}
                    >
                      Bermuda Squad • 48 Slots • Free Entry
                    </p>
                    <button
                      type="button"
                      className="mt-4 w-full py-2 text-xs font-bold text-slate-950"
                      style={{
                        background: `linear-gradient(90deg, ${settings.theme_config.primaryColor}, ${settings.theme_config.secondaryColor})`,
                        borderRadius: settings.theme_config.borderRadius,
                      }}
                    >
                      Register Team
                    </button>
                  </div>
                </div>
              </CardContent>
            </Card>
          </div>
        </TabsContent>

        <TabsContent value="hero">
          <Card>
            <CardHeader>
              <CardTitle>Hero Stage, Live Ticker & Poster Studio</CardTitle>
            </CardHeader>
            <CardContent className="space-y-5">
              <div className="grid gap-4 sm:grid-cols-2">
                <label className="flex items-center gap-2 text-sm text-slate-200 sm:col-span-2">
                  <input
                    type="checkbox"
                    checked={settings.homepage_config.showTicker !== false}
                    onChange={(e) =>
                      setSettings((s) => ({
                        ...s,
                        homepage_config: { ...s.homepage_config, showTicker: e.target.checked },
                      }))
                    }
                  />
                  <span>Show Top Live Broadcast Ticker</span>
                </label>
                <div className="space-y-1.5">
                  <Label>Top Ticker Text (EN)</Label>
                  <Input
                    value={settings.homepage_config.tickerTextEn ?? ''}
                    onChange={(e) =>
                      setSettings((s) => ({
                        ...s,
                        homepage_config: { ...s.homepage_config, tickerTextEn: e.target.value },
                      }))
                    }
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>Top Ticker Text (HI)</Label>
                  <Input
                    value={settings.homepage_config.tickerTextHi ?? ''}
                    onChange={(e) =>
                      setSettings((s) => ({
                        ...s,
                        homepage_config: { ...s.homepage_config, tickerTextHi: e.target.value },
                      }))
                    }
                  />
                </div>

                <div className="space-y-1.5">
                  <Label>Hero Layout Style</Label>
                  <select
                    value={settings.homepage_config.heroLayout ?? 'split-spotlight'}
                    onChange={(e) =>
                      setSettings((s) => ({
                        ...s,
                        homepage_config: {
                          ...s.homepage_config,
                          heroLayout: e.target.value as 'split-spotlight' | 'centered-arena',
                        },
                      }))
                    }
                    className="h-10 w-full rounded-lg border border-slate-700 bg-slate-950/80 px-3 text-sm text-white"
                  >
                    <option value="split-spotlight">Split Spotlight + Live Card</option>
                    <option value="centered-arena">Centered Arena Banner</option>
                  </select>
                </div>

                <div className="space-y-1.5">
                  <Label>Spotlight Tournament (Optional)</Label>
                  <select
                    value={settings.homepage_config.featuredTournamentSlug ?? ''}
                    onChange={(e) =>
                      setSettings((s) => ({
                        ...s,
                        homepage_config: { ...s.homepage_config, featuredTournamentSlug: e.target.value },
                      }))
                    }
                    className="h-10 w-full rounded-lg border border-slate-700 bg-slate-950/80 px-3 text-sm text-white"
                  >
                    <option value="">Auto (Next Open / Live Tournament)</option>
                    {tournaments.map((tr) => (
                      <option key={tr.slug} value={tr.slug}>
                        {tr.title_en}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <Label>Hero Heading (EN)</Label>
                  <Input
                    value={settings.homepage_config.hero.headingEn}
                    onChange={(e) =>
                      setSettings((s) => ({
                        ...s,
                        homepage_config: {
                          ...s.homepage_config,
                          hero: { ...s.homepage_config.hero, headingEn: e.target.value },
                        },
                      }))
                    }
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>Hero Heading (HI)</Label>
                  <Input
                    value={settings.homepage_config.hero.headingHi}
                    onChange={(e) =>
                      setSettings((s) => ({
                        ...s,
                        homepage_config: {
                          ...s.homepage_config,
                          hero: { ...s.homepage_config.hero, headingHi: e.target.value },
                        },
                      }))
                    }
                  />
                </div>

                <div className="space-y-1.5">
                  <Label>Hero Description (EN)</Label>
                  <Textarea
                    value={settings.homepage_config.hero.descriptionEn}
                    onChange={(e) =>
                      setSettings((s) => ({
                        ...s,
                        homepage_config: {
                          ...s.homepage_config,
                          hero: { ...s.homepage_config.hero, descriptionEn: e.target.value },
                        },
                      }))
                    }
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>Hero Description (HI)</Label>
                  <Textarea
                    value={settings.homepage_config.hero.descriptionHi}
                    onChange={(e) =>
                      setSettings((s) => ({
                        ...s,
                        homepage_config: {
                          ...s.homepage_config,
                          hero: { ...s.homepage_config.hero, descriptionHi: e.target.value },
                        },
                      }))
                    }
                  />
                </div>

                <div className="space-y-1.5">
                  <Label>Primary CTA (EN / HI / URL)</Label>
                  <div className="grid grid-cols-3 gap-2">
                    <Input
                      value={settings.homepage_config.hero.primaryCtaEn}
                      onChange={(e) =>
                        setSettings((s) => ({
                          ...s,
                          homepage_config: {
                            ...s.homepage_config,
                            hero: { ...s.homepage_config.hero, primaryCtaEn: e.target.value },
                          },
                        }))
                      }
                    />
                    <Input
                      value={settings.homepage_config.hero.primaryCtaHi}
                      onChange={(e) =>
                        setSettings((s) => ({
                          ...s,
                          homepage_config: {
                            ...s.homepage_config,
                            hero: { ...s.homepage_config.hero, primaryCtaHi: e.target.value },
                          },
                        }))
                      }
                    />
                    <Input
                      value={settings.homepage_config.hero.primaryCtaHref ?? '/register'}
                      onChange={(e) =>
                        setSettings((s) => ({
                          ...s,
                          homepage_config: {
                            ...s.homepage_config,
                            hero: { ...s.homepage_config.hero, primaryCtaHref: e.target.value },
                          },
                        }))
                      }
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <Label>Secondary CTA (EN / HI / URL)</Label>
                  <div className="grid grid-cols-3 gap-2">
                    <Input
                      value={settings.homepage_config.hero.secondaryCtaEn}
                      onChange={(e) =>
                        setSettings((s) => ({
                          ...s,
                          homepage_config: {
                            ...s.homepage_config,
                            hero: { ...s.homepage_config.hero, secondaryCtaEn: e.target.value },
                          },
                        }))
                      }
                    />
                    <Input
                      value={settings.homepage_config.hero.secondaryCtaHi}
                      onChange={(e) =>
                        setSettings((s) => ({
                          ...s,
                          homepage_config: {
                            ...s.homepage_config,
                            hero: { ...s.homepage_config.hero, secondaryCtaHi: e.target.value },
                          },
                        }))
                      }
                    />
                    <Input
                      value={settings.homepage_config.hero.secondaryCtaHref ?? '/tournaments'}
                      onChange={(e) =>
                        setSettings((s) => ({
                          ...s,
                          homepage_config: {
                            ...s.homepage_config,
                            hero: { ...s.homepage_config.hero, secondaryCtaHref: e.target.value },
                          },
                        }))
                      }
                    />
                  </div>
                </div>

                <div className="space-y-2 sm:col-span-2">
                  <Label>Hero Background / Poster Selection</Label>
                  <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-5">
                    {ARENAX_POSTER_PRESETS.map((preset) => (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() =>
                          setSettings((s) => ({
                            ...s,
                            homepage_config: {
                              ...s.homepage_config,
                              hero: { ...s.homepage_config.hero, backgroundImage: preset.url },
                            },
                          }))
                        }
                        className={`overflow-hidden rounded-lg border text-left transition cursor-pointer ${
                          settings.homepage_config.hero.backgroundImage === preset.url
                            ? 'border-cyan-400 ring-2 ring-cyan-400/40'
                            : 'border-slate-800 hover:border-slate-600'
                        }`}
                      >
                        <img src={preset.url} alt={preset.label} className="h-14 w-full object-cover" />
                        <p className="truncate px-2 py-1 text-[10px] text-slate-300">{preset.label}</p>
                      </button>
                    ))}
                  </div>
                  <Input
                    value={settings.homepage_config.hero.backgroundImage}
                    onChange={(e) =>
                      setSettings((s) => ({
                        ...s,
                        homepage_config: {
                          ...s.homepage_config,
                          hero: { ...s.homepage_config.hero, backgroundImage: e.target.value },
                        },
                      }))
                    }
                    placeholder="Or paste custom URL from Media Library"
                  />
                </div>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="sections">
          <Card>
            <CardHeader>
              <CardTitle>Homepage Section Visibility, Order & Custom Titles</CardTitle>
              <CardDescription>Leave custom title fields blank to use default localized titles.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              {[...settings.homepage_config.sections]
                .sort((a, b) => a.order - b.order)
                .map((sec, idx) => (
                  <div
                    key={sec.id}
                    className="space-y-3 rounded-xl border border-slate-800 bg-slate-950/60 p-4"
                  >
                    <div className="flex items-center justify-between">
                      <label className="flex items-center gap-3 text-sm font-bold text-white">
                        <input
                          type="checkbox"
                          checked={sec.visible}
                          onChange={(e) =>
                            setSettings((s) => ({
                              ...s,
                              homepage_config: {
                                ...s.homepage_config,
                                sections: s.homepage_config.sections.map((item) =>
                                  item.id === sec.id ? { ...item, visible: e.target.checked } : item
                                ),
                              },
                            }))
                          }
                        />
                        <span className="uppercase tracking-wider">{sec.id.replace('_', ' ')}</span>
                      </label>
                      <div className="flex gap-1">
                        <Button size="sm" variant="ghost" onClick={() => moveSection(idx, -1)}>
                          <ArrowUp className="h-4 w-4" />
                        </Button>
                        <Button size="sm" variant="ghost" onClick={() => moveSection(idx, 1)}>
                          <ArrowDown className="h-4 w-4" />
                        </Button>
                      </div>
                    </div>
                    {sec.id !== 'hero' && sec.id !== 'stats' && (
                      <div className="grid gap-2 sm:grid-cols-2">
                        <Input
                          value={sec.titleEn ?? ''}
                          placeholder="Custom Title (EN)"
                          onChange={(e) =>
                            setSettings((s) => ({
                              ...s,
                              homepage_config: {
                                ...s.homepage_config,
                                sections: s.homepage_config.sections.map((item) =>
                                  item.id === sec.id ? { ...item, titleEn: e.target.value } : item
                                ),
                              },
                            }))
                          }
                        />
                        <Input
                          value={sec.titleHi ?? ''}
                          placeholder="Custom Title (HI)"
                          onChange={(e) =>
                            setSettings((s) => ({
                              ...s,
                              homepage_config: {
                                ...s.homepage_config,
                                sections: s.homepage_config.sections.map((item) =>
                                  item.id === sec.id ? { ...item, titleHi: e.target.value } : item
                                ),
                              },
                            }))
                          }
                        />
                      </div>
                    )}
                  </div>
                ))}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="steps">
          <Card>
            <CardHeader>
              <CardTitle>4-Stage Tournament Pipeline (&ldquo;How ArenaX Works&rdquo;)</CardTitle>
            </CardHeader>
            <CardContent className="grid gap-4 md:grid-cols-2">
              {steps.map((step, idx) => (
                <div key={idx} className="space-y-3 rounded-xl border border-slate-800 bg-slate-950/60 p-4">
                  <p className="font-mono text-xs font-bold text-cyan-400">STAGE 0{idx + 1}</p>
                  <Input
                    value={step.titleEn}
                    placeholder="Stage Title (EN)"
                    onChange={(e) =>
                      setSettings((s) => {
                        const next = [...steps];
                        next[idx] = { ...next[idx], titleEn: e.target.value };
                        return { ...s, homepage_config: { ...s.homepage_config, steps: next } };
                      })
                    }
                  />
                  <Input
                    value={step.titleHi}
                    placeholder="Stage Title (HI)"
                    onChange={(e) =>
                      setSettings((s) => {
                        const next = [...steps];
                        next[idx] = { ...next[idx], titleHi: e.target.value };
                        return { ...s, homepage_config: { ...s.homepage_config, steps: next } };
                      })
                    }
                  />
                  <Textarea
                    value={step.descEn}
                    placeholder="Description (EN)"
                    onChange={(e) =>
                      setSettings((s) => {
                        const next = [...steps];
                        next[idx] = { ...next[idx], descEn: e.target.value };
                        return { ...s, homepage_config: { ...s.homepage_config, steps: next } };
                      })
                    }
                  />
                  <Textarea
                    value={step.descHi}
                    placeholder="Description (HI)"
                    onChange={(e) =>
                      setSettings((s) => {
                        const next = [...steps];
                        next[idx] = { ...next[idx], descHi: e.target.value };
                        return { ...s, homepage_config: { ...s.homepage_config, steps: next } };
                      })
                    }
                  />
                </div>
              ))}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="faqs">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between">
              <CardTitle>Bilingual FAQ Items</CardTitle>
              <Button
                size="sm"
                variant="outline"
                onClick={() =>
                  setSettings((s) => ({
                    ...s,
                    homepage_config: {
                      ...s.homepage_config,
                      faqs: [
                        ...s.homepage_config.faqs,
                        {
                          questionEn: 'New Question',
                          questionHi: 'नया प्रश्न',
                          answerEn: 'Answer in English',
                          answerHi: 'हिंदी में उत्तर',
                        },
                      ],
                    },
                  }))
                }
              >
                <Plus className="h-4 w-4" /> Add FAQ
              </Button>
            </CardHeader>
            <CardContent className="space-y-4">
              {settings.homepage_config.faqs.map((faq, idx) => (
                <div key={idx} className="grid gap-3 rounded-xl border border-slate-800 bg-slate-950/60 p-4 sm:grid-cols-2">
                  <Input
                    value={faq.questionEn}
                    onChange={(e) =>
                      setSettings((s) => {
                        const faqs = [...s.homepage_config.faqs];
                        faqs[idx] = { ...faqs[idx], questionEn: e.target.value };
                        return { ...s, homepage_config: { ...s.homepage_config, faqs } };
                      })
                    }
                    placeholder="Question (EN)"
                  />
                  <Input
                    value={faq.questionHi}
                    onChange={(e) =>
                      setSettings((s) => {
                        const faqs = [...s.homepage_config.faqs];
                        faqs[idx] = { ...faqs[idx], questionHi: e.target.value };
                        return { ...s, homepage_config: { ...s.homepage_config, faqs } };
                      })
                    }
                    placeholder="Question (HI)"
                  />
                  <Textarea
                    value={faq.answerEn}
                    onChange={(e) =>
                      setSettings((s) => {
                        const faqs = [...s.homepage_config.faqs];
                        faqs[idx] = { ...faqs[idx], answerEn: e.target.value };
                        return { ...s, homepage_config: { ...s.homepage_config, faqs } };
                      })
                    }
                    placeholder="Answer (EN)"
                  />
                  <Textarea
                    value={faq.answerHi}
                    onChange={(e) =>
                      setSettings((s) => {
                        const faqs = [...s.homepage_config.faqs];
                        faqs[idx] = { ...faqs[idx], answerHi: e.target.value };
                        return { ...s, homepage_config: { ...s.homepage_config, faqs } };
                      })
                    }
                    placeholder="Answer (HI)"
                  />
                  <div className="flex justify-end sm:col-span-2">
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() =>
                        setSettings((s) => ({
                          ...s,
                          homepage_config: {
                            ...s.homepage_config,
                            faqs: s.homepage_config.faqs.filter((_, i) => i !== idx),
                          },
                        }))
                      }
                    >
                      <Trash2 className="h-4 w-4 text-rose-400" />
                    </Button>
                  </div>
                </div>
              ))}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="branding">
          <Card>
            <CardHeader>
              <CardTitle>Brand Identity, Contact & Social Links</CardTitle>
            </CardHeader>
            <CardContent className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label>Website Name</Label>
                <Input
                  value={settings.site_name}
                  onChange={(e) => setSettings((s) => ({ ...s, site_name: e.target.value }))}
                />
              </div>
              <div className="space-y-1.5">
                <Label>Logo URL</Label>
                <Input
                  value={settings.logo_url ?? ''}
                  onChange={(e) => setSettings((s) => ({ ...s, logo_url: e.target.value }))}
                />
              </div>
              <div className="space-y-1.5">
                <Label>Favicon URL</Label>
                <Input
                  value={settings.favicon_url ?? ''}
                  onChange={(e) => setSettings((s) => ({ ...s, favicon_url: e.target.value }))}
                />
              </div>
              <div className="space-y-1.5">
                <Label>Support Email</Label>
                <Input
                  value={settings.contact_config.supportEmail}
                  onChange={(e) =>
                    setSettings((s) => ({
                      ...s,
                      contact_config: { ...s.contact_config, supportEmail: e.target.value },
                    }))
                  }
                />
              </div>
              <div className="space-y-1.5">
                <Label>Grievance Officer</Label>
                <Input
                  value={settings.contact_config.grievanceOfficer}
                  onChange={(e) =>
                    setSettings((s) => ({
                      ...s,
                      contact_config: { ...s.contact_config, grievanceOfficer: e.target.value },
                    }))
                  }
                />
              </div>
              <div className="space-y-1.5">
                <Label>Grievance Email</Label>
                <Input
                  value={settings.contact_config.grievanceEmail}
                  onChange={(e) =>
                    setSettings((s) => ({
                      ...s,
                      contact_config: { ...s.contact_config, grievanceEmail: e.target.value },
                    }))
                  }
                />
              </div>
              <div className="space-y-1.5">
                <Label>Discord URL</Label>
                <Input
                  value={settings.social_config.discord ?? ''}
                  onChange={(e) =>
                    setSettings((s) => ({
                      ...s,
                      social_config: { ...s.social_config, discord: e.target.value },
                    }))
                  }
                />
              </div>
              <div className="space-y-1.5">
                <Label>YouTube URL</Label>
                <Input
                  value={settings.social_config.youtube ?? ''}
                  onChange={(e) =>
                    setSettings((s) => ({
                      ...s,
                      social_config: { ...s.social_config, youtube: e.target.value },
                    }))
                  }
                />
              </div>
              <div className="space-y-1.5">
                <Label>Instagram URL</Label>
                <Input
                  value={settings.social_config.instagram ?? ''}
                  onChange={(e) =>
                    setSettings((s) => ({
                      ...s,
                      social_config: { ...s.social_config, instagram: e.target.value },
                    }))
                  }
                />
              </div>
              <div className="space-y-1.5">
                <Label>X (Twitter) / Telegram URL</Label>
                <div className="grid grid-cols-2 gap-2">
                  <Input
                    value={settings.social_config.x ?? ''}
                    placeholder="X URL"
                    onChange={(e) =>
                      setSettings((s) => ({
                        ...s,
                        social_config: { ...s.social_config, x: e.target.value },
                      }))
                    }
                  />
                  <Input
                    value={settings.social_config.telegram ?? ''}
                    placeholder="Telegram URL"
                    onChange={(e) =>
                      setSettings((s) => ({
                        ...s,
                        social_config: { ...s.social_config, telegram: e.target.value },
                      }))
                    }
                  />
                </div>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="footer">
          <Card>
            <CardHeader>
              <CardTitle>Footer Tagline, Independent Disclaimer & Free-Entry Notice</CardTitle>
            </CardHeader>
            <CardContent className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label>Tagline (EN)</Label>
                <Input
                  value={settings.footer_config.taglineEn}
                  onChange={(e) =>
                    setSettings((s) => ({
                      ...s,
                      footer_config: { ...s.footer_config, taglineEn: e.target.value },
                    }))
                  }
                />
              </div>
              <div className="space-y-1.5">
                <Label>Tagline (HI)</Label>
                <Input
                  value={settings.footer_config.taglineHi}
                  onChange={(e) =>
                    setSettings((s) => ({
                      ...s,
                      footer_config: { ...s.footer_config, taglineHi: e.target.value },
                    }))
                  }
                />
              </div>
              <div className="space-y-1.5">
                <Label>Independent Operator Disclaimer (EN)</Label>
                <Textarea
                  value={settings.footer_config.disclaimerEn}
                  onChange={(e) =>
                    setSettings((s) => ({
                      ...s,
                      footer_config: { ...s.footer_config, disclaimerEn: e.target.value },
                    }))
                  }
                />
              </div>
              <div className="space-y-1.5">
                <Label>Independent Operator Disclaimer (HI)</Label>
                <Textarea
                  value={settings.footer_config.disclaimerHi}
                  onChange={(e) =>
                    setSettings((s) => ({
                      ...s,
                      footer_config: { ...s.footer_config, disclaimerHi: e.target.value },
                    }))
                  }
                />
              </div>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
