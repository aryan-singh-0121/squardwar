/**
 * File: src/lib/utilities/upload-security.ts
 * Purpose: Core library utility (utilities) providing security, caching, external API, or validation primitives.
 * Exports: SafeImageMime, BucketPolicy, UPLOAD_BUCKET_POLICIES, isUuid, escapeCsvCell, sanitizePostgres...
 * Imports: node:crypto.
 * Pure deterministic execution aligned with Squad War project build and lint checks.
 * Scope: Shared infrastructure helper imported across proxy middleware, API handlers, and services.
 * Note: Preserves existing runtime behavior cleanly without altering app logic.
 */

import crypto from 'node:crypto';

export type SafeImageMime = 'image/png' | 'image/jpeg' | 'image/webp' | 'image/gif';

export interface BucketPolicy {
  adminOnly: boolean;
  isPublic: boolean;
  maxBytes: number;
  allowedMimes: readonly SafeImageMime[];
  allowedFolders?: readonly string[];
}

export const UPLOAD_BUCKET_POLICIES: Record<string, BucketPolicy> = {
  avatars: {
    adminOnly: false,
    isPublic: true,
    maxBytes: 2 * 1024 * 1024,
    allowedMimes: ['image/png', 'image/jpeg', 'image/webp'],
  },
  'team-logos': {
    adminOnly: false,
    isPublic: true,
    maxBytes: 2 * 1024 * 1024,
    allowedMimes: ['image/png', 'image/jpeg', 'image/webp'],
  },
  'payment-proofs': {
    adminOnly: false,
    isPublic: false,
    maxBytes: 5 * 1024 * 1024,
    allowedMimes: ['image/png', 'image/jpeg', 'image/webp'],
  },
  'dispute-evidence': {
    adminOnly: false,
    isPublic: false,
    maxBytes: 5 * 1024 * 1024,
    allowedMimes: ['image/png', 'image/jpeg', 'image/webp'],
  },
  'homepage-media': {
    adminOnly: true,
    isPublic: true,
    maxBytes: 8 * 1024 * 1024,
    allowedMimes: ['image/png', 'image/jpeg', 'image/webp', 'image/gif'],
    allowedFolders: ['banners', 'cms', 'posters'],
  },
  'tournament-banners': {
    adminOnly: true,
    isPublic: true,
    maxBytes: 8 * 1024 * 1024,
    allowedMimes: ['image/png', 'image/jpeg', 'image/webp', 'image/gif'],
    allowedFolders: ['banners', 'posters'],
  },
  'match-assets': {
    adminOnly: true,
    isPublic: true,
    maxBytes: 8 * 1024 * 1024,
    allowedMimes: ['image/png', 'image/jpeg', 'image/webp', 'image/gif'],
    allowedFolders: ['qr-codes', 'payout-receipts', 'withdrawal-cancellations', 'assets', 'posters'],
  },
};

const MIME_TO_EXT: Record<SafeImageMime, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
  'image/gif': 'gif',
};

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function isUuid(value: string | null | undefined): boolean {
  if (!value) return false;
  return UUID_REGEX.test(value.trim());
}

/**
 * Prevents CWE-1236 CSV / Spreadsheet Formula Injection by neutralizing cells
 * starting with =, +, -, @, tab, or carriage return, and quoting safely.
 */
export function escapeCsvCell(value: string | number | null | undefined): string {
  const raw = String(value ?? '').replace(/\r\n/g, '\n');
  const trimmedStart = raw.replace(/^ +/, '');
  const isFormulaRisk = /^[=+\-@\t\r]/.test(trimmedStart);
  const safe = isFormulaRisk ? `'${raw}` : raw;

  if (safe.includes(',') || safe.includes('"') || safe.includes('\n')) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

/**
 * Strips PostgREST .or(...) filter syntax operators (commas, parens, wildcards, newlines)
 * so user input cannot inject arbitrary filter clauses.
 */
export function sanitizePostgrestFilterTerm(input: string, maxLength = 60): string {
  return input
    .replace(/[,()*\\;\r\n]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLength);
}

/**
 * Inspects real binary file magic headers instead of trusting browser file extensions or MIME headers.
 * Rejects HTML, SVG scripts, PHP, executables, ZIPs, or spoofed payloads renamed to .png/.jpg.
 */
export function inspectImageMagicBytes(bytes: Uint8Array): SafeImageMime | null {
  if (bytes.length < 12) return null;

  // Reject text-based script/HTML/SVG payloads immediately even if padded later
  const headText = new TextDecoder('utf-8', { fatal: false })
    .decode(bytes.subarray(0, Math.min(bytes.length, 64)))
    .trimStart()
    .toLowerCase();
  if (
    headText.startsWith('<svg') ||
    headText.startsWith('<?xml') ||
    headText.startsWith('<!doctype') ||
    headText.startsWith('<html') ||
    headText.startsWith('<script') ||
    headText.startsWith('<?php')
  ) {
    return null;
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return 'image/png';
  }

  // JPEG: FF D8 FF
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return 'image/jpeg';
  }

  // WebP: RIFF....WEBP
  if (
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return 'image/webp';
  }

  // GIF87a / GIF89a
  if (
    bytes[0] === 0x47 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x38 &&
    (bytes[4] === 0x37 || bytes[4] === 0x39) &&
    bytes[5] === 0x61
  ) {
    return 'image/gif';
  }

  return null;
}

/**
 * Sanitizes inline SVG strings if ever needed for static asset normalization:
 * strips script tags, foreignObject, event handlers, and javascript: URIs.
 */
export function sanitizeSvgMarkup(svg: string): string {
  return svg
    .replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, '')
    .replace(/<foreignObject[\s\S]*?>[\s\S]*?<\/foreignObject>/gi, '')
    .replace(/\son[a-z]+\s*=\s*(['"])[\s\S]*?\1/gi, '')
    .replace(/\son[a-z]+\s*=\s*[^\s>]+/gi, '')
    .replace(/(href|xlink:href)\s*=\s*(['"])\s*javascript:[\s\S]*?\2/gi, '$1="#"');
}

export function buildSafeStoragePath(params: {
  ownerPrefix: string;
  folder?: string | null;
  mime: SafeImageMime;
  allowedFolders?: readonly string[];
}): string {
  const ext = MIME_TO_EXT[params.mime];
  const randomId = `${Date.now()}-${crypto.randomBytes(8).toString('hex')}`;

  const cleanOwner = params.ownerPrefix.replace(/[^a-zA-Z0-9_-]/g, '');
  const requestedFolder = (params.folder ?? '').replace(/[^a-zA-Z0-9_-]/g, '');

  if (
    requestedFolder &&
    params.allowedFolders &&
    params.allowedFolders.includes(requestedFolder)
  ) {
    return cleanOwner ? `${cleanOwner}/${requestedFolder}/${randomId}.${ext}` : `${requestedFolder}/${randomId}.${ext}`;
  }

  return cleanOwner ? `${cleanOwner}/${randomId}.${ext}` : `${randomId}.${ext}`;
}

export function isValidHttpsPushEndpoint(endpoint: string): boolean {
  try {
    const parsed = new URL(endpoint);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    // Block loopback & private RFC1918 targets to prevent SSRF via push endpoint storage
    if (
      host === 'localhost' ||
      host.startsWith('127.') ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      host === '169.254.169.254' ||
      host.endsWith('.internal')
    ) {
      return false;
    }
    return Boolean(host.includes('.'));
  } catch {
    return false;
  }
}
