import { useMemo, useState, type MouseEvent } from 'react';
import {
  AlertCircle,
  Check,
  Copy,
  ExternalLink,
  FileText,
  Film,
  Globe,
  Image as ImageIcon,
  Search,
} from 'lucide-react';
import type { ChatMessage as ChatMessageType } from '../types';
import { renderMarkdown } from '../utils/markdown';
import { formatBytes } from '../services/chatApi';

interface ChatMessageProps {
  message: ChatMessageType;
  modelLabel: string;
  isStreaming: boolean;
}

function getHostname(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
}

export function ChatMessage({ message, modelLabel, isStreaming }: ChatMessageProps) {
  const [copiedMsg, setCopiedMsg] = useState(false);
  const isUser = message.role === 'user';

  const renderedHtml = useMemo(
    () => (isUser ? '' : renderMarkdown(message.text || '')),
    [isUser, message.text]
  );

  const handleMarkdownClick = async (e: MouseEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement;
    const button = target.closest('.copy-code-btn') as HTMLButtonElement | null;
    if (!button) return;

    const encoded = button.getAttribute('data-code') || '';
    try {
      await navigator.clipboard.writeText(decodeURIComponent(encoded));
      button.textContent = 'Copied';
      setTimeout(() => {
        button.textContent = 'Copy';
      }, 1500);
    } catch {
      button.textContent = 'Failed';
      setTimeout(() => {
        button.textContent = 'Copy';
      }, 1500);
    }
  };

  const handleCopyMessage = async () => {
    if (!message.text) return;
    try {
      await navigator.clipboard.writeText(message.text);
      setCopiedMsg(true);
      setTimeout(() => setCopiedMsg(false), 1500);
    } catch {
      // Clipboard blocked in some iframe contexts
    }
  };

  const hasSources = Boolean(message.sources && message.sources.length > 0);
  const hasQueries = Boolean(message.searchQueries && message.searchQueries.length > 0);
  const hasUrls = Boolean(message.retrievedUrls && message.retrievedUrls.length > 0);

  return (
    <article className="message-print-block flex flex-col gap-2">
      <div className="flex items-center justify-between gap-4">
        <div className="flex items-center gap-2 text-[12.5px] text-[#93a0b2]">
          <span className="font-medium text-[#edf1f7]">
            {isUser ? 'You' : 'Assistant'}
          </span>
          {!isUser && (
            <>
              <span aria-hidden="true">·</span>
              <span className="font-mono text-[11.5px] text-[#667387]">{modelLabel}</span>
            </>
          )}
          <span aria-hidden="true">·</span>
          <span className="font-mono text-[11.5px] tabular-nums text-[#667387]">
            {new Date(message.createdAt).toLocaleTimeString([], {
              hour: '2-digit',
              minute: '2-digit',
            })}
          </span>
        </div>

        {!isUser && message.text && !isStreaming && (
          <button
            type="button"
            onClick={handleCopyMessage}
            className="no-print inline-flex h-7 items-center gap-1.5 rounded-md px-2 text-[12px] text-[#93a0b2] transition-colors duration-150 hover:bg-white/[0.06] hover:text-[#edf1f7] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3b82f6] whitespace-nowrap shrink-0"
          >
            {copiedMsg ? (
              <>
                <Check className="h-3.5 w-3.5 text-[#34d399]" />
                <span>Copied</span>
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5" />
                <span>Copy</span>
              </>
            )}
          </button>
        )}
      </div>

      {message.attachments && message.attachments.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {message.attachments.map((att) => (
            <div
              key={att.id}
              className="flex max-w-[280px] items-center gap-2.5 rounded-lg border border-white/[0.08] bg-[#151921] px-2.5 py-2"
            >
              {att.previewUrl ? (
                <img
                  src={att.previewUrl}
                  alt={att.name}
                  referrerPolicy="no-referrer"
                  className="h-9 w-9 shrink-0 rounded-md object-cover"
                />
              ) : (
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-white/[0.05] text-[#93a0b2]">
                  {att.mimeType.startsWith('video/') ? (
                    <Film className="h-4 w-4" />
                  ) : att.mimeType.startsWith('image/') ? (
                    <ImageIcon className="h-4 w-4" />
                  ) : (
                    <FileText className="h-4 w-4" />
                  )}
                </div>
              )}
              <div className="min-w-0">
                <p className="truncate text-[12.5px] font-medium text-[#edf1f7]">
                  {att.name}
                </p>
                <p className="truncate font-mono text-[11px] tabular-nums text-[#667387]">
                  {att.mode === 'fileApi'
                    ? 'File API'
                    : att.mode === 'text'
                      ? 'Text'
                      : 'Inline'}{' '}
                  · {formatBytes(att.size)}
                </p>
              </div>
            </div>
          ))}
        </div>
      )}

      {isUser ? (
        <div className="user-bubble-print rounded-xl border border-white/[0.08] bg-[#151921] px-4 py-3 text-[15px] leading-relaxed text-[#edf1f7] whitespace-pre-wrap">
          {message.text}
        </div>
      ) : (
        <div
          className={`markdown-prose ${isStreaming ? 'streaming-caret' : ''}`}
          onClick={handleMarkdownClick}
          dangerouslySetInnerHTML={{
            __html:
              renderedHtml ||
              (isStreaming
                ? '<p class="text-[#93a0b2]">Thinking...</p>'
                : ''),
          }}
        />
      )}

      {message.error && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-lg border border-red-500/30 bg-red-500/10 px-3.5 py-2.5 text-[13.5px] text-red-200"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
          <span className="leading-relaxed">{message.error}</span>
        </div>
      )}

      {(hasSources || hasQueries || hasUrls) && (
        <div className="mt-1 space-y-2 border-t border-white/[0.08] pt-3">
          {hasQueries && (
            <div className="flex items-start gap-2 text-[12px] text-[#93a0b2]">
              <Search className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#667387]" />
              <span>Searched: {message.searchQueries?.join(' · ')}</span>
            </div>
          )}

          {hasUrls && (
            <div className="flex items-start gap-2 text-[12px] text-[#93a0b2]">
              <Globe className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#667387]" />
              <span className="break-all">
                URLs read: {message.retrievedUrls?.map(getHostname).join(' · ')}
              </span>
            </div>
          )}

          {hasSources && (
            <div className="flex flex-wrap gap-2">
              {message.sources?.map((src) => (
                <a
                  key={src.url}
                  href={src.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="source-link-print inline-flex max-w-[260px] items-center gap-1.5 rounded-md border border-white/[0.08] bg-[#111419] px-2.5 py-1 text-[12px] text-[#cbd5e1] transition-colors duration-150 hover:border-[#3b82f6]/45 hover:text-[#edf1f7]"
                >
                  <Globe className="h-3 w-3 shrink-0 text-[#667387]" />
                  <span className="truncate">{src.title || getHostname(src.url)}</span>
                  <ExternalLink className="h-3 w-3 shrink-0 text-[#667387]" />
                </a>
              ))}
            </div>
          )}
        </div>
      )}
    </article>
  );
}
