/**
 * File: src/lib/utilities/upload-client.ts
 * Kya Kam Hai (Job): Infrastructure library (utilities/upload-client) shared across middleware, APIs & SSR.
 * Controls Features: Validated image upload & R2/Supabase media storage.
 * Security & Parity: Keeps strict input validation and zero unauthorized data leaks.
 * Exports: SecureUploadResponse, uploadSecureImage.
 * Endpoints: /api/v1/uploads.
 * Runtime Scope: Server/Edge Runtime | Squad War Platform.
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
