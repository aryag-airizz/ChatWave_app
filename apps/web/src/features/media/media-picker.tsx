'use client';

import { Check, ImagePlus } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { PageLoader } from '@/components/ui/feedback';
import { errorMessage } from '@/lib/api';
import type { MediaAsset } from '@/lib/types';
import { cn } from '@/lib/utils';
import { Dropzone } from './dropzone';
import { useMedia, useUploadMedia } from './hooks';

export const IMAGE_ACCEPT = 'image/jpeg,image/png';
export const IMAGE_HINT = 'JPEG or PNG, up to 5 MB';

interface MediaPickerDialogProps {
  open: boolean;
  onClose: () => void;
  onPick: (asset: MediaAsset) => void;
  selectedId?: string | null;
}

/** Pick an image from the library or upload a new one without leaving the screen (TPL-12). */
export function MediaPickerDialog({ open, onClose, onPick, selectedId }: MediaPickerDialogProps) {
  const { data, isPending } = useMedia();
  const upload = useUploadMedia();
  const pick = (asset: MediaAsset) => {
    onPick(asset);
    onClose();
  };
  return (
    <Dialog open={open} onClose={onClose} title="Choose an image" size="lg">
      <div className="space-y-4">
        <Dropzone
          compact
          accept={IMAGE_ACCEPT}
          busy={upload.isPending}
          title="Upload a new image"
          hint={IMAGE_HINT}
          onFiles={([file]) => file && upload.mutate(file, { onSuccess: pick, onError: (e) => toast.error(errorMessage(e)) })}
        />
        {isPending ? (
          <PageLoader />
        ) : data && data.length > 0 ? (
          <ul className="grid grid-cols-3 gap-3 sm:grid-cols-4">
            {data.map((asset) => (
              <li key={asset.id}>
                <button
                  type="button"
                  onClick={() => pick(asset)}
                  aria-pressed={asset.id === selectedId}
                  className={cn('group relative block aspect-square w-full overflow-hidden rounded-lg border-2 bg-subtle', asset.id === selectedId ? 'border-primary' : 'border-transparent hover:border-border-strong')}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={asset.thumbUrl} alt={asset.name} className="size-full object-cover" loading="lazy" />
                  {asset.id === selectedId && (
                    <span className="absolute top-1.5 right-1.5 flex size-5 items-center justify-center rounded-full bg-primary text-primary-fg">
                      <Check className="size-3.5" aria-hidden />
                    </span>
                  )}
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="py-4 text-center text-sm text-muted">Your library is empty. Upload an image above.</p>
        )}
      </div>
    </Dialog>
  );
}

interface ImageFieldProps {
  asset: Pick<MediaAsset, 'id' | 'name' | 'thumbUrl'> | null;
  onChange: (asset: MediaAsset) => void;
  emptyLabel?: string;
}

/** Shows the chosen image with a button to change it. */
export function ImageField({ asset, onChange, emptyLabel = 'Choose image' }: ImageFieldProps) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <div className="flex items-center gap-3">
        {asset ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={asset.thumbUrl} alt={asset.name} className="size-16 rounded-lg border border-border object-cover" />
        ) : (
          <div className="flex size-16 items-center justify-center rounded-lg border border-dashed border-border-strong text-faint">
            <ImagePlus className="size-5" aria-hidden />
          </div>
        )}
        <div className="min-w-0">
          {asset && <p className="mb-1 truncate text-[13px] text-muted">{asset.name}</p>}
          <Button variant="secondary" size="sm" onClick={() => setOpen(true)}>
            {asset ? 'Change image' : emptyLabel}
          </Button>
        </div>
      </div>
      <MediaPickerDialog open={open} onClose={() => setOpen(false)} onPick={onChange} selectedId={asset?.id} />
    </>
  );
}
