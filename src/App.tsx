import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Download,
  FileDown,
  FileText,
  Globe,
  Menu,
  Code2,
} from 'lucide-react';
import { Sidebar } from './components/Sidebar';
import { ChatMessage } from './components/ChatMessage';
import { Composer } from './components/Composer';
import { SettingsModal } from './components/SettingsModal';
import {
  checkServerHealth,
  prepareAttachment,
  streamChat,
} from './services/chatApi';
import { exportChatAsMarkdown, exportChatAsPDF } from './utils/exportChat';
import type {
  AppSettings,
  AttachmentMeta,
  ChatSession,
  InlineAttachmentPayload,
  ModelId,
  ServerMessagePayload,
} from './types';

const STORAGE_KEYS = {
  CHATS: 'prism_chat_sessions_v1',
  SETTINGS: 'prism_chat_settings_v1',
};

const DEFAULT_SETTINGS: AppSettings = {
  model: 'gemini-2.5-flash',
  systemInstruction: '',
  webGroundingDefault: true,
};

const STARTER_PROMPTS = [
  {
    icon: Globe,
    title: 'Summarize live web info',
    prompt: 'What are the key web development updates from the past month? Include source links.',
  },
  {
    icon: FileText,
    title: 'Analyze a file or link',
    prompt: 'Explain the main ideas and action items from https://www.rfc-editor.org/rfc/rfc9110.html',
  },
  {
    icon: Code2,
    title: 'Draft clean TypeScript',
    prompt: 'Write a clean TypeScript helper for retrying async fetch requests with exponential backoff and AbortSignal support.',
  },
];

function createEmptyChat(model: ModelId): ChatSession {
  const now = Date.now();
  return {
    id: crypto.randomUUID(),
    title: 'New Chat',
    model,
    createdAt: now,
    updatedAt: now,
    messages: [],
  };
}

function loadSettings(): AppSettings {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.SETTINGS);
    if (!raw) return DEFAULT_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<AppSettings>;
    return {
      model:
        parsed.model === 'gemini-2.5-flash' ||
        parsed.model === 'gemini-helium' ||
        parsed.model === 'gemini-3.5-flash-lite'
          ? parsed.model
          : DEFAULT_SETTINGS.model,
      systemInstruction:
        typeof parsed.systemInstruction === 'string'
          ? parsed.systemInstruction
          : '',
      webGroundingDefault:
        typeof parsed.webGroundingDefault === 'boolean'
          ? parsed.webGroundingDefault
          : true,
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

function loadChats(defaultModel: ModelId): ChatSession[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.CHATS);
    if (!raw) return [createEmptyChat(defaultModel)];
    const parsed = JSON.parse(raw) as ChatSession[];
    if (!Array.isArray(parsed) || parsed.length === 0) {
      return [createEmptyChat(defaultModel)];
    }
    return parsed;
  } catch {
    return [createEmptyChat(defaultModel)];
  }
}

function stripLargeFieldsForStorage(chats: ChatSession[]): ChatSession[] {
  return chats.map((chat) => ({
    ...chat,
    messages: chat.messages.map((msg) => ({
      ...msg,
      attachments: msg.attachments?.map((att) => {
        const cleaned: AttachmentMeta = {
          id: att.id,
          name: att.name,
          mimeType: att.mimeType,
          size: att.size,
          mode: att.mode,
          fileUri: att.fileUri,
          fileName: att.fileName,
          // Keep small text contents for cross-reload replay; drop inline base64 previews
          textContent:
            att.textContent && att.textContent.length <= 100_000
              ? att.textContent
              : undefined,
        };
        return cleaned;
      }),
    })),
  }));
}

export default function App() {
  const [settings, setSettings] = useState<AppSettings>(loadSettings);
  const [chats, setChats] = useState<ChatSession[]>(() => loadChats(settings.model));
  const [activeChatId, setActiveChatId] = useState<string>(() => chats[0]?.id);
  const [webGrounding, setWebGrounding] = useState<boolean>(settings.webGroundingDefault);
  const [isGenerating, setIsGenerating] = useState(false);
  const [uploadStatus, setUploadStatus] = useState('');
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [draftPrompt, setDraftPrompt] = useState('');
  const [serverMissingKey, setServerMissingKey] = useState(false);

  const runtimeAttachmentsRef = useRef<Map<string, InlineAttachmentPayload[]>>(
    new Map()
  );
  const abortControllerRef = useRef<AbortController | null>(null);
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  const activeChat = useMemo(
    () => chats.find((c) => c.id === activeChatId) || chats[0],
    [chats, activeChatId]
  );

  useEffect(() => {
    void checkServerHealth().then((health) => {
      if (health.ok && !health.hasApiKey) {
        setServerMissingKey(true);
      }
    });
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.SETTINGS, JSON.stringify(settings));
    } catch {
      // Ignore storage quota errors
    }
  }, [settings]);

  useEffect(() => {
    try {
      localStorage.setItem(
        STORAGE_KEYS.CHATS,
        JSON.stringify(stripLargeFieldsForStorage(chats))
      );
    } catch {
      // Ignore storage quota errors
    }
  }, [chats]);

  useEffect(() => {
    const el = scrollContainerRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    if (distanceFromBottom < 220 || isGenerating) {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [activeChat?.messages.length, activeChat?.messages[activeChat.messages.length - 1]?.text, isGenerating]);

  const handleSaveSettings = useCallback((next: AppSettings) => {
    setSettings(next);
    setWebGrounding(next.webGroundingDefault);
  }, []);

  const handleNewChat = useCallback(() => {
    const fresh = createEmptyChat(settings.model);
    setChats((prev) => [fresh, ...prev]);
    setActiveChatId(fresh.id);
    setWebGrounding(settings.webGroundingDefault);
    setSidebarOpen(false);
  }, [settings.model, settings.webGroundingDefault]);

  const handleDeleteChat = useCallback(
    (id: string) => {
      setChats((prev) => {
        const remaining = prev.filter((c) => c.id !== id);
        if (remaining.length === 0) {
          const fresh = createEmptyChat(settings.model);
          setActiveChatId(fresh.id);
          return [fresh];
        }
        if (id === activeChatId) {
          setActiveChatId(remaining[0].id);
        }
        return remaining;
      });
    },
    [activeChatId, settings.model]
  );

  const handleClearAllChats = useCallback(() => {
    runtimeAttachmentsRef.current.clear();
    const fresh = createEmptyChat(settings.model);
    setChats([fresh]);
    setActiveChatId(fresh.id);
  }, [settings.model]);

  const handleStop = useCallback(() => {
    abortControllerRef.current?.abort();
  }, []);

  const handleSend = useCallback(
    async (rawPrompt: string, files: File[]) => {
      const targetChatId = activeChat.id;
      const cleanPrompt =
        rawPrompt.trim() ||
        (files.length > 0 ? 'Analyze the attached file(s) and summarize key insights.' : '');
      if (!cleanPrompt && files.length === 0) return;

      setIsGenerating(true);
      const controller = new AbortController();
      abortControllerRef.current = controller;

      try {
        const metas: AttachmentMeta[] = [];
        const payloads: InlineAttachmentPayload[] = [];

        for (const file of files) {
          const prepared = await prepareAttachment(file, setUploadStatus);
          metas.push(prepared.meta);
          payloads.push(prepared.payload);
        }
        setUploadStatus('');

        const userMsgId = crypto.randomUUID();
        const modelMsgId = crypto.randomUUID();
        const now = Date.now();

        if (payloads.length > 0) {
          runtimeAttachmentsRef.current.set(userMsgId, payloads);
        }

        const userMessage = {
          id: userMsgId,
          role: 'user' as const,
          text: cleanPrompt,
          attachments: metas.length > 0 ? metas : undefined,
          createdAt: now,
        };

        const modelMessage = {
          id: modelMsgId,
          role: 'model' as const,
          text: '',
          createdAt: now,
        };

        const priorMessages = activeChat.messages.filter(
          (m) => m.text.trim().length > 0 || (m.attachments && m.attachments.length > 0)
        );
        const historyForRequest: ServerMessagePayload[] = [
          ...priorMessages,
          userMessage,
        ].map((m) => {
          const cached = runtimeAttachmentsRef.current.get(m.id);
          let attachments: InlineAttachmentPayload[] | undefined;
          if (cached && cached.length > 0) {
            attachments = cached;
          } else if (m.attachments && m.attachments.length > 0) {
            const reconstructed: InlineAttachmentPayload[] = [];
            for (const att of m.attachments) {
              if (att.mode === 'fileApi' && att.fileUri) {
                reconstructed.push({
                  name: att.name,
                  mimeType: att.mimeType,
                  mode: 'fileApi',
                  fileUri: att.fileUri,
                });
              } else if (att.mode === 'text' && att.textContent) {
                reconstructed.push({
                  name: att.name,
                  mimeType: att.mimeType,
                  mode: 'text',
                  textContent: att.textContent,
                });
              }
            }
            if (reconstructed.length > 0) attachments = reconstructed;
          }
          return {
            id: m.id,
            role: m.role,
            text: m.text,
            attachments,
          };
        });

        setChats((prev) =>
          prev.map((chat) => {
            if (chat.id !== targetChatId) return chat;
            const isFirst = chat.messages.length === 0;
            const nextTitle = isFirst
              ? cleanPrompt.replace(/\s+/g, ' ').slice(0, 46)
              : chat.title;
            return {
              ...chat,
              title: nextTitle,
              model: settings.model,
              updatedAt: now,
              messages: [...chat.messages, userMessage, modelMessage],
            };
          })
        );

        await streamChat({
          messages: historyForRequest,
          model: settings.model,
          systemInstruction: settings.systemInstruction,
          enableSearchGrounding: webGrounding,
          abortSignal: controller.signal,
          onDelta: (chunk) => {
            setChats((prev) =>
              prev.map((chat) => {
                if (chat.id !== targetChatId) return chat;
                return {
                  ...chat,
                  updatedAt: Date.now(),
                  messages: chat.messages.map((m) =>
                    m.id === modelMsgId ? { ...m, text: m.text + chunk } : m
                  ),
                };
              })
            );
          },
          onMeta: ({ sources, searchQueries, retrievedUrls }) => {
            setChats((prev) =>
              prev.map((chat) => {
                if (chat.id !== targetChatId) return chat;
                return {
                  ...chat,
                  messages: chat.messages.map((m) =>
                    m.id === modelMsgId
                      ? { ...m, sources, searchQueries, retrievedUrls }
                      : m
                  ),
                };
              })
            );
          },
        });
      } catch (err) {
        setUploadStatus('');
        const isAbort =
          err instanceof DOMException && err.name === 'AbortError';
        if (!isAbort) {
          const message =
            err instanceof Error
              ? err.message
              : 'Request failed. Please try again.';
          setChats((prev) =>
            prev.map((chat) => {
              if (chat.id !== targetChatId) return chat;
              const last = chat.messages[chat.messages.length - 1];
              if (last && last.role === 'model' && !last.text) {
                return {
                  ...chat,
                  messages: chat.messages.map((m, i) =>
                    i === chat.messages.length - 1 ? { ...m, error: message } : m
                  ),
                };
              }
              if (last && last.role === 'model') {
                return {
                  ...chat,
                  messages: chat.messages.map((m, i) =>
                    i === chat.messages.length - 1 ? { ...m, error: message } : m
                  ),
                };
              }
              return {
                ...chat,
                messages: [
                  ...chat.messages,
                  {
                    id: crypto.randomUUID(),
                    role: 'model',
                    text: '',
                    error: message,
                    createdAt: Date.now(),
                  },
                ],
              };
            })
          );
        }
      } finally {
        setUploadStatus('');
        setIsGenerating(false);
        abortControllerRef.current = null;
      }
    },
    [activeChat, settings.model, settings.systemInstruction, webGrounding]
  );

  const hasMessages = activeChat.messages.length > 0;

  return (
    <div className="app-root flex h-screen overflow-hidden bg-[#0b0d10] text-[#edf1f7]">
      <Sidebar
        chats={chats}
        activeChatId={activeChat.id}
        isOpen={sidebarOpen}
        onClose={() => setSidebarOpen(false)}
        onSelectChat={setActiveChatId}
        onNewChat={handleNewChat}
        onDeleteChat={handleDeleteChat}
        onOpenSettings={() => setSettingsOpen(true)}
      />

      <main className="flex min-w-0 flex-1 flex-col">
        <header className="no-print flex h-14 shrink-0 items-center justify-between gap-4 border-b border-white/[0.08] bg-[#0b0d10]/90 px-4 backdrop-blur-md sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              aria-label="Open chat history"
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-white/[0.08] text-[#93a0b2] hover:bg-white/[0.06] hover:text-[#edf1f7] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3b82f6] md:hidden"
            >
              <Menu className="h-4 w-4" />
            </button>

            <div className="flex min-w-0 items-center gap-2 text-[14px]">
              <h1 className="truncate font-display font-semibold text-[#edf1f7]">
                {activeChat.title || 'New Chat'}
              </h1>
              <span className="hidden text-[#667387] sm:inline" aria-hidden="true">
                ·
              </span>
              <span className="hidden font-mono text-[12px] text-[#667387] sm:inline whitespace-nowrap shrink-0">
                {settings.model}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={!hasMessages}
              onClick={() => exportChatAsMarkdown(activeChat)}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-white/[0.08] bg-[#111419] px-3 text-[12.5px] font-medium text-[#cbd5e1] transition-colors duration-150 hover:border-white/[0.2] hover:text-[#edf1f7] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3b82f6] disabled:cursor-not-allowed disabled:opacity-40 whitespace-nowrap shrink-0"
              title="Download conversation as Markdown"
            >
              <Download className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Markdown</span>
            </button>

            <button
              type="button"
              disabled={!hasMessages}
              onClick={exportChatAsPDF}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-white/[0.08] bg-[#111419] px-3 text-[12.5px] font-medium text-[#cbd5e1] transition-colors duration-150 hover:border-white/[0.2] hover:text-[#edf1f7] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3b82f6] disabled:cursor-not-allowed disabled:opacity-40 whitespace-nowrap shrink-0"
              title="Print or save conversation as PDF"
            >
              <FileDown className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">PDF</span>
            </button>
          </div>
        </header>

        <div
          ref={scrollContainerRef}
          className="chat-scroll-region flex-1 overflow-y-auto px-4 py-6 sm:px-6"
        >
          <div className="print-only-header">
            <h1>{activeChat.title || 'Prism Chat Export'}</h1>
            <p>
              Model: {activeChat.model} · Exported {new Date().toLocaleString()} ·{' '}
              {activeChat.messages.length} messages
            </p>
          </div>

          {serverMissingKey && (
            <div className="no-print mx-auto mb-5 flex max-w-3xl items-start gap-2.5 rounded-lg border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-[13px] text-amber-200">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
              <span>
                The server does not currently detect a Gemini API key. Open{' '}
                <strong className="font-semibold text-amber-100">
                  Settings &gt; Secrets
                </strong>{' '}
                in your workspace to verify your attached key.
              </span>
            </div>
          )}

          {!hasMessages ? (
            <div className="mx-auto flex max-w-3xl flex-col justify-center pt-[10vh]">
              <h2 className="font-display text-[clamp(1.65rem,3vw,2.25rem)] font-semibold tracking-tight text-[#edf1f7]">
                Ask, attach, or ground with live web search
              </h2>
              <p className="mt-2.5 max-w-xl text-[15px] leading-relaxed text-[#93a0b2]">
                Powered by <span className="font-mono text-[13.5px] text-[#cbd5e1]">{settings.model}</span>.
                Attach images, PDFs, code files, or videos, paste links for URL reading,
                and export notes to Markdown or PDF.
              </p>

              <div className="mt-8 grid gap-3 sm:grid-cols-3">
                {STARTER_PROMPTS.map((item) => {
                  const Icon = item.icon;
                  return (
                    <button
                      key={item.title}
                      type="button"
                      onClick={() => setDraftPrompt(item.prompt)}
                      className="flex flex-col items-start gap-2.5 rounded-xl border border-white/[0.08] bg-[#111419] p-4 text-left transition-colors duration-150 hover:border-white/[0.2] hover:bg-[#151921] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3b82f6]"
                    >
                      <Icon className="h-4 w-4 text-[#60a5fa]" />
                      <div>
                        <span className="block text-[13.5px] font-semibold text-[#edf1f7]">
                          {item.title}
                        </span>
                        <span className="mt-1 line-clamp-2 block text-[12.5px] leading-relaxed text-[#93a0b2]">
                          {item.prompt}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          ) : (
            <div className="mx-auto flex max-w-3xl flex-col gap-7 pb-6">
              {activeChat.messages.map((msg, idx) => (
                <ChatMessage
                  key={msg.id}
                  message={msg}
                  modelLabel={activeChat.model}
                  isStreaming={isGenerating && idx === activeChat.messages.length - 1}
                />
              ))}
              <div ref={messagesEndRef} />
            </div>
          )}
        </div>

        <Composer
          onSend={handleSend}
          onStop={handleStop}
          isGenerating={isGenerating}
          uploadStatus={uploadStatus}
          webGrounding={webGrounding}
          onToggleWebGrounding={() => setWebGrounding((prev) => !prev)}
          draftPrompt={draftPrompt}
          onDraftConsumed={() => setDraftPrompt('')}
        />
      </main>

      <SettingsModal
        key={settingsOpen ? 'open' : 'closed'}
        isOpen={settingsOpen}
        settings={settings}
        onClose={() => setSettingsOpen(false)}
        onSave={handleSaveSettings}
        onClearAllChats={handleClearAllChats}
        chatCount={chats.length}
      />
    </div>
  );
}
