'use client';

import { Image as ImageIcon, Search, Trash2 } from 'lucide-react';
import { useDeferredValue, useState } from 'react';
import { toast } from 'sonner';
import { Card } from '@/components/ui/card';
import { EmptyState, ErrorState, PageLoader } from '@/components/ui/feedback';
import { Input } from '@/components/ui/form';
import { PageHeader } from '@/components/ui/page-header';
import { Dropzone } from '@/features/media/dropzone';
import { useDeleteMedia, useMedia, useUploadMedia } from '@/features/media/hooks';
import { IMAGE_ACCEPT, IMAGE_HINT } from '@/features/media/media-picker';
import { errorMessage } from '@/lib/api';
import { formatBytes } from '@/lib/format';
import type { MediaAsset } from '@/lib/types';

function usageLabel(usage: MediaAsset['usage']) {
  const parts = Object.entries(usage)
    .filter(([, count]) => count > 0)
    .map(([what, count]) => `${count} ${count === 1 ? what.replace(/s$/, '') : what}`);
  return parts.length > 0 ? `Used in ${parts.join(', ')}` : 'Not used yet';
}

export default function MediaPage() {
  const [search, setSearch] = useState('');
  const deferred = useDeferredValue(search.trim());
  const { data, error, isPending, refetch } = useMedia(deferred);
  const upload = useUploadMedia();
  const remove = useDeleteMedia();

  const uploadAll = async (files: File[]) => {
    for (const file of files) {
      await upload.mutateAsync(file).catch((e) => toast.error(`${file.name}: ${errorMessage(e)}`));
    }
  };

  return (
    <>
      <PageHeader title="Media library" description="Upload images once and reuse them in templates, campaigns and replies. ChatWave optimises each image for WhatsApp." />
      <div className="space-y-5">
        <Dropzone accept={IMAGE_ACCEPT} multiple busy={upload.isPending} title="Drop images here, or click to choose" hint={IMAGE_HINT} onFiles={uploadAll} />
        <div className="relative max-w-xs">
          <Search className="pointer-events-none absolute top-3 left-3 size-4 text-faint" aria-hidden />
          <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search by file name" aria-label="Search images" className="pl-9" />
        </div>
        {isPending ? (
          <PageLoader />
        ) : error ? (
          <ErrorState error={error} retry={refetch} />
        ) : data.length === 0 ? (
          <Card>
            <EmptyState
              icon={ImageIcon}
              title={deferred ? 'No images match that search' : 'No images yet'}
              description={deferred ? 'Try a different file name.' : 'Upload a banner or product photo to use as a template header.'}
            />
          </Card>
        ) : (
          <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
            {data.map((asset) => (
              <li key={asset.id} className="group overflow-hidden rounded-xl border border-border bg-surface shadow-card">
                <a href={asset.url} target="_blank" rel="noreferrer" className="block aspect-[4/3] bg-subtle">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={asset.thumbUrl} alt={asset.name} className="size-full object-cover" loading="lazy" />
                </a>
                <div className="flex items-start gap-2 p-3">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[13px] font-medium" title={asset.name}>
                      {asset.name}
                    </p>
                    <p className="text-xs text-muted">
                      {asset.width}×{asset.height} · {formatBytes(asset.bytes)}
                    </p>
                    <p className="mt-0.5 text-xs text-faint">{usageLabel(asset.usage)}</p>
                  </div>
                  <button
                    type="button"
                    aria-label={`Delete ${asset.name}`}
                    onClick={() => remove.mutate(asset.id, { onSuccess: () => toast.success('Image deleted'), onError: (e) => toast.error(errorMessage(e)) })}
                    className="rounded-md p-1.5 text-faint hover:bg-danger-soft hover:text-danger"
                  >
                    <Trash2 className="size-4" />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </>
  );
}
