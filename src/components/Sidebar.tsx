import { useMemo, useState } from 'react';
import {
  MessageSquarePlus,
  Search,
  Settings,
  Trash2,
  X,
  MessageSquare,
} from 'lucide-react';
import type { ChatSession } from '../types';

interface SidebarProps {
  chats: ChatSession[];
  activeChatId: string;
  isOpen: boolean;
  onClose: () => void;
  onSelectChat: (id: string) => void;
  onNewChat: () => void;
  onDeleteChat: (id: string) => void;
  onOpenSettings: () => void;
}

function formatRelativeTime(timestamp: number): string {
  const diffSec = Math.floor((Date.now() - timestamp) / 1000);
  if (diffSec < 60) return 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDays = Math.floor(diffHr / 24);
  if (diffDays < 7) return `${diffDays}d ago`;
  return new Date(timestamp).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
  });
}

export function Sidebar({
  chats,
  activeChatId,
  isOpen,
  onClose,
  onSelectChat,
  onNewChat,
  onDeleteChat,
  onOpenSettings,
}: SidebarProps) {
  const [query, setQuery] = useState('');

  const filteredChats = useMemo(() => {
    const trimmed = query.trim().toLowerCase();
    if (!trimmed) return chats;
    return chats.filter(
      (c) =>
        c.title.toLowerCase().includes(trimmed) ||
        c.messages.some((m) => m.text.toLowerCase().includes(trimmed))
    );
  }, [chats, query]);

  return (
    <>
      {isOpen && (
        <div
          className="fixed inset-0 z-30 bg-black/60 backdrop-blur-[2px] md:hidden no-print"
          onClick={onClose}
          aria-hidden="true"
        />
      )}

      <aside
        className={`no-print fixed inset-y-0 left-0 z-40 flex w-[264px] shrink-0 flex-col border-r border-white/[0.08] bg-[#111419] transition-transform duration-200 ease-out md:static md:translate-x-0 ${
          isOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
        aria-label="Conversation history"
      >
        <div className="flex h-14 items-center justify-between border-b border-white/[0.08] px-4">
          <span className="font-display text-[15px] font-semibold tracking-tight text-[#edf1f7] whitespace-nowrap shrink-0">
            Prism Chat
          </span>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-[#93a0b2] hover:bg-white/[0.06] hover:text-[#edf1f7] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3b82f6] md:hidden"
            aria-label="Close sidebar"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-2.5 p-3">
          <button
            type="button"
            onClick={onNewChat}
            className="flex h-10 w-full items-center justify-center gap-2 rounded-lg border border-white/[0.12] bg-[#171b22] px-4 text-[13.5px] font-medium text-[#edf1f7] transition-colors duration-150 hover:border-white/[0.22] hover:bg-[#1e232c] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3b82f6] whitespace-nowrap shrink-0"
          >
            <MessageSquarePlus className="h-4 w-4 text-[#93a0b2]" />
            <span>New Chat</span>
          </button>

          {chats.length > 1 && (
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#667387]" />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search chats..."
                aria-label="Search chats"
                className="h-9 w-full rounded-lg border border-white/[0.08] bg-[#0b0d10] pl-8 pr-3 text-[13px] text-[#edf1f7] placeholder:text-[#667387] focus:border-[#3b82f6]/60 focus:outline-none"
              />
            </div>
          )}
        </div>

        <div className="flex-1 overflow-y-auto px-2 pb-3">
          <div className="px-2.5 pb-1.5 pt-2 text-[12px] font-medium text-[#667387]">
            History
          </div>

          {filteredChats.length === 0 ? (
            <p className="px-2.5 py-4 text-[13px] text-[#667387]">
              {query.trim() ? 'No matching chats.' : 'No saved chats yet.'}
            </p>
          ) : (
            <div className="space-y-0.5">
              {filteredChats.map((chat) => {
                const isActive = chat.id === activeChatId;
                return (
                  <div
                    key={chat.id}
                    className={`group flex items-center gap-2 rounded-lg px-2.5 py-2 transition-colors duration-150 ${
                      isActive
                        ? 'bg-[#3b82f6]/[0.14] text-[#edf1f7]'
                        : 'text-[#93a0b2] hover:bg-white/[0.05] hover:text-[#edf1f7]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        onSelectChat(chat.id);
                        onClose();
                      }}
                      className="flex min-w-0 flex-1 items-start gap-2.5 text-left focus-visible:outline-none"
                    >
                      <MessageSquare
                        className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${
                          isActive ? 'text-[#60a5fa]' : 'text-[#667387]'
                        }`}
                      />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[13.5px] font-medium leading-snug">
                          {chat.title || 'New Chat'}
                        </span>
                        <span className="mt-0.5 block truncate font-mono text-[11px] tabular-nums text-[#667387]">
                          {formatRelativeTime(chat.updatedAt || chat.createdAt)}
                        </span>
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onDeleteChat(chat.id);
                      }}
                      aria-label={`Delete ${chat.title || 'chat'}`}
                      className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-[#667387] opacity-100 transition-colors hover:bg-white/[0.08] hover:text-[#f87171] focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3b82f6] md:opacity-0 md:group-hover:opacity-100"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="border-t border-white/[0.08] p-3">
          <button
            type="button"
            onClick={onOpenSettings}
            className="flex h-10 w-full items-center gap-2.5 rounded-lg px-3 text-[13.5px] font-medium text-[#93a0b2] transition-colors duration-150 hover:bg-white/[0.06] hover:text-[#edf1f7] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3b82f6] whitespace-nowrap shrink-0"
          >
            <Settings className="h-4 w-4 shrink-0" />
            <span>Settings</span>
          </button>
        </div>
      </aside>
    </>
  );
}
