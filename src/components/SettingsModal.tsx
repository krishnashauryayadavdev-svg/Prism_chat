import { useState, type FormEvent } from 'react';
import { Trash2, X } from 'lucide-react';
import type { AppSettings, ModelId } from '../types';

interface SettingsModalProps {
  isOpen: boolean;
  settings: AppSettings;
  onClose: () => void;
  onSave: (next: AppSettings) => void;
  onClearAllChats: () => void;
  chatCount: number;
}

const MODEL_OPTIONS: Array<{ id: ModelId; label: string; detail: string }> = [
  {
    id: 'gemini-2.5-flash',
    label: 'gemini-2.5-flash',
    detail: 'Balanced multimodal reasoning, documents, video, and web search',
  },
  {
    id: 'gemini-helium',
    label: 'gemini-helium',
    detail: 'Fast, responsive multimodal model for everyday chat and synthesis',
  },
  {
    id: 'gemini-3.5-flash-lite',
    label: 'gemini-3.5-flash-lite',
    detail: 'Lowest-latency option for quick drafts and lightweight queries',
  },
];

export function SettingsModal({
  isOpen,
  settings,
  onClose,
  onSave,
  onClearAllChats,
  chatCount,
}: SettingsModalProps) {
  const [model, setModel] = useState<ModelId>(settings.model);
  const [systemInstruction, setSystemInstruction] = useState(settings.systemInstruction);
  const [webGroundingDefault, setWebGroundingDefault] = useState(
    settings.webGroundingDefault
  );
  const [confirmClear, setConfirmClear] = useState(false);

  if (!isOpen) return null;

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    onSave({
      model,
      systemInstruction,
      webGroundingDefault,
    });
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm no-print"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="settings-modal-title"
        className="w-full max-w-lg rounded-2xl border border-white/[0.1] bg-[#111419] p-6"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-5 flex items-center justify-between">
          <h2
            id="settings-modal-title"
            className="font-display text-[17px] font-semibold text-[#edf1f7]"
          >
            Workspace Settings
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[#93a0b2] hover:bg-white/[0.06] hover:text-[#edf1f7] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3b82f6]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-5">
          <div>
            <label
              htmlFor="model-select"
              className="mb-1.5 block text-[13px] font-medium text-[#edf1f7]"
            >
              Gemini Model
            </label>
            <select
              id="model-select"
              value={model}
              onChange={(e) => setModel(e.target.value as ModelId)}
              className="h-10 w-full rounded-lg border border-white/[0.1] bg-[#0b0d10] px-3 font-mono text-[13px] text-[#edf1f7] focus:border-[#3b82f6] focus:outline-none"
            >
              {MODEL_OPTIONS.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.label}
                </option>
              ))}
            </select>
            <p className="mt-1.5 text-[12px] text-[#93a0b2]">
              {MODEL_OPTIONS.find((m) => m.id === model)?.detail}
            </p>
          </div>

          <div>
            <label
              htmlFor="system-instruction"
              className="mb-1.5 block text-[13px] font-medium text-[#edf1f7]"
            >
              System Instructions
            </label>
            <textarea
              id="system-instruction"
              rows={3}
              value={systemInstruction}
              onChange={(e) => setSystemInstruction(e.target.value)}
              placeholder="Optional guidance for tone, formatting, or domain focus..."
              className="w-full rounded-lg border border-white/[0.1] bg-[#0b0d10] px-3 py-2.5 text-[13.5px] leading-relaxed text-[#edf1f7] placeholder:text-[#667387] focus:border-[#3b82f6] focus:outline-none"
            />
          </div>

          <label className="flex cursor-pointer items-center justify-between gap-4 rounded-lg border border-white/[0.08] bg-[#171b22] px-3.5 py-3">
            <div>
              <span className="block text-[13.5px] font-medium text-[#edf1f7]">
                Enable Web &amp; Links by default
              </span>
              <span className="block text-[12px] text-[#93a0b2]">
                Turns on Google Search grounding and URL reading for new chats
              </span>
            </div>
            <input
              type="checkbox"
              checked={webGroundingDefault}
              onChange={(e) => setWebGroundingDefault(e.target.checked)}
              className="h-4 w-4 accent-[#3b82f6]"
            />
          </label>

          <p className="text-[12px] leading-relaxed text-[#93a0b2]">
            Your Gemini API connection is managed automatically in the server environment
            and can be viewed in the <strong className="text-[#edf1f7]">Settings &gt; Secrets</strong> panel.
            Conversation history is stored locally in your browser.
          </p>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/[0.08] pt-4">
            {!confirmClear ? (
              <button
                type="button"
                onClick={() => setConfirmClear(true)}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg px-3 text-[13px] font-medium text-[#93a0b2] transition-colors hover:bg-red-500/10 hover:text-red-300 whitespace-nowrap shrink-0"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Clear history ({chatCount})</span>
              </button>
            ) : (
              <div className="flex items-center gap-2">
                <span className="text-[12.5px] text-red-300">Delete all chats?</span>
                <button
                  type="button"
                  onClick={() => {
                    onClearAllChats();
                    setConfirmClear(false);
                    onClose();
                  }}
                  className="h-8 rounded-md bg-red-600 px-2.5 text-[12px] font-medium text-white hover:bg-red-500 whitespace-nowrap shrink-0"
                >
                  Confirm
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmClear(false)}
                  className="h-8 rounded-md px-2 text-[12px] text-[#93a0b2] hover:text-[#edf1f7] whitespace-nowrap shrink-0"
                >
                  Cancel
                </button>
              </div>
            )}

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="h-9 rounded-lg border border-white/[0.1] px-4 text-[13px] font-medium text-[#cbd5e1] transition-colors hover:bg-white/[0.05] whitespace-nowrap shrink-0"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="h-9 rounded-lg bg-[#3b82f6] px-4 text-[13px] font-medium text-white transition-colors hover:bg-[#2563eb] whitespace-nowrap shrink-0"
              >
                Save Changes
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
