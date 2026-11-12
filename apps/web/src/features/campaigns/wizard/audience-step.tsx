'use client';

import { FileSpreadsheet, Filter, Tags, Users, type LucideIcon } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/feedback';
import { useContacts, useImport, useSegments, useTags } from '@/features/contacts/hooks';
import { ImportFlow } from '@/features/contacts/import-flow';
import { formatNumber } from '@/lib/format';
import { cn } from '@/lib/utils';
import type { StepProps } from './types';

type Mode = 'import' | 'tags' | 'segment' | 'all';

const MODES: Array<{ id: Mode; icon: LucideIcon; title: string; description: string }> = [
  { id: 'import', icon: FileSpreadsheet, title: 'Upload a list', description: 'A CSV or Excel file for this campaign' },
  { id: 'tags', icon: Tags, title: 'Contacts with tags', description: 'People you tagged earlier' },
  { id: 'segment', icon: Filter, title: 'A saved segment', description: 'Contacts matching your rules' },
  { id: 'all', icon: Users, title: 'All contacts', description: 'Everyone in this workspace' },
];

function ImportedList({ importId, onReplace }: { importId: string; onReplace: () => void }) {
  const { data: job } = useImport(importId);
  if (!job) return <Spinner />;
  return (
    <div className="flex flex-wrap items-center gap-3 rounded-lg border border-border bg-subtle px-4 py-3">
      <FileSpreadsheet className="size-5 text-primary" aria-hidden />
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium">{job.fileName}</p>
        <p className="text-[13px] text-muted">
          {job.status === 'completed' ? `${formatNumber(job.valid)} contacts ready` : job.status === 'processing' ? 'Still importing…' : `Import ${job.status}`}
          {job.invalid + job.duplicates > 0 && ` · ${formatNumber(job.invalid + job.duplicates)} rows skipped`}
        </p>
      </div>
      <Button variant="secondary" size="sm" onClick={onReplace}>
        Use another file
      </Button>
    </div>
  );
}

/** Step 2: who receives the campaign (CMP-06). The file upload runs inside the wizard (CMP-14). */
export function AudienceStep({ draft, onChange }: StepProps) {
  const [mode, setMode] = useState<Mode>(draft.audience?.kind ?? 'import');
  const { data: tags } = useTags();
  const { data: everyone } = useContacts({ page: 1 });
  const { data: segments } = useSegments();
  const segmentId = draft.audience?.kind === 'segment' ? draft.audience.segmentId : null;
  const selectedTags = draft.audience?.kind === 'tags' ? draft.audience.tagIds : [];

  const choose = (next: Mode) => {
    setMode(next);
    if (next === 'all') onChange({ audience: { kind: 'all' } });
    else if (next !== draft.audience?.kind) onChange({ audience: null });
  };
  const toggleTag = (id: string) => {
    const tagIds = selectedTags.includes(id) ? selectedTags.filter((t) => t !== id) : [...selectedTags, id];
    onChange({ audience: tagIds.length > 0 ? { kind: 'tags', tagIds } : null });
  };

  return (
    <div className="space-y-5">
      <div role="radiogroup" aria-label="Audience source" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {MODES.map((option) => (
          <button
            key={option.id}
            type="button"
            role="radio"
            aria-checked={mode === option.id}
            onClick={() => choose(option.id)}
            className={cn('rounded-xl border-2 p-4 text-left transition-colors', mode === option.id ? 'border-primary bg-primary-soft' : 'border-border hover:border-border-strong')}
          >
            <option.icon className={cn('size-5', mode === option.id ? 'text-primary' : 'text-muted')} aria-hidden />
            <p className="mt-2 text-sm font-semibold">{option.title}</p>
            <p className="mt-0.5 text-[13px] leading-snug text-muted">{option.description}</p>
          </button>
        ))}
      </div>

      {mode === 'import' &&
        (draft.audience?.kind === 'import' ? (
          <ImportedList importId={draft.audience.importId} onReplace={() => onChange({ audience: null })} />
        ) : (
          <ImportFlow onComplete={(job) => onChange({ audience: { kind: 'import', importId: job.id } })} />
        ))}

      {mode === 'tags' &&
        (tags && tags.length > 0 ? (
          <fieldset>
            <legend className="mb-2 text-[13px] font-medium">Send to contacts with any of these tags</legend>
            <div className="flex flex-wrap gap-2">
              {tags.map((tag) => {
                const checked = selectedTags.includes(tag.id);
                return (
                  <label
                    key={tag.id}
                    className={cn('inline-flex cursor-pointer items-center gap-2 rounded-full border px-3 py-1.5 text-sm', checked ? 'border-primary bg-primary-soft text-primary-soft-fg' : 'border-border-strong hover:bg-subtle')}
                  >
                    <input type="checkbox" checked={checked} onChange={() => toggleTag(tag.id)} className="sr-only" />
                    {tag.name}
                    <span className="text-xs opacity-70">{formatNumber(tag.contacts)}</span>
                  </label>
                );
              })}
            </div>
          </fieldset>
        ) : (
          <p className="rounded-lg bg-subtle px-4 py-3 text-sm text-muted">No tags yet. Add tags when you import a file, then come back here.</p>
        ))}

      {mode === 'segment' &&
        (segments && segments.length > 0 ? (
          <fieldset>
            <legend className="mb-2 text-[13px] font-medium">Choose a segment</legend>
            <div className="space-y-2">
              {segments.map((segment) => (
                <label
                  key={segment.id}
                  className={cn('flex cursor-pointer items-center gap-3 rounded-lg border px-4 py-3 text-sm', segment.id === segmentId ? 'border-primary bg-primary-soft' : 'border-border-strong hover:bg-subtle')}
                >
                  <input type="radio" name="segment" checked={segment.id === segmentId} onChange={() => onChange({ audience: { kind: 'segment', segmentId: segment.id } })} className="size-4 accent-[var(--primary)]" />
                  <span className="flex-1 font-medium">{segment.name}</span>
                  <span className="text-[13px] text-muted tabular-nums">{formatNumber(segment.counts.eligible)} contacts</span>
                </label>
              ))}
            </div>
            <p className="mt-2 text-[13px] text-muted">The segment is worked out again at launch, so it includes contacts who match by then.</p>
          </fieldset>
        ) : (
          <p className="rounded-lg bg-subtle px-4 py-3 text-sm text-muted">
            No segments yet.{' '}
            <Link href="/contacts/segments" className="font-medium text-primary hover:underline">
              Create one
            </Link>{' '}
            from tags, fields, replies and past campaigns. Your progress here is saved.
          </p>
        ))}

      {mode === 'all' && (
        <p className="rounded-lg bg-subtle px-4 py-3 text-sm">
          All <strong>{everyone ? formatNumber(everyone.total) : '…'}</strong> contacts in this workspace. Opted-out and invalid numbers are left out automatically.
        </p>
      )}
    </div>
  );
}
