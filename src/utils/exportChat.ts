import type { ChatSession } from '../types';

export function exportChatAsMarkdown(chat: ChatSession | undefined): void {
  if (!chat || chat.messages.length === 0) return;

  const lines: string[] = [
    `# ${chat.title || 'Prism Chat Export'}`,
    '',
    `- **Model:** ${chat.model}`,
    `- **Exported:** ${new Date().toLocaleString()}`,
    `- **Messages:** ${chat.messages.length}`,
    '',
    '---',
    '',
  ];

  for (const msg of chat.messages) {
    lines.push(msg.role === 'user' ? '## You' : '## Assistant', '');

    if (msg.attachments && msg.attachments.length > 0) {
      const attList = msg.attachments
        .map((a) => `\`${a.name}\` (${a.mimeType})`)
        .join(', ');
      lines.push(`**Attachments:** ${attList}`, '');
    }

    if (msg.text) {
      lines.push(msg.text, '');
    }

    if (msg.error) {
      lines.push(`> **Error:** ${msg.error}`, '');
    }

    if (msg.sources && msg.sources.length > 0) {
      lines.push('**Sources:**');
      for (const src of msg.sources) {
        lines.push(`- [${src.title || src.url}](${src.url})`);
      }
      lines.push('');
    }

    lines.push('---', '');
  }

  const blob = new Blob([lines.join('\n')], { type: 'text/markdown;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  const slug = (chat.title || 'prism-chat')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 60);

  anchor.href = url;
  anchor.download = `${slug || 'prism-chat'}.md`;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}

export function exportChatAsPDF(): void {
  window.print();
}
