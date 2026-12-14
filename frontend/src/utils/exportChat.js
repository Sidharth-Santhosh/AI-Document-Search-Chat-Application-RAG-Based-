/**
 * Helpers to export a chat conversation as Markdown (.md) or printable PDF.
 */

function sanitizeFilename(name) {
  return (name || 'chat-export')
    .replace(/[<>:"/\\|?*\x00-\x1F]/g, '')
    .trim()
    .replace(/\s+/g, '_')
    .slice(0, 60) || 'chat-export';
}

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function exportChatAsMarkdown({ title, messages, documents }) {
  const safeTitle = title || 'Conversation';
  const docNames = (documents || []).map((d) => d.filename).filter(Boolean);
  const exportedAt = new Date().toLocaleString();

  const lines = [
    `# ${safeTitle}`,
    '',
    `- **Exported:** ${exportedAt}`,
    ...(docNames.length > 0 ? [`- **Documents:** ${docNames.join(', ')}`] : []),
    '',
    '---',
    '',
  ];

  for (const msg of messages || []) {
    const label = msg.role === 'user' ? 'You' : 'DocuMind AI';
    lines.push(`### ${label}`);
    lines.push('');
    lines.push(msg.content || '');
    lines.push('');

    if (msg.role === 'assistant' && Array.isArray(msg.sources) && msg.sources.length > 0) {
      const refs = msg.sources.map(
        (s) => `${s.document_name || 'Document.pdf'} (Page ${s.page || 1})`
      );
      lines.push(`**Sources:** ${refs.join(' · ')}`);
      lines.push('');
    }
  }

  const blob = new Blob([lines.join('\n')], { type: 'text/markdown;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `${sanitizeFilename(safeTitle)}.md`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function exportChatAsPdf({ title, messages, documents }) {
  const safeTitle = escapeHtml(title || 'Conversation');
  const docNames = (documents || []).map((d) => d.filename).filter(Boolean);
  const exportedAt = escapeHtml(new Date().toLocaleString());

  const messageBlocks = (messages || [])
    .map((msg) => {
      const isUser = msg.role === 'user';
      const roleLabel = isUser ? 'You' : 'DocuMind AI';
      const body = escapeHtml(msg.content || '').replace(/\n/g, '<br />');

      let sourcesHtml = '';
      if (!isUser && Array.isArray(msg.sources) && msg.sources.length > 0) {
        const items = msg.sources
          .map(
            (s) =>
              `<span class="source-pill">${escapeHtml(s.document_name || 'PDF')} &middot; p.${escapeHtml(s.page || 1)}</span>`
          )
          .join(' ');
        sourcesHtml = `<div class="sources"><strong>Sources:</strong> ${items}</div>`;
      }

      return `
        <div class="msg ${isUser ? 'msg-user' : 'msg-ai'}">
          <div class="role">${roleLabel}</div>
          <div class="content">${body}</div>
          ${sourcesHtml}
        </div>
      `;
    })
    .join('');

  const html = `<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <title>${safeTitle}</title>
    <style>
      body {
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
        color: #111827;
        max-width: 780px;
        margin: 36px auto;
        padding: 0 24px;
        line-height: 1.6;
        font-size: 14px;
      }
      h1 { font-size: 20px; margin: 0 0 6px; }
      .meta { color: #6b7280; font-size: 12px; margin-bottom: 24px; border-bottom: 1px solid #e5e7eb; padding-bottom: 12px; }
      .msg { margin-bottom: 18px; padding: 12px 14px; border-radius: 8px; page-break-inside: avoid; }
      .msg-user { background: #f3f4f6; }
      .msg-ai { background: #ffffff; border: 1px solid #e5e7eb; }
      .role { font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.04em; color: #4f46e5; margin-bottom: 6px; }
      .msg-user .role { color: #374151; }
      .sources { margin-top: 10px; font-size: 12px; color: #4b5563; }
      .source-pill { display: inline-block; background: #eef2ff; color: #3730a3; padding: 2px 7px; border-radius: 4px; margin-right: 4px; font-size: 11px; }
      @media print {
        body { margin: 16px auto; }
      }
    </style>
  </head>
  <body>
    <h1>${safeTitle}</h1>
    <div class="meta">
      Exported ${exportedAt}
      ${docNames.length > 0 ? `<br />Documents: ${escapeHtml(docNames.join(', '))}` : ''}
    </div>
    ${messageBlocks}
  </body>
</html>`;

  const printWin = window.open('', '_blank', 'width=900,height=700');
  if (!printWin) return false;
  printWin.document.open();
  printWin.document.write(html);
  printWin.document.close();
  printWin.focus();
  setTimeout(() => {
    printWin.print();
  }, 250);
  return true;
}
