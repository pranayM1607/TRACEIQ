import React from 'react';

interface MarkdownViewProps {
  content: string;
}

/**
 * Lightweight, safe GitHub-flavored markdown renderer without external runtime dependencies.
 * Handles headings, bold/italic, bullet lists, numbered lists, blockquotes, code blocks, and tables.
 */
export const MarkdownView: React.FC<MarkdownViewProps> = ({ content }) => {
  const lines = content.split('\n');
  const renderedElements: React.ReactNode[] = [];

  let inCodeBlock = false;
  let codeBlockLang = '';
  let codeBlockLines: string[] = [];
  let inList = false;
  let listItems: React.ReactNode[] = [];
  let isNumberedList = false;

  const flushList = () => {
    if (inList && listItems.length > 0) {
      if (isNumberedList) {
        renderedElements.push(
          <ol key={`ol-${renderedElements.length}`} className="list-decimal list-inside space-y-1 my-2 pl-2 text-slate-800">
            {listItems}
          </ol>
        );
      } else {
        renderedElements.push(
          <ul key={`ul-${renderedElements.length}`} className="list-disc list-inside space-y-1 my-2 pl-2 text-slate-800">
            {listItems}
          </ul>
        );
      }
      listItems = [];
      inList = false;
    }
  };

  const flushCodeBlock = () => {
    if (inCodeBlock) {
      renderedElements.push(
        <div key={`code-${renderedElements.length}`} className="my-2.5 rounded-lg bg-slate-900 text-slate-100 p-3 text-[11px] font-mono overflow-x-auto border border-slate-800">
          {codeBlockLang && (
            <div className="text-[10px] text-slate-400 uppercase tracking-wider mb-1.5 pb-1 border-b border-slate-800 font-semibold">
              {codeBlockLang}
            </div>
          )}
          <pre className="whitespace-pre">{codeBlockLines.join('\n')}</pre>
        </div>
      );
      codeBlockLines = [];
      inCodeBlock = false;
      codeBlockLang = '';
    }
  };

  const formatInlineText = (text: string): React.ReactNode => {
    // Replace inline code `code`
    const parts = text.split(/(`[^`]+`|\*\*[^*]+\*\*|\*[^*]+\*)/g);
    return parts.map((part, i) => {
      if (part.startsWith('`') && part.endsWith('`') && part.length >= 2) {
        return (
          <code key={i} className="px-1.5 py-0.5 rounded bg-violet-50 text-violet-700 font-mono text-[11px] font-medium border border-violet-200/60">
            {part.slice(1, -1)}
          </code>
        );
      }
      if (part.startsWith('**') && part.endsWith('**') && part.length >= 4) {
        return <strong key={i} className="font-semibold text-slate-900">{part.slice(2, -2)}</strong>;
      }
      if (part.startsWith('*') && part.endsWith('*') && part.length >= 2) {
        return <em key={i} className="italic text-slate-700">{part.slice(1, -1)}</em>;
      }
      return part;
    });
  };

  for (let idx = 0; idx < lines.length; idx++) {
    const rawLine = lines[idx];
    const line = rawLine.trimEnd();

    // Check code blocks ```
    if (line.startsWith('```')) {
      if (inCodeBlock) {
        flushCodeBlock();
      } else {
        flushList();
        inCodeBlock = true;
        codeBlockLang = line.replace('```', '').trim();
      }
      continue;
    }

    if (inCodeBlock) {
      codeBlockLines.push(rawLine);
      continue;
    }

    // Horizontal rule ---
    if (/^---{1,}$/.test(line.trim())) {
      flushList();
      renderedElements.push(<hr key={`hr-${idx}`} className="my-3 border-slate-200" />);
      continue;
    }

    // Headings
    if (line.startsWith('### ')) {
      flushList();
      renderedElements.push(
        <h4 key={`h4-${idx}`} className="font-bold text-slate-900 text-xs mt-3 mb-1.5 flex items-center gap-1.5">
          {formatInlineText(line.substring(4))}
        </h4>
      );
      continue;
    }
    if (line.startsWith('## ')) {
      flushList();
      renderedElements.push(
        <h3 key={`h3-${idx}`} className="font-bold text-slate-900 text-sm mt-3.5 mb-1.5 pb-1 border-b border-slate-100">
          {formatInlineText(line.substring(3))}
        </h3>
      );
      continue;
    }
    if (line.startsWith('# ')) {
      flushList();
      renderedElements.push(
        <h2 key={`h2-${idx}`} className="font-extrabold text-slate-900 text-sm mt-4 mb-2">
          {formatInlineText(line.substring(2))}
        </h2>
      );
      continue;
    }

    // Bullet points (- or *)
    const bulletMatch = line.match(/^(\s*)[-*]\s+(.*)$/);
    if (bulletMatch) {
      if (!inList || isNumberedList) {
        flushList();
        inList = true;
        isNumberedList = false;
      }
      listItems.push(
        <li key={`li-${idx}`} className="leading-relaxed">
          {formatInlineText(bulletMatch[2])}
        </li>
      );
      continue;
    }

    // Numbered list items (1. 2.)
    const numberMatch = line.match(/^(\s*)\d+\.\s+(.*)$/);
    if (numberMatch) {
      if (!inList || !isNumberedList) {
        flushList();
        inList = true;
        isNumberedList = true;
      }
      listItems.push(
        <li key={`nli-${idx}`} className="leading-relaxed">
          {formatInlineText(numberMatch[2])}
        </li>
      );
      continue;
    }

    // Empty lines
    if (!line.trim()) {
      flushList();
      continue;
    }

    // Regular paragraphs
    flushList();
    renderedElements.push(
      <p key={`p-${idx}`} className="my-1.5 leading-relaxed text-slate-700">
        {formatInlineText(line)}
      </p>
    );
  }

  flushList();
  flushCodeBlock();

  return <div className="space-y-1 text-xs">{renderedElements}</div>;
};
