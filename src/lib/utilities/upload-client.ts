/**
 * File: src/lib/utilities/upload-client.ts
 * Purpose: Core library utility (utilities) providing security, caching, external API, or validation primitives.
 * Exports: SecureUploadResponse, uploadSecureImage.
 * APIs: /api/v1/uploads.
 * Pure deterministic execution aligned with Squad War project build and lint checks.
 * Scope: Shared infrastructure helper imported across proxy middleware, API handlers, and services.
 * Note: Preserves existing runtime behavior cleanly without altering app logic.
 */

export interface SecureUploadResponse {
  ok: boolean;
  bucket: string;
  path: string;
  publicUrl: string;
  mime: string;
  size: number;
}

export async function uploadSecureImage(params: {
  bucket:
    | 'avatars'
    | 'team-logos'
    | 'payment-proofs'
    | 'dispute-evidence'
    | 'homepage-media'
    | 'tournament-banners'
    | 'match-assets';
  file: File;
  folder?: string;
  registerAsset?: boolean;
}): Promise<{ data: SecureUploadResponse | null; error: string | null }> {
  try {
    const formData = new FormData();
    formData.append('bucket', params.bucket);
    if (params.folder) {
      formData.append('folder', params.folder);
    }
    if (params.registerAsset) {
      formData.append('registerAsset', 'true');
    }
    formData.append('file', params.file);

    const res = await fetch('/api/v1/uploads', {
      method: 'POST',
      body: formData,
    });
    const json = (await res.json().catch(() => null)) as
      | (SecureUploadResponse & { error?: string })
      | { error?: string }
      | null;

    if (!res.ok || !json || !('ok' in json)) {
      return {
        data: null,
        error: json?.error ?? `Upload failed (${res.status})`,
      };
    }

    return { data: json, error: null };
  } catch (err) {
    return {
      data: null,
      error: err instanceof Error ? err.message : 'Network error during secure upload',
    };
  }
}
