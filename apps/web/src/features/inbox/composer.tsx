'use client';

import { ImagePlus, Lock, SendHorizontal, StickyNote } from 'lucide-react';
import { useState, type KeyboardEvent } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Field, Input, Select } from '@/components/ui/form';
import { ImageField, MediaPickerDialog } from '@/features/media/media-picker';
import { useTemplates } from '@/features/templates/hooks';
import { TemplateBubble } from '@/features/templates/phone-preview';
import { errorMessage } from '@/lib/api';
import type { MediaAsset } from '@/lib/types';
import { cn } from '@/lib/utils';
import { useAddNote, useSendReply } from './hooks';

interface ComposerProps {
  conversationId: string;
  connectionId: string;
  /** False once 24 hours have passed since the contact's last message. */
  windowOpen: boolean;
  optedOut: boolean;
}

function TemplateReplyDialog({ conversationId, connectionId, open, onClose }: { conversationId: string; connectionId: string; open: boolean; onClose: () => void }) {
  const { data: templates } = useTemplates({ status: 'approved', connectionId });
  const send = useSendReply(conversationId);
  const [templateId, setTemplateId] = useState('');
  const [values, setValues] = useState<Record<string, string>>({});
  const [image, setImage] = useState<MediaAsset | null>(null);

  const template = templates?.find((t) => t.id === templateId);
  const headerImage = image ?? template?.headerMedia ?? null;
  const filled = { ...template?.content.samples, ...values };
  const ready = !!template && template.variables.every((v) => filled[v]?.trim()) && (template.content.header.type !== 'IMAGE' || !!headerImage);

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Send a template"
      description="Outside the 24-hour window, WhatsApp only allows approved templates."
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button
            loading={send.isPending}
            disabled={!ready}
            onClick={() =>
              send.mutate(
                { type: 'template', templateId, mediaAssetId: headerImage?.id ?? null, variables: filled },
                { onSuccess: () => (toast.success('Template sent'), onClose()), onError: (e) => toast.error(errorMessage(e)) },
              )
            }
          >
            Send template
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <Field label="Template">
          {(props) => (
            <Select
              {...props}
              value={templateId}
              onChange={(e) => {
                setTemplateId(e.target.value);
                setValues({});
                setImage(null);
              }}
            >
              <option value="" disabled>
                {templates?.length ? 'Choose a template…' : 'No approved templates on this number'}
              </option>
              {templates?.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </Select>
          )}
        </Field>
        {template?.variables.map((variable) => (
          <Field key={variable} label={`Value for {{${variable}}}`}>
            {(props) => <Input {...props} value={filled[variable] ?? ''} onChange={(e) => setValues({ ...values, [variable]: e.target.value })} />}
          </Field>
        ))}
        {template?.content.header.type === 'IMAGE' && <ImageField asset={headerImage} onChange={setImage} />}
        {template && (
          <div className="rounded-xl bg-chat-bg p-3">
            <TemplateBubble content={template.content} headerImageUrl={headerImage?.url} values={filled} />
          </div>
        )}
      </div>
    </Dialog>
  );
}

/** Free-form text and images inside the service window; templates outside it (INB-03, SND-07). */
export function Composer({ conversationId, connectionId, windowOpen, optedOut }: ComposerProps) {
  const [text, setText] = useState('');
  const [picking, setPicking] = useState(false);
  const [templating, setTemplating] = useState(false);
  const [noteMode, setNoteMode] = useState(false);
  const send = useSendReply(conversationId);
  const addNote = useAddNote(conversationId);
  const onError = (e: unknown) => toast.error(errorMessage(e));
  const busy = send.isPending || addNote.isPending;
  // Replies need an open window and a reachable contact; notes can always be written.
  const canReply = windowOpen && !optedOut;
  const writingNote = noteMode || !canReply;

  const sendText = () => {
    const body = text.trim();
    if (!body || busy) return;
    if (writingNote) addNote.mutate(body, { onSuccess: () => setText(''), onError });
    else send.mutate({ type: 'text', text: body }, { onSuccess: () => setText(''), onError });
  };
  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      sendText();
    }
  };

  return (
    <div className="border-t border-border bg-surface">
      {!canReply && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-2.5">
          <p className="flex items-center gap-2.5 text-[13px] text-muted">
            <Lock className="size-4 shrink-0" aria-hidden />
            {optedOut ? 'This contact opted out, so they cannot be messaged.' : 'The 24-hour reply window has closed.'}
          </p>
          {!optedOut && (
            <Button size="sm" onClick={() => setTemplating(true)}>
              Send a template
            </Button>
          )}
          <TemplateReplyDialog conversationId={conversationId} connectionId={connectionId} open={templating} onClose={() => setTemplating(false)} />
        </div>
      )}
      <div className={cn('flex items-end gap-2 p-3', writingNote && 'bg-warning-soft/60')}>
      {canReply && (
        <Button variant="ghost" size="icon" aria-label="Send an image" title="Send an image" onClick={() => setPicking(true)} disabled={noteMode} className="h-10 w-10">
          <ImagePlus className="size-5" />
        </Button>
      )}
      {canReply && (
        <Button
          variant="ghost"
          size="icon"
          aria-label="Write an internal note"
          aria-pressed={noteMode}
          title={noteMode ? 'Back to replying' : 'Write an internal note'}
          onClick={() => setNoteMode((v) => !v)}
          className={cn('h-10 w-10', noteMode && 'bg-warning-soft text-warning-soft-fg hover:bg-warning-soft')}
        >
          <StickyNote className="size-5" />
        </Button>
      )}
      <textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={onKeyDown}
        rows={1}
        placeholder={writingNote ? 'Write a note for your team. The contact will not see it.' : 'Write a reply'}
        aria-label={writingNote ? 'Internal note' : 'Reply'}
        className="max-h-32 min-h-10 flex-1 resize-none rounded-2xl border border-border-strong bg-surface px-4 py-2.5 text-sm placeholder:text-faint focus:border-primary focus:outline-none [field-sizing:content]"
      />
      <Button size="icon" aria-label={writingNote ? 'Save note' : 'Send'} onClick={sendText} loading={busy} disabled={!text.trim()} className="h-10 w-10 rounded-full">
        {!busy && (writingNote ? <StickyNote className="size-[18px]" /> : <SendHorizontal className="size-[18px]" />)}
      </Button>
      <MediaPickerDialog
        open={picking}
        onClose={() => setPicking(false)}
        onPick={(asset) => send.mutate({ type: 'image', mediaAssetId: asset.id, caption: text.trim() }, { onSuccess: () => setText(''), onError })}
      />
      </div>
    </div>
  );
}
