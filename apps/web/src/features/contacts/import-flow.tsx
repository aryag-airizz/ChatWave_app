'use client';

import { toAttributeKey } from '@chatwave/contracts';
import { CheckCircle2, Download, FileSpreadsheet } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Callout } from '@/components/ui/feedback';
import { Field, Input, Select } from '@/components/ui/form';
import { Dropzone } from '@/features/media/dropzone';
import { downloadFile, errorMessage } from '@/lib/api';
import { formatNumber } from '@/lib/format';
import type { ImportJob, ImportUpload } from '@/lib/types';
import { useCommitImport, useImport, useUploadImport } from './hooks';

interface ImportFlowProps {
  /** Called when the file has been fully imported. */
  onComplete?: (job: ImportJob) => void;
  /** Shown on the final screen, for example "Use this list". */
  doneAction?: (job: ImportJob) => React.ReactNode;
}

function MappingStep({ upload, onStarted, onBack }: { upload: ImportUpload; onStarted: () => void; onBack: () => void }) {
  const [mapping, setMapping] = useState(upload.suggestedMapping);
  const [consentSource, setConsentSource] = useState('');
  const [consent, setConsent] = useState(false);
  const [tags, setTags] = useState('');
  const commit = useCommitImport();

  const phoneColumns = Object.values(mapping).filter((t) => t === 'phone').length;
  const ready = phoneColumns === 1 && consentSource.trim().length >= 3 && consent;

  const start = () =>
    commit.mutate(
      {
        id: upload.id,
        input: { mapping, consentSource: consentSource.trim(), consentConfirmed: true, tags: tags.split(',').map((t) => t.trim()).filter(Boolean), defaultCountry: 'IN' },
      },
      { onSuccess: onStarted, onError: (error) => toast.error(errorMessage(error)) },
    );

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3 rounded-lg bg-subtle px-3.5 py-3 text-sm">
        <FileSpreadsheet className="size-5 shrink-0 text-primary" aria-hidden />
        <span className="min-w-0 flex-1 truncate font-medium">{upload.fileName}</span>
        <span className="shrink-0 text-muted">{formatNumber(upload.total)} rows</span>
      </div>

      <section>
        <h3 className="text-sm font-semibold">Match your columns</h3>
        <p className="mb-3 text-[13px] text-muted">Tell ChatWave what each column holds. Extra columns become fields you can use in messages.</p>
        <div className="overflow-x-auto rounded-lg border border-border">
          <table className="w-full text-left text-[13px]">
            <thead className="bg-subtle text-xs text-muted">
              <tr>
                <th scope="col" className="px-3 py-2 font-medium">Column in your file</th>
                <th scope="col" className="px-3 py-2 font-medium">Sample</th>
                <th scope="col" className="px-3 py-2 font-medium">Save as</th>
              </tr>
            </thead>
            <tbody>
              {upload.headers.map((header, index) => {
                const attribute = `attr:${toAttributeKey(header)}`;
                return (
                  <tr key={header} className="border-t border-border">
                    <td className="px-3 py-2 font-medium">{header}</td>
                    <td className="max-w-40 truncate px-3 py-2 text-muted">
                      {upload.preview.slice(0, 3).map((row) => row[index]).filter(Boolean).join(', ') || '–'}
                    </td>
                    <td className="px-3 py-1.5">
                      <Select value={mapping[header] ?? 'skip'} onChange={(e) => setMapping({ ...mapping, [header]: e.target.value })} aria-label={`Save ${header} as`} className="h-9 min-w-40">
                        <option value="phone">Phone number</option>
                        <option value="name">Name</option>
                        <option value={attribute}>Field: {toAttributeKey(header)}</option>
                        <option value="skip">Don’t import</option>
                      </Select>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {phoneColumns !== 1 && <p className="mt-2 text-[13px] text-danger">Choose exactly one column as the phone number.</p>}
      </section>

      <section className="space-y-4">
        <div>
          <h3 className="text-sm font-semibold">Consent</h3>
          <p className="text-[13px] leading-relaxed text-muted">
            WhatsApp only allows messages to people who agreed to hear from your business. Sending to others gets numbers blocked.
          </p>
        </div>
        <Field label="Where did these contacts agree?" hint="Stored with every contact as a record of consent.">
          {(props) => <Input {...props} value={consentSource} onChange={(e) => setConsentSource(e.target.value)} placeholder="Event registrations 2025" />}
        </Field>
        <label className="flex cursor-pointer items-start gap-2.5 text-sm leading-snug">
          <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} className="mt-0.5 size-4 accent-[var(--primary)]" />
          I confirm these contacts agreed to receive WhatsApp messages from this business.
        </label>
        <Field label="Tags" optional hint="Separate with commas. Tags let you target this group later.">
          {(props) => <Input {...props} value={tags} onChange={(e) => setTags(e.target.value)} placeholder="expo-2026, kochi" />}
        </Field>
      </section>

      <div className="flex justify-between gap-2">
        <Button variant="ghost" onClick={onBack}>
          Choose another file
        </Button>
        <Button onClick={start} loading={commit.isPending} disabled={!ready}>
          Import {formatNumber(upload.total)} contacts
        </Button>
      </div>
    </div>
  );
}

function ProgressStep({ importId, doneAction, onComplete }: { importId: string; doneAction?: ImportFlowProps['doneAction']; onComplete?: ImportFlowProps['onComplete'] }) {
  const { data: job } = useImport(importId);
  const [notified, setNotified] = useState(false);
  if (job?.status === 'completed' && !notified) {
    setNotified(true);
    onComplete?.(job);
  }

  if (!job || job.status === 'processing' || job.status === 'uploaded') {
    const percent = job && job.total > 0 ? Math.round((job.processed / job.total) * 100) : 0;
    return (
      <div className="py-8 text-center" role="status">
        <p className="text-sm font-medium">Importing contacts… {percent}%</p>
        <div className="mx-auto mt-3 h-2 max-w-sm overflow-hidden rounded-full bg-subtle">
          <div className="h-full rounded-full bg-primary transition-all" style={{ width: `${percent}%` }} />
        </div>
        <p className="mt-2 text-[13px] text-muted">Cleaning numbers and removing duplicates. You can leave this page.</p>
      </div>
    );
  }

  if (job.status === 'failed')
    return (
      <Callout tone="danger" title="The import failed">
        {job.error ?? 'Something went wrong while reading the file.'} Check the file and upload it again.
      </Callout>
    );

  const skipped = job.invalid + job.duplicates;
  return (
    <div className="space-y-5">
      <div className="flex items-start gap-3">
        <CheckCircle2 className="mt-0.5 size-6 shrink-0 text-primary" aria-hidden />
        <div>
          <p className="font-semibold">{formatNumber(job.valid)} contacts imported</p>
          <p className="text-sm text-muted">Contacts already in your workspace were updated instead of duplicated.</p>
        </div>
      </div>
      <dl className="grid grid-cols-3 gap-3 text-center">
        {[
          ['Imported', job.valid],
          ['Invalid numbers', job.invalid],
          ['Repeated in file', job.duplicates],
        ].map(([label, value]) => (
          <div key={label} className="rounded-lg bg-subtle px-2 py-3">
            <dd className="text-xl font-semibold tabular-nums">{formatNumber(value as number)}</dd>
            <dt className="mt-0.5 text-xs text-muted">{label}</dt>
          </div>
        ))}
      </dl>
      <div className="flex flex-wrap items-center justify-between gap-2">
        {skipped > 0 ? (
          <Button variant="secondary" size="sm" onClick={() => downloadFile(`/imports/${job.id}/rejects.csv`, 'rejected-rows.csv').catch((e) => toast.error(errorMessage(e)))}>
            <Download className="size-4" aria-hidden />
            Download {formatNumber(skipped)} skipped rows
          </Button>
        ) : (
          <span />
        )}
        {doneAction?.(job)}
      </div>
    </div>
  );
}

/** Upload → map columns and record consent → import with progress (CNT-01 to CNT-03). */
export function ImportFlow({ onComplete, doneAction }: ImportFlowProps) {
  const upload = useUploadImport();
  const [file, setFile] = useState<ImportUpload | null>(null);
  const [started, setStarted] = useState(false);

  if (file && started) return <ProgressStep importId={file.id} onComplete={onComplete} doneAction={doneAction} />;
  if (file) return <MappingStep upload={file} onStarted={() => setStarted(true)} onBack={() => setFile(null)} />;
  return (
    <div className="space-y-3">
      <Dropzone
        accept=".csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
        busy={upload.isPending}
        title="Drop a CSV or Excel file here, or click to choose"
        hint="First row must be column names. Up to 1,00,000 contacts per file."
        onFiles={([picked]) => picked && upload.mutate(picked, { onSuccess: setFile })}
      />
      {upload.error && <Callout tone="danger">{errorMessage(upload.error)}</Callout>}
    </div>
  );
}
