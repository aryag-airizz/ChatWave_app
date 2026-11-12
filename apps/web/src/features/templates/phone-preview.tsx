'use client';

import { renderTemplateText, type TemplateContent } from '@chatwave/contracts';
import { ExternalLink, Image as ImageIcon, Moon, Phone, Reply, Sun } from 'lucide-react';
import { Fragment, useState, type ReactNode } from 'react';
import { cn } from '@/lib/utils';

const FORMAT_RE = /(```[^`]+```|\*[^*\n]+\*|_[^_\n]+_|~[^~\n]+~|\{\{\s*\w+\s*\}\})/g;

/** Renders WhatsApp's text formatting and highlights variables that have no value yet. */
export function formatWhatsApp(text: string): ReactNode {
  return text.split(FORMAT_RE).map((part, index) => {
    if (/^```[^`]+```$/.test(part)) return <code key={index} className="font-mono text-[0.92em]">{part.slice(3, -3)}</code>;
    if (/^\*[^*\n]+\*$/.test(part)) return <strong key={index}>{part.slice(1, -1)}</strong>;
    if (/^_[^_\n]+_$/.test(part)) return <em key={index}>{part.slice(1, -1)}</em>;
    if (/^~[^~\n]+~$/.test(part)) return <s key={index}>{part.slice(1, -1)}</s>;
    if (/^\{\{\s*\w+\s*\}\}$/.test(part)) return <mark key={index} className="rounded bg-warning-soft px-1 text-warning-soft-fg">{part}</mark>;
    return <Fragment key={index}>{part}</Fragment>;
  });
}

const BUTTON_ICONS = { QUICK_REPLY: Reply, URL: ExternalLink, PHONE_NUMBER: Phone } as const;

interface MessageBubbleProps {
  content: TemplateContent;
  headerImageUrl?: string | null;
  /** Values to show in place of variables; the template's samples by default. */
  values?: Record<string, string>;
}

/** One template message drawn the way WhatsApp shows it. */
export function TemplateBubble({ content, headerImageUrl, values }: MessageBubbleProps) {
  const filled = values ?? content.samples;
  return (
    <div className="max-w-[92%] overflow-hidden rounded-lg rounded-tl-none bg-chat-in text-[13.5px] leading-[1.35] text-chat-fg shadow-sm">
      <div className="p-1.5 pb-1">
        {content.header.type === 'IMAGE' &&
          (headerImageUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={headerImageUrl} alt="Header" className="mb-1.5 aspect-[1.91/1] w-full rounded-md object-cover" />
          ) : (
            <div className="mb-1.5 flex aspect-[1.91/1] w-full items-center justify-center rounded-md bg-black/10 text-chat-meta">
              <ImageIcon className="size-7" aria-label="Header image not chosen yet" />
            </div>
          ))}
        <div className="px-1.5">
          {content.header.type === 'TEXT' && content.header.text && <p className="mb-1 font-semibold">{formatWhatsApp(renderTemplateText(content.header.text, filled))}</p>}
          <p className="break-words whitespace-pre-wrap">{content.body ? formatWhatsApp(renderTemplateText(content.body, filled)) : <span className="text-chat-meta">Your message appears here</span>}</p>
          {content.footer && <p className="mt-1 text-xs text-chat-meta">{content.footer}</p>}
          <p className="mt-0.5 text-right text-[10.5px] text-chat-meta">10:30</p>
        </div>
      </div>
      {content.buttons.map((button, index) => {
        const Icon = BUTTON_ICONS[button.type];
        return (
          <div key={index} className="flex items-center justify-center gap-1.5 border-t border-black/10 py-2 text-[13.5px] font-medium text-[#0a84d6]">
            <Icon className="size-4" aria-hidden />
            {button.text || 'Button'}
          </div>
        );
      })}
    </div>
  );
}

/** A phone frame around the message, with a light and dark toggle (TPL-01). */
export function PhonePreview({ className, ...bubble }: MessageBubbleProps & { className?: string }) {
  const [dark, setDark] = useState(false);
  const Toggle = dark ? Sun : Moon;
  return (
    <div className={cn('mx-auto w-full max-w-[320px]', className)}>
      <div className={cn('overflow-hidden rounded-[2rem] border-[6px] border-neutral-800 bg-chat-bg shadow-pop', dark ? 'chat-dark' : 'chat-light')}>
        <div className="flex items-center gap-2.5 bg-[#075e54] px-3.5 py-2.5 text-white">
          <span className="flex size-8 items-center justify-center rounded-full bg-white/20 text-xs font-semibold">B</span>
          <span className="flex-1 text-sm font-medium">Your business</span>
          <button type="button" onClick={() => setDark((v) => !v)} aria-label={dark ? 'Preview in light mode' : 'Preview in dark mode'} className="rounded-full p-1.5 hover:bg-white/15">
            <Toggle className="size-4" />
          </button>
        </div>
        <div className="min-h-[340px] p-3">
          <TemplateBubble {...bubble} />
        </div>
      </div>
    </div>
  );
}
