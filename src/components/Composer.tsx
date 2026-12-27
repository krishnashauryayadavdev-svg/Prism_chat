import {
  useEffect,
  useRef,
  useState,
  type DragEvent,
  type FormEvent,
  type KeyboardEvent,
} from 'react';
import {
  ArrowUp,
  FileText,
  Film,
  Globe,
  Image as ImageIcon,
  Loader2,
  Paperclip,
  Square,
  X,
} from 'lucide-react';
import { formatBytes } from '../services/chatApi';

interface QueuedFile {
  id: string;
  file: File;
  previewUrl?: string;
}

interface ComposerProps {
  onSend: (prompt: string, files: File[]) => Promise<void>;
  onStop: () => void;
  isGenerating: boolean;
  uploadStatus: string;
  webGrounding: boolean;
  onToggleWebGrounding: () => void;
  draftPrompt?: string;
  onDraftConsumed?: () => void;
}

export function Composer({
  onSend,
  onStop,
  isGenerating,
  uploadStatus,
  webGrounding,
  onToggleWebGrounding,
  draftPrompt,
  onDraftConsumed,
}: ComposerProps) {
  const [text, setText] = useState('');
  const [queued, setQueued] = useState<QueuedFile[]>([]);
  const [isDragging, setIsDragging] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const dragDepthRef = useRef(0);

  useEffect(() => {
    if (draftPrompt) {
      setText(draftPrompt);
      onDraftConsumed?.();
      requestAnimationFrame(() => {
        if (textareaRef.current) {
          textareaRef.current.focus();
          textareaRef.current.style.height = 'auto';
          textareaRef.current.style.height = `${Math.min(
            textareaRef.current.scrollHeight,
            200
          )}px`;
        }
      });
    }
  }, [draftPrompt, onDraftConsumed]);

  useEffect(() => {
    return () => {
      for (const item of queued) {
        if (item.previewUrl) URL.revokeObjectURL(item.previewUrl);
      }
    };
  }, [queued]);

  const addFiles = (incoming: FileList | null) => {
    if (!incoming || incoming.length === 0) return;
    const additions: QueuedFile[] = Array.from(incoming).map((file) => ({
      id: crypto.randomUUID(),
      file,
      previewUrl: file.type.startsWith('image/')
        ? URL.createObjectURL(file)
        : undefined,
    }));
    setQueued((prev) => [...prev, ...additions]);
  };

  const removeFile = (id: string) => {
    setQueued((prev) => {
      const target = prev.find((item) => item.id === id);
      if (target?.previewUrl) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((item) => item.id !== id);
    });
  };

  const handleSubmit = async (e?: FormEvent) => {
    e?.preventDefault();
    if (isGenerating) return;
    if (!text.trim() && queued.length === 0) return;

    const promptToSend = text;
    const filesToSend = queued.map((q) => q.file);
    for (const item of queued) {
      if (item.previewUrl) URL.revokeObjectURL(item.previewUrl);
    }

    setText('');
    setQueued([]);
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
    }

    await onSend(promptToSend, filesToSend);
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void handleSubmit();
    }
  };

  const handleDragEnter = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    dragDepthRef.current += 1;
    setIsDragging(true);
  };

  const handleDragLeave = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
    if (dragDepthRef.current === 0) setIsDragging(false);
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    dragDepthRef.current = 0;
    setIsDragging(false);
    addFiles(e.dataTransfer.files);
  };

  const canSend = (text.trim().length > 0 || queued.length > 0) && !isGenerating;

  return (
    <div
      className="no-print border-t border-white/[0.08] bg-[#0b0d10] px-4 pb-4 pt-3 sm:px-6"
      onDragEnter={handleDragEnter}
      onDragOver={(e) => e.preventDefault()}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      <form
        onSubmit={handleSubmit}
        className={`mx-auto max-w-3xl rounded-xl border bg-[#111419] p-3 transition-colors duration-150 ${
          isDragging
            ? 'border-[#3b82f6] bg-[#3b82f6]/[0.06]'
            : 'border-white/[0.1] focus-within:border-white/[0.22]'
        }`}
      >
        {uploadStatus && (
          <div className="mb-2.5 flex items-center gap-2 text-[12.5px] text-[#60a5fa]">
            <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" />
            <span className="truncate">{uploadStatus}</span>
          </div>
        )}

        {queued.length > 0 && (
          <div className="mb-2.5 flex flex-wrap gap-2">
            {queued.map((item) => (
              <div
                key={item.id}
                className="flex max-w-[260px] items-center gap-2 rounded-lg border border-white/[0.08] bg-[#171b22] px-2 py-1.5"
              >
                {item.previewUrl ? (
                  <img
                    src={item.previewUrl}
                    alt={item.file.name}
                    className="h-7 w-7 shrink-0 rounded object-cover"
                  />
                ) : item.file.type.startsWith('video/') ? (
                  <Film className="h-4 w-4 shrink-0 text-[#93a0b2]" />
                ) : item.file.type.startsWith('image/') ? (
                  <ImageIcon className="h-4 w-4 shrink-0 text-[#93a0b2]" />
                ) : (
                  <FileText className="h-4 w-4 shrink-0 text-[#93a0b2]" />
                )}
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[12px] font-medium text-[#edf1f7]">
                    {item.file.name}
                  </p>
                  <p className="font-mono text-[10.5px] tabular-nums text-[#667387]">
                    {formatBytes(item.file.size)}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => removeFile(item.id)}
                  aria-label={`Remove ${item.file.name}`}
                  className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded text-[#667387] hover:bg-white/[0.08] hover:text-[#f87171]"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}

        <textarea
          ref={textareaRef}
          rows={1}
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            e.target.style.height = 'auto';
            e.target.style.height = `${Math.min(e.target.scrollHeight, 200)}px`;
          }}
          onKeyDown={handleKeyDown}
          placeholder="Ask anything, paste a link, or drop images, PDFs, text, or video..."
          className="max-h-[200px] min-h-[28px] w-full resize-none bg-transparent text-[15px] leading-relaxed text-[#edf1f7] placeholder:text-[#667387] focus:outline-none"
        />

        <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-white/[0.08] pt-2.5">
          <div className="flex items-center gap-2">
            <input
              ref={fileInputRef}
              type="file"
              multiple
              hidden
              accept="image/jpeg,image/png,image/webp,image/gif,application/pdf,text/*,video/*,audio/*,.md,.csv,.json,.xml,.yaml,.yml,.js,.jsx,.ts,.tsx,.py,.sql,.sh,.log"
              onChange={(e) => {
                addFiles(e.target.files);
                e.target.value = '';
              }}
            />

            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-white/[0.08] bg-[#171b22] px-3 text-[13px] font-medium text-[#cbd5e1] transition-colors duration-150 hover:border-white/[0.18] hover:text-[#edf1f7] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3b82f6] whitespace-nowrap shrink-0"
            >
              <Paperclip className="h-3.5 w-3.5" />
              <span>Attach</span>
            </button>

            <button
              type="button"
              onClick={onToggleWebGrounding}
              aria-pressed={webGrounding}
              className={`inline-flex h-9 items-center gap-1.5 rounded-lg border px-3 text-[13px] font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3b82f6] whitespace-nowrap shrink-0 ${
                webGrounding
                  ? 'border-[#3b82f6]/40 bg-[#3b82f6]/[0.14] text-[#93c5fd]'
                  : 'border-white/[0.08] bg-[#171b22] text-[#93a0b2] hover:border-white/[0.18] hover:text-[#edf1f7]'
              }`}
            >
              <Globe className="h-3.5 w-3.5" />
              <span>Web &amp; Links</span>
            </button>
          </div>

          {isGenerating ? (
            <button
              type="button"
              onClick={onStop}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-red-500/40 bg-red-500/15 px-3.5 text-[13px] font-medium text-red-200 transition-colors hover:bg-red-500/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-400 whitespace-nowrap shrink-0"
            >
              <Square className="h-3 w-3 fill-current" />
              <span>Stop</span>
            </button>
          ) : (
            <button
              type="submit"
              disabled={!canSend}
              aria-label="Send message"
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg bg-[#3b82f6] text-white transition-colors duration-150 hover:bg-[#2563eb] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#60a5fa] disabled:cursor-not-allowed disabled:bg-white/[0.08] disabled:text-[#667387]"
            >
              <ArrowUp className="h-4 w-4" />
            </button>
          )}
        </div>
      </form>

      <p className="mx-auto mt-2 max-w-3xl text-center text-[11.5px] text-[#667387]">
        JPG/PNG · PDF · Text &amp; Code · Video (File API) · Live Google Search &amp; URL context
      </p>
    </div>
  );
}
