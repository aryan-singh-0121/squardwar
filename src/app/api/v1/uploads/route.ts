/**
 * File: src/app/api/v1/uploads/route.ts
 * Kya Kam Hai (Job): Backend API route (POST) handling /api/v1/uploads requests.
 * Controls Features: Distributed rate limiting & Cloudflare D1 tracking, Super-Admin & Staff-Admin RBAC access control.
 * Security & Parity: Keeps strict input validation and zero unauthorized data leaks.
 * Exports: POST.
 * Tables: profiles, media_assets.
 * Runtime Scope: Server/Edge Runtime with Zod/auth guards | Squad War Platform.
 */

import { NextResponse, type NextRequest } from 'next/server';
import { getAuthorizedAdminContext } from '@/features/auth/admin-access';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { createServiceRoleSupabaseClient } from '@/lib/supabase/admin';
import { checkSharedRateLimit } from '@/lib/utilities/rate-limit';
import { hashRateLimitKey } from '@/lib/security/cloudflare';
import { resolveClientIp } from '@/lib/utilities/turnstile';
import {
  buildSafeStoragePath,
  inspectImageMagicBytes,
  UPLOAD_BUCKET_POLICIES,
} from '@/lib/utilities/upload-security';
import { uploadPublicImageToCloudflareR2 } from '@/lib/cloudflare/edge-client';
import type { AdminCapability } from '@/lib/permissions/roles';

function getRequiredAdminCapability(bucket: string): AdminCapability {
  if (bucket === 'tournament-banners') return 'manage_tournaments';
  if (bucket === 'match-assets') return 'manage_matches';
  return 'manage_media';
}

const MAX_UPLOAD_REQUEST_BYTES = 9 * 1024 * 1024; // 8 MB bucket max + multipart framing overhead

async function readBoundedUploadBody(
  body: ReadableStream<Uint8Array>,
  maxBytes: number
): Promise<Uint8Array | null> {
  const reader = body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (!value || value.byteLength === 0) continue;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel().catch(() => undefined);
      return null;
    }
    chunks.push(value);
  }

  const combined = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    combined.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return combined;
}

export async function POST(request: NextRequest) {
  const ip = resolveClientIp(request.headers);
  const ipRateKey = await hashRateLimitKey('upload_ip', ip);
  const ipLimit = await checkSharedRateLimit(ipRateKey, 30, 60_000);
  if (!ipLimit.allowed) {
    return NextResponse.json(
      { error: `Too many uploads. Retry in ${ipLimit.retryAfterSeconds}s.` },
      { status: 429 }
    );
  }

  const contentTypeHeader = request.headers.get('content-type') ?? '';
  if (!contentTypeHeader.toLowerCase().includes('multipart/form-data')) {
    return NextResponse.json({ error: 'Content-Type must be multipart/form-data' }, { status: 400 });
  }

  const rawLength = request.headers.get('content-length');
  if (rawLength !== null) {
    const parsedLength = Number(rawLength);
    if (!Number.isFinite(parsedLength) || parsedLength <= 0 || parsedLength > MAX_UPLOAD_REQUEST_BYTES) {
      return NextResponse.json(
        { error: 'Upload request exceeds maximum 9 MB payload limit' },
        { status: parsedLength > MAX_UPLOAD_REQUEST_BYTES ? 413 : 400 }
      );
    }
  }

  if (!request.body) {
    return NextResponse.json({ error: 'Empty multipart form payload' }, { status: 400 });
  }

  const boundedBytes = await readBoundedUploadBody(request.body, MAX_UPLOAD_REQUEST_BYTES);
  if (!boundedBytes) {
    return NextResponse.json(
      { error: 'Upload request exceeds maximum 9 MB payload limit' },
      { status: 413 }
    );
  }

  let formData: FormData;
  try {
    const boundedBuffer = boundedBytes.buffer.slice(
      boundedBytes.byteOffset,
      boundedBytes.byteOffset + boundedBytes.byteLength
    ) as ArrayBuffer;
    formData = await new Request(request.url, {
      method: 'POST',
      headers: { 'content-type': contentTypeHeader },
      body: boundedBuffer,
    }).formData();
  } catch {
    return NextResponse.json({ error: 'Invalid multipart form payload' }, { status: 400 });
  }

  const bucket = String(formData.get('bucket') ?? '').trim();
  const folder = formData.get('folder') ? String(formData.get('folder')).trim() : null;
  const registerAsset = String(formData.get('registerAsset') ?? '') === 'true';
  const fileEntry = formData.get('file');

  const policy = UPLOAD_BUCKET_POLICIES[bucket];
  if (!policy) {
    return NextResponse.json({ error: 'Unsupported or disallowed storage bucket' }, { status: 400 });
  }

  if (!(fileEntry instanceof File)) {
    return NextResponse.json({ error: 'Image file is required' }, { status: 400 });
  }

  if (fileEntry.size <= 0 || fileEntry.size > policy.maxBytes) {
    const mb = Math.round((policy.maxBytes / (1024 * 1024)) * 10) / 10;
    return NextResponse.json({ error: `File size must be between 1 byte and ${mb} MB` }, { status: 400 });
  }

  const serviceClient = createServiceRoleSupabaseClient();
  if (!serviceClient) {
    return NextResponse.json({ error: 'Storage service not configured' }, { status: 503 });
  }

  let ownerPrefix = '';

  if (policy.adminOnly) {
    const capability = getRequiredAdminCapability(bucket);
    const adminCtx = await getAuthorizedAdminContext(capability);
    // Tournament managers & super admins also hold manage_media; accept either for shared admin assets
    if (!adminCtx.authorized) {
      const fallbackMediaCtx = await getAuthorizedAdminContext('manage_media');
      if (!fallbackMediaCtx.authorized) {
        return NextResponse.json({ error: 'Admin authorization required for this bucket' }, { status: 403 });
      }
    }
  } else {
    const supabase = await createServerSupabaseClient();
    if (!supabase) {
      return NextResponse.json({ error: 'Supabase not configured' }, { status: 503 });
    }
    const { data: auth } = await supabase.auth.getUser();
    if (!auth.user) {
      return NextResponse.json({ error: 'Authentication required to upload files' }, { status: 401 });
    }

    const userRateKey = await hashRateLimitKey('upload_user', auth.user.id);
    const userLimit = await checkSharedRateLimit(userRateKey, 15, 60_000);
    if (!userLimit.allowed) {
      return NextResponse.json(
        { error: `Upload rate limit exceeded. Retry in ${userLimit.retryAfterSeconds}s.` },
        { status: 429 }
      );
    }

    const { data: profile } = await supabase
      .from('profiles')
      .select('account_status')
      .eq('id', auth.user.id)
      .maybeSingle();

    if (profile && profile.account_status !== 'active') {
      return NextResponse.json({ error: 'Restricted accounts cannot upload files' }, { status: 403 });
    }

    // Force path isolation to authenticated user UUID folder
    ownerPrefix = auth.user.id;
  }

  // Deep binary inspection: verify magic bytes instead of trusting file.name or file.type
  const buffer = await fileEntry.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  const detectedMime = inspectImageMagicBytes(bytes);

  if (!detectedMime || !policy.allowedMimes.includes(detectedMime)) {
    return NextResponse.json(
      {
        error: `Invalid or unsafe image file. Allowed verified formats for ${bucket}: ${policy.allowedMimes.join(', ')}`,
      },
      { status: 400 }
    );
  }

  const safePath = buildSafeStoragePath({
    ownerPrefix,
    folder,
    mime: detectedMime,
    allowedFolders: policy.allowedFolders,
  });

  let publicUrl = safePath;
  let storageProvider: 'cloudflare_r2' | 'supabase' = 'supabase';

  // Offload public media buckets to Cloudflare R2 (10 GB free storage, zero egress) when configured
  const r2Result = policy.isPublic
    ? await uploadPublicImageToCloudflareR2({
        bucket,
        path: safePath,
        bytes,
        mime: detectedMime,
      })
    : null;

  if (r2Result) {
    publicUrl = r2Result.publicUrl;
    storageProvider = 'cloudflare_r2';
  } else {
    const { error: uploadError } = await serviceClient.storage
      .from(bucket)
      .upload(safePath, bytes, {
        contentType: detectedMime,
        cacheControl: '3600',
        upsert: false,
      });

    if (uploadError) {
      return NextResponse.json({ error: uploadError.message }, { status: 400 });
    }

    publicUrl = policy.isPublic
      ? serviceClient.storage.from(bucket).getPublicUrl(safePath).data.publicUrl
      : safePath;
  }

  if (registerAsset && (bucket === 'homepage-media' || bucket === 'tournament-banners')) {
    const cleanFileName = fileEntry.name.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 120) || safePath;
    await serviceClient.from('media_assets').insert({
      storage_path: publicUrl,
      bucket_name: bucket,
      file_name: cleanFileName,
      media_type: detectedMime,
      file_size: bytes.byteLength,
      uploaded_by: null,
    });
  }

  return NextResponse.json(
    {
      ok: true,
      storage: storageProvider,
      bucket,
      path: r2Result?.key ?? safePath,
      publicUrl,
      mime: detectedMime,
      size: bytes.byteLength,
    },
    { status: 201 }
  );
}
