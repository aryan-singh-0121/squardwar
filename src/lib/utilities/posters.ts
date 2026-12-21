/**
 * File: src/lib/utilities/posters.ts
 * Purpose: Core library utility (utilities) providing security, caching, external API, or validation primitives.
 * Exports: PosterPreset, ARENAX_CHARACTERS, optimizeStaticAssetPath, ARENAX_POSTER_PRESETS, resolveTour...
 * Imports: standard Node/Next/React primitives.
 * Pure deterministic execution aligned with Squad War project build and lint checks.
 * Scope: Shared infrastructure helper imported across proxy middleware, API handlers, and services.
 * Note: Preserves existing runtime behavior cleanly without altering app logic.
 */

export interface PosterPreset {
  id: string;
  label: string;
  url: string;
  characterUrl: string;
  modeLabel: string;
  modeFilter: 'solo' | 'duo' | 'squad' | 'custom';
  gameModeFilter: 'custom' | 'cs_rank' | 'br_rank' | 'battle_royale' | 'clash_squad';
  href: string;
  mapMatch?: string;
}

export const ARENAX_CHARACTERS = {
  striker: '/images/characters/char-striker.webp',
  sniper: '/images/characters/char-sniper.webp',
  rusher: '/images/characters/char-rusher.webp',
  captain: '/images/characters/char-captain.webp',
  queen: '/images/characters/char-booyah-queen.webp',
  samurai: '/images/characters/char-samurai-ghost.webp',
} as const;

const WEBP_ASSET_MAP: Record<string, string> = {
  '/images/hero-arena-bg.jpg': '/images/hero-arena-bg.webp',
  '/images/arena-page-bg.jpg': '/images/arena-page-bg.webp',
  '/images/characters/char-striker.jpg': '/images/characters/char-striker.webp',
  '/images/characters/char-sniper.jpg': '/images/characters/char-sniper.webp',
  '/images/characters/char-rusher.jpg': '/images/characters/char-rusher.webp',
  '/images/characters/char-captain.jpg': '/images/characters/char-captain.webp',
  '/images/characters/char-booyah-queen.jpg': '/images/characters/char-booyah-queen.webp',
  '/images/characters/char-samurai-ghost.jpg': '/images/characters/char-samurai-ghost.webp',
  '/images/posters/booyah-grand-finals.svg': '/images/posters/booyah-grand-finals.webp',
  '/images/posters/bermuda-royale.svg': '/images/posters/bermuda-royale.webp',
  '/images/posters/clash-squad.svg': '/images/posters/clash-squad.webp',
  '/images/posters/lone-wolf-1v1.svg': '/images/posters/lone-wolf-1v1.webp',
  '/images/posters/purgatory-showdown.svg': '/images/posters/purgatory-showdown.webp',
  '/images/posters/kalahari-blitz.svg': '/images/posters/kalahari-blitz.webp',
  '/images/posters/factory-roof-fist.svg': '/images/posters/factory-roof-fist.webp',
  '/images/posters/peak-sniper-royale.svg': '/images/posters/peak-sniper-royale.webp',
  '/images/posters/nexterra-cyber.svg': '/images/posters/nexterra-cyber.webp',
  '/images/posters/alpine-frost.svg': '/images/posters/alpine-frost.webp',
};

export function optimizeStaticAssetPath(url: string | null | undefined): string {
  if (!url) return '';
  return WEBP_ASSET_MAP[url] ?? url;
}

export const ARENAX_POSTER_PRESETS: PosterPreset[] = [
  {
    id: 'booyah-grand-finals',
    label: 'Booyah! Grand Finals',
    url: '/images/posters/booyah-grand-finals.webp',
    characterUrl: ARENAX_CHARACTERS.queen,
    modeLabel: 'BR RANK • GRAND FINALS',
    modeFilter: 'squad',
    gameModeFilter: 'br_rank',
    href: '/tournaments?gameMode=br_rank',
    mapMatch: 'bermuda',
  },
  {
    id: 'bermuda-royale',
    label: 'Bermuda Inferno Cup',
    url: '/images/posters/bermuda-royale.webp',
    characterUrl: ARENAX_CHARACTERS.captain,
    modeLabel: 'BR RANK • SQUAD',
    modeFilter: 'squad',
    gameModeFilter: 'br_rank',
    href: '/tournaments?gameMode=br_rank',
    mapMatch: 'bermuda',
  },
  {
    id: 'clash-squad',
    label: 'Clash Squad 4v4 Redzone',
    url: '/images/posters/clash-squad.webp',
    characterUrl: ARENAX_CHARACTERS.striker,
    modeLabel: 'CS RANK • 4V4',
    modeFilter: 'squad',
    gameModeFilter: 'cs_rank',
    href: '/tournaments?gameMode=cs_rank',
    mapMatch: 'clash',
  },
  {
    id: 'lone-wolf-1v1',
    label: 'Lone Wolf Iron Cage 1v1',
    url: '/images/posters/lone-wolf-1v1.webp',
    characterUrl: ARENAX_CHARACTERS.samurai,
    modeLabel: 'SOLO VS SOLO • 1V1',
    modeFilter: 'solo',
    gameModeFilter: 'custom',
    href: '/tournaments?mode=solo',
    mapMatch: 'lone',
  },
  {
    id: 'purgatory-showdown',
    label: 'Purgatory Headshot Masters',
    url: '/images/posters/purgatory-showdown.webp',
    characterUrl: ARENAX_CHARACTERS.sniper,
    modeLabel: 'SOLO VS SOLO • PURGATORY',
    modeFilter: 'solo',
    gameModeFilter: 'br_rank',
    href: '/tournaments?mode=solo',
    mapMatch: 'purgatory',
  },
  {
    id: 'kalahari-blitz',
    label: 'Kalahari Gold Rush',
    url: '/images/posters/kalahari-blitz.webp',
    characterUrl: ARENAX_CHARACTERS.captain,
    modeLabel: 'DUO • SURVIVAL',
    modeFilter: 'duo',
    gameModeFilter: 'br_rank',
    href: '/tournaments?mode=duo',
    mapMatch: 'kalahari',
  },
  {
    id: 'factory-roof-fist',
    label: 'Factory Roof Survivor Brawl',
    url: '/images/posters/factory-roof-fist.webp',
    characterUrl: ARENAX_CHARACTERS.samurai,
    modeLabel: 'CUSTOM • FIST BRAWL',
    modeFilter: 'custom',
    gameModeFilter: 'custom',
    href: '/tournaments?gameMode=custom',
    mapMatch: 'factory',
  },
  {
    id: 'peak-sniper-royale',
    label: 'Peak Ridge Sniper Royale',
    url: '/images/posters/peak-sniper-royale.webp',
    characterUrl: ARENAX_CHARACTERS.sniper,
    modeLabel: 'DUO • AWM ONLY',
    modeFilter: 'duo',
    gameModeFilter: 'custom',
    href: '/tournaments?mode=duo',
    mapMatch: 'peak',
  },
  {
    id: 'nexterra-cyber',
    label: 'Nexterra Anti-Gravity Cup',
    url: '/images/posters/nexterra-cyber.webp',
    characterUrl: ARENAX_CHARACTERS.rusher,
    modeLabel: 'CUSTOM • NEXTERRA',
    modeFilter: 'custom',
    gameModeFilter: 'custom',
    href: '/tournaments?gameMode=custom',
    mapMatch: 'nexterra',
  },
  {
    id: 'alpine-frost',
    label: 'Alpine Frostbite Showdown',
    url: '/images/posters/alpine-frost.webp',
    characterUrl: ARENAX_CHARACTERS.queen,
    modeLabel: 'SQUAD • ALPINE',
    modeFilter: 'squad',
    gameModeFilter: 'battle_royale',
    href: '/tournaments?mode=squad',
    mapMatch: 'alpine',
  },
  {
    id: 'clock-tower-rush',
    label: 'Clock Tower Rush Arena',
    url: '/images/posters/clock-tower-rush.webp',
    characterUrl: ARENAX_CHARACTERS.rusher,
    modeLabel: 'BR RANK • CLOCK TOWER',
    modeFilter: 'squad',
    gameModeFilter: 'br_rank',
    href: '/tournaments?gameMode=br_rank',
    mapMatch: 'clock',
  },
  {
    id: 'mill-warehouse-cs',
    label: 'Mill Warehouse 4v4 Clash',
    url: '/images/posters/mill-warehouse-cs.webp',
    characterUrl: ARENAX_CHARACTERS.striker,
    modeLabel: 'CS RANK • MILL DEPOT',
    modeFilter: 'squad',
    gameModeFilter: 'cs_rank',
    href: '/tournaments?gameMode=cs_rank',
    mapMatch: 'mill',
  },
  {
    id: 'bimasakti-drop',
    label: 'Bimasakti Tower Drop Zone',
    url: '/images/posters/bimasakti-drop.webp',
    characterUrl: ARENAX_CHARACTERS.sniper,
    modeLabel: 'SOLO BR • BIMASAKTI',
    modeFilter: 'solo',
    gameModeFilter: 'br_rank',
    href: '/tournaments?gameMode=br_rank',
    mapMatch: 'bimasakti',
  },
  {
    id: 'mars-electric-br',
    label: 'Mars Electric Cyber Yard',
    url: '/images/posters/mars-electric-br.webp',
    characterUrl: ARENAX_CHARACTERS.captain,
    modeLabel: 'DUO BR • MARS ELECTRIC',
    modeFilter: 'duo',
    gameModeFilter: 'br_rank',
    href: '/tournaments?gameMode=br_rank',
    mapMatch: 'mars',
  },
];

export function resolveTournamentPoster(
  bannerUrl: string | null | undefined,
  gameMode: string,
  map: string
): string {
  if (bannerUrl && bannerUrl.trim().length > 0) return bannerUrl;
  const lowerMap = map.toLowerCase();
  if (gameMode === 'clash_squad' || gameMode === 'cs_rank') return '/images/posters/clash-squad.svg';
  if (lowerMap.includes('purgatory')) return '/images/posters/purgatory-showdown.svg';
  if (lowerMap.includes('kalahari')) return '/images/posters/kalahari-blitz.svg';
  if (lowerMap.includes('nexterra')) return '/images/posters/nexterra-cyber.svg';
  if (lowerMap.includes('alpine')) return '/images/posters/alpine-frost.svg';
  if (lowerMap.includes('factory')) return '/images/posters/factory-roof-fist.webp';
  if (lowerMap.includes('clock')) return '/images/posters/clock-tower-rush.webp';
  if (lowerMap.includes('mill')) return '/images/posters/mill-warehouse-cs.webp';
  if (lowerMap.includes('bimasakti')) return '/images/posters/bimasakti-drop.webp';
  if (lowerMap.includes('mars')) return '/images/posters/mars-electric-br.webp';
  if (lowerMap.includes('peak')) return '/images/posters/peak-sniper-royale.svg';
  if (lowerMap.includes('lone')) return '/images/posters/lone-wolf-1v1.svg';
  return '/images/posters/bermuda-royale.svg';
}

const AVATAR_POOL = [
  ARENAX_CHARACTERS.captain,
  ARENAX_CHARACTERS.striker,
  ARENAX_CHARACTERS.sniper,
  ARENAX_CHARACTERS.rusher,
  ARENAX_CHARACTERS.queen,
  ARENAX_CHARACTERS.samurai,
] as const;

export function resolveDefaultPlayerAvatar(seed?: string | null): string {
  const key = (seed ?? '').trim();
  if (!key) return AVATAR_POOL[0];
  let hash = 0;
  for (let i = 0; i < key.length; i += 1) {
    hash = (hash * 31 + key.charCodeAt(i)) >>> 0;
  }
  return AVATAR_POOL[hash % AVATAR_POOL.length];
}
