/**
 * Official Squad War Android APK direct download endpoint.
 * Resolves to the latest signed APK build for mobile installation.
 */
export const SQUADWAR_APK_DOWNLOAD_URL =
  process.env.NEXT_PUBLIC_APK_DOWNLOAD_URL?.trim() ||
  'https://squardwar-downloadapk.lovable.app/api/public/download/latest';
