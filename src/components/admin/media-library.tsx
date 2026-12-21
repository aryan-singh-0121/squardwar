'use client';

/**
 * File: src/components/admin/media-library.tsx
 * Purpose: Admin Console interactive client UI module for tournament, player, or treasury operations.
 * Exports: AdminMediaLibrary.
 * Key internal imports: @/i18n/navigation, @/lib/utilities/upload-client, @/components/ui/card, @/compo...
 * Client Component ('use client') | Hooks: useState, useRouter.
 * Scope: Mounted inside /[locale]/admin/* routes and guarded by /ffadmin or /staff-admin session access.
 * Note: Preserves existing runtime behavior cleanly without altering app logic.
 */

import { useState } from 'react';
import { toast } from 'sonner';
import { Image as ImageIcon, Upload, Copy } from 'lucide-react';
import { useRouter } from '@/i18n/navigation';
import { uploadSecureImage } from '@/lib/utilities/upload-client';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';

interface AssetRow {
  id: string;
  storage_path: string;
  bucket_name: string;
  file_name: string;
  media_type: string;
  created_at: string;
}

export function AdminMediaLibrary({
  assets,
}: {
  assets: AssetRow[];
  userId?: string;
}) {
  const router = useRouter();
  const [bucket, setBucket] = useState<'homepage-media' | 'tournament-banners'>('homepage-media');
  const [uploading, setUploading] = useState(false);

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 8 * 1024 * 1024) {
      toast.error('File must be under 8 MB.');
      return;
    }
    setUploading(true);
    try {
      const { error } = await uploadSecureImage({
        bucket,
        folder: bucket === 'homepage-media' ? 'cms' : 'banners',
        file,
        registerAsset: true,
      });
      if (error) {
        toast.error(error);
        return;
      }
      toast.success('Media verified & uploaded securely.');
      router.refresh();
    } finally {
      setUploading(false);
    }
  };

  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-4">
        <CardTitle className="flex items-center gap-2">
          <ImageIcon className="h-5 w-5 text-cyan-400" />
          <span>Media Library</span>
        </CardTitle>
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={bucket}
            onChange={(e) => setBucket(e.target.value as 'homepage-media' | 'tournament-banners')}
            className="h-9 rounded-lg border border-slate-700 bg-slate-950 px-3 text-xs text-white"
          >
            <option value="homepage-media">homepage-media</option>
            <option value="tournament-banners">tournament-banners</option>
          </select>
          <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg bg-cyan-400 px-3 py-2 text-xs font-bold text-slate-950">
            <Upload className="h-3.5 w-3.5" />
            <span>{uploading ? 'Uploading...' : 'Upload Asset'}</span>
            <input type="file" accept="image/png,image/jpeg,image/webp,image/gif" className="hidden" onChange={handleUpload} />
          </label>
        </div>
      </CardHeader>
      <CardContent>
        {assets.length === 0 ? (
          <p className="text-sm text-slate-400">No media assets uploaded yet.</p>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {assets.map((a) => (
              <div key={a.id} className="overflow-hidden rounded-xl border border-slate-800 bg-slate-950/60">
                <img src={a.storage_path} alt={a.file_name} className="h-36 w-full object-cover" />
                <div className="flex items-center justify-between p-3 text-xs">
                  <span className="truncate text-slate-200">{a.file_name}</span>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => {
                      navigator.clipboard.writeText(a.storage_path);
                      toast.success('URL copied');
                    }}
                  >
                    <Copy className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
