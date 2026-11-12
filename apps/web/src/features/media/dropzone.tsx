'use client';

import { UploadCloud } from 'lucide-react';
import { useRef, useState, type ReactNode } from 'react';
import { Spinner } from '@/components/ui/feedback';
import { cn } from '@/lib/utils';

interface DropzoneProps {
  accept: string;
  onFiles: (files: File[]) => void;
  busy?: boolean;
  multiple?: boolean;
  title: string;
  hint: ReactNode;
  compact?: boolean;
}

/** Drag-and-drop or click-to-pick file upload (MED-01). */
export function Dropzone({ accept, onFiles, busy, multiple, title, hint, compact }: DropzoneProps) {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  return (
    <button
      type="button"
      disabled={busy}
      onClick={() => input.current?.click()}
      onDragOver={(event) => {
        event.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(event) => {
        event.preventDefault();
        setOver(false);
        const files = [...event.dataTransfer.files];
        if (files.length > 0) onFiles(multiple ? files : files.slice(0, 1));
      }}
      className={cn(
        'flex w-full flex-col items-center justify-center rounded-xl border-2 border-dashed px-6 text-center transition-colors',
        compact ? 'py-6' : 'py-10',
        over ? 'border-primary bg-primary-soft' : 'border-border-strong bg-surface hover:border-primary hover:bg-subtle',
      )}
    >
      {busy ? <Spinner className="size-6" /> : <UploadCloud className="size-7 text-muted" aria-hidden />}
      <span className="mt-2.5 text-sm font-medium">{busy ? 'Uploading…' : title}</span>
      <span className="mt-1 text-[13px] text-muted">{hint}</span>
      <input
        ref={input}
        type="file"
        accept={accept}
        multiple={multiple}
        hidden
        onChange={(event) => {
          const files = [...(event.target.files ?? [])];
          if (files.length > 0) onFiles(files);
          event.target.value = '';
        }}
      />
    </button>
  );
}
