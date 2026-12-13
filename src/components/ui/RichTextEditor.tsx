import { useEffect, useRef, useState } from 'react';
import {
  Bold,
  Code,
  Italic,
  Link as LinkIcon,
  List,
  ListOrdered,
  Underline,
} from 'lucide-react';
import { sanitizeClientHtml } from '../../lib/sanitizeClient';

interface RichTextEditorProps {
  value: string;
  onChange: (sanitizedHtml: string) => void;
  placeholder?: string;
  minHeightClass?: string;
}

export function RichTextEditor({
  value,
  onChange,
  placeholder = 'Write details...',
  minHeightClass = 'min-h-[140px]',
}: RichTextEditorProps) {
  const editorRef = useRef<HTMLDivElement | null>(null);
  const lastEmittedRef = useRef<string>(value);
  const savedRangeRef = useRef<Range | null>(null);

  const [showLinkInput, setShowLinkInput] = useState(false);
  const [linkUrl, setLinkUrl] = useState('https://');
  const [linkError, setLinkError] = useState('');

  useEffect(() => {
    const el = editorRef.current;
    if (!el) return;
    if (value !== lastEmittedRef.current) {
      const sanitized = sanitizeClientHtml(value);
      el.innerHTML = sanitized;
      lastEmittedRef.current = sanitized;
    }
  }, [value]);

  const emitChange = () => {
    const el = editorRef.current;
    if (!el) return;
    const raw = el.innerHTML;
    const cleaned = raw === '<br>' ? '' : sanitizeClientHtml(raw);
    lastEmittedRef.current = cleaned;
    onChange(cleaned);
  };

  const saveSelection = () => {
    const sel = window.getSelection();
    if (sel && sel.rangeCount > 0 && editorRef.current?.contains(sel.anchorNode)) {
      savedRangeRef.current = sel.getRangeAt(0).cloneRange();
    }
  };

  const restoreSelection = () => {
    const sel = window.getSelection();
    if (savedRangeRef.current && sel) {
      sel.removeAllRanges();
      sel.addRange(savedRangeRef.current);
    } else {
      editorRef.current?.focus();
    }
  };

  const execFormat = (command: string) => {
    editorRef.current?.focus();
    document.execCommand(command, false);
    emitChange();
  };

  const toggleInlineCode = () => {
    editorRef.current?.focus();
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0) return;

    const range = sel.getRangeAt(0);
    if (!editorRef.current?.contains(range.commonAncestorContainer)) return;

    let parentCode: HTMLElement | null = null;
    let node: Node | null = range.commonAncestorContainer;
    while (node && node !== editorRef.current) {
      if (node instanceof HTMLElement && node.tagName.toLowerCase() === 'code') {
        parentCode = node;
        break;
      }
      node = node.parentNode;
    }

    if (parentCode) {
      const text = document.createTextNode(parentCode.textContent || '');
      parentCode.replaceWith(text);
    } else {
      const selectedText = range.toString();
      const codeEl = document.createElement('code');
      codeEl.textContent = selectedText || 'code';
      range.deleteContents();
      range.insertNode(codeEl);

      const nextRange = document.createRange();
      nextRange.setStartAfter(codeEl);
      nextRange.collapse(true);
      sel.removeAllRanges();
      sel.addRange(nextRange);
    }
    emitChange();
  };

  const openLinkPopover = () => {
    saveSelection();
    setLinkUrl('https://');
    setLinkError('');
    setShowLinkInput((prev) => !prev);
  };

  const applyLink = () => {
    const trimmed = linkUrl.trim();
    if (
      !trimmed.startsWith('https://') &&
      !trimmed.startsWith('http://') &&
      !trimmed.startsWith('mailto:')
    ) {
      setLinkError('Enter a valid http://, https://, or mailto: URL.');
      return;
    }

    restoreSelection();
    const sel = window.getSelection();
    if (sel && sel.toString().trim().length === 0) {
      const a = document.createElement('a');
      a.href = trimmed;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      a.textContent = trimmed;
      if (sel.rangeCount > 0) {
        const range = sel.getRangeAt(0);
        range.insertNode(a);
        range.setStartAfter(a);
        range.collapse(true);
        sel.removeAllRanges();
        sel.addRange(range);
      } else {
        editorRef.current?.appendChild(a);
      }
    } else {
      document.execCommand('createLink', false, trimmed);
    }

    emitChange();
    setShowLinkInput(false);
    setLinkError('');
  };

  return (
    <div className="rounded-md border border-slate-200 bg-white focus-within:border-blue-600 focus-within:ring-1 focus-within:ring-blue-600">
      <div className="flex flex-wrap items-center gap-1 border-b border-slate-200 bg-slate-50 px-2 py-1.5">
        <button
          type="button"
          onMouseDown={(e) => {
            e.preventDefault();
            execFormat('bold');
          }}
          title="Bold"
          aria-label="Bold"
          className="flex h-7 w-7 items-center justify-center rounded text-slate-600 transition-colors hover:bg-slate-200/70 hover:text-slate-900"
        >
          <Bold className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onMouseDown={(e) => {
            e.preventDefault();
            execFormat('italic');
          }}
          title="Italic"
          aria-label="Italic"
          className="flex h-7 w-7 items-center justify-center rounded text-slate-600 transition-colors hover:bg-slate-200/70 hover:text-slate-900"
        >
          <Italic className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onMouseDown={(e) => {
            e.preventDefault();
            execFormat('underline');
          }}
          title="Underline"
          aria-label="Underline"
          className="flex h-7 w-7 items-center justify-center rounded text-slate-600 transition-colors hover:bg-slate-200/70 hover:text-slate-900"
        >
          <Underline className="h-3.5 w-3.5" />
        </button>

        <span className="mx-1 h-4 w-px bg-slate-200" aria-hidden="true" />

        <button
          type="button"
          onMouseDown={(e) => {
            e.preventDefault();
            execFormat('insertUnorderedList');
          }}
          title="Bulleted list"
          aria-label="Bulleted list"
          className="flex h-7 w-7 items-center justify-center rounded text-slate-600 transition-colors hover:bg-slate-200/70 hover:text-slate-900"
        >
          <List className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onMouseDown={(e) => {
            e.preventDefault();
            execFormat('insertOrderedList');
          }}
          title="Numbered list"
          aria-label="Numbered list"
          className="flex h-7 w-7 items-center justify-center rounded text-slate-600 transition-colors hover:bg-slate-200/70 hover:text-slate-900"
        >
          <ListOrdered className="h-3.5 w-3.5" />
        </button>

        <span className="mx-1 h-4 w-px bg-slate-200" aria-hidden="true" />

        <button
          type="button"
          onMouseDown={(e) => {
            e.preventDefault();
            toggleInlineCode();
          }}
          title="Inline code"
          aria-label="Inline code"
          className="flex h-7 w-7 items-center justify-center rounded text-slate-600 transition-colors hover:bg-slate-200/70 hover:text-slate-900"
        >
          <Code className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onMouseDown={(e) => {
            e.preventDefault();
            openLinkPopover();
          }}
          title="Insert hyperlink"
          aria-label="Insert hyperlink"
          className={`flex h-7 w-7 items-center justify-center rounded transition-colors ${
            showLinkInput
              ? 'bg-blue-50 text-blue-600'
              : 'text-slate-600 hover:bg-slate-200/70 hover:text-slate-900'
          }`}
        >
          <LinkIcon className="h-3.5 w-3.5" />
        </button>
      </div>

      {showLinkInput && (
        <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 bg-slate-50/70 px-3 py-2">
          <input
            type="url"
            value={linkUrl}
            onChange={(e) => {
              setLinkUrl(e.target.value);
              setLinkError('');
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                applyLink();
              } else if (e.key === 'Escape') {
                setShowLinkInput(false);
              }
            }}
            placeholder="https://example.com"
            className="min-w-[200px] flex-1 rounded border border-slate-300 bg-white px-2.5 py-1 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
          />
          <button
            type="button"
            onClick={applyLink}
            className="rounded bg-blue-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-blue-700 whitespace-nowrap shrink-0"
          >
            Insert
          </button>
          <button
            type="button"
            onClick={() => setShowLinkInput(false)}
            className="rounded border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-100 whitespace-nowrap shrink-0"
          >
            Cancel
          </button>
          {linkError && <p className="w-full text-xs text-red-600">{linkError}</p>}
        </div>
      )}

      <div
        ref={editorRef}
        contentEditable
        suppressContentEditableWarning
        onInput={emitChange}
        onBlur={emitChange}
        data-placeholder={placeholder}
        className={`rich-prose rich-editor-surface w-full px-3 py-2.5 text-sm ${minHeightClass}`}
      />
    </div>
  );
}
