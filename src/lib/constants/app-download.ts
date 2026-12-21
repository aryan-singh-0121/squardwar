/**
 * File: src/lib/constants/app-download.ts
 * Kya Kam Hai (Job): Infrastructure library (constants/app-download) shared across middleware, APIs & SSR.
 * Controls Features: local component/helper behavior.
 * Security & Parity: Keeps strict input validation and zero unauthorized data leaks.
 * Exports: SQUADWAR_APK_DOWNLOAD_URL.
 * Dependencies: Node/Web standard APIs.
 * Runtime Scope: Server/Edge Runtime | Squad War Platform.
 */

export const SQUADWAR_APK_DOWNLOAD_URL =
  process.env.NEXT_PUBLIC_APK_DOWNLOAD_URL?.trim() ||
  'https://squardwar-downloadapk.lovable.app/api/public/download/latest';
