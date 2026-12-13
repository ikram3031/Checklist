import { useCallback, useEffect, useState } from 'react';
import { Trash2 } from 'lucide-react';
import { useNavigate, useParams } from 'react-router-dom';
import { ConfirmationDialog } from '../components/ui/ConfirmationDialog';
import { RichTextEditor } from '../components/ui/RichTextEditor';
import { useWorkspace } from '../context/WorkspaceContext';
import { apiRequest } from '../lib/api';
import { formatRelativeTime } from '../lib/format';
import type { PersonalNote } from '../types/plan';

export function PersonalNotePage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { personalNotes, refreshWorkspace } = useWorkspace();

  const [note, setNote] = useState<PersonalNote | null>(null);
  const [title, setTitle] = useState('');
  const [contentHtml, setContentHtml] = useState('');
  const [loading, setLoading] = useState(true);
  const [saveState, setSaveState] = useState<'saved' | 'dirty' | 'saving'>('saved');
  const [error, setError] = useState('');
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const loadNote = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    setError('');
    try {
      const res = await apiRequest<{ note: PersonalNote }>(
        `/api/notes/${encodeURIComponent(id)}`
      );
      setNote(res.note);
      setTitle(res.note.title);
      setContentHtml(res.note.content_html || '');
      setSaveState('saved');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load personal note.');
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    void loadNote();
  }, [loadNote]);

  const persistNote = useCallback(
    async (nextTitle: string, nextHtml: string) => {
      if (!id) return;
      setSaveState('saving');
      setError('');
      try {
        const res = await apiRequest<{ note: PersonalNote }>(
          `/api/notes/${encodeURIComponent(id)}`,
          {
            method: 'PATCH',
            body: JSON.stringify({
              title: nextTitle.trim() || 'Untitled Note',
              content_html: nextHtml,
            }),
          }
        );
        setNote(res.note);
        setSaveState('saved');
        await refreshWorkspace();
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to save note.');
        setSaveState('dirty');
      }
    },
    [id, refreshWorkspace]
  );

  const handleDeleteNote = async () => {
    if (!id) return;
    setDeleting(true);
    try {
      await apiRequest(`/api/notes/${encodeURIComponent(id)}`, { method: 'DELETE' });
      setConfirmDeleteOpen(false);
      await refreshWorkspace();
      const remaining = personalNotes.filter((n) => n.id !== id);
      if (remaining.length > 0) {
        navigate(`/notes/${remaining[0].id}`, { replace: true });
      } else {
        navigate('/', { replace: true });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to delete note.');
      setDeleting(false);
    }
  };

  if (loading && !note) {
    return (
      <div className="mx-auto max-w-3xl space-y-4">
        <div className="h-10 w-64 rounded bg-slate-200 animate-pulse" />
        <div className="h-72 rounded-lg border border-slate-200 bg-white animate-pulse" />
      </div>
    );
  }

  if (!note) {
    return (
      <div className="mx-auto max-w-3xl rounded-lg border border-red-200 bg-white p-6">
        <h1 className="font-display text-base font-semibold text-slate-900">
          Personal Note Unavailable
        </h1>
        <p className="mt-1 text-sm text-red-600">{error || 'Note could not be found.'}</p>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <div className="flex items-center justify-between text-xs text-slate-500">
        <span>Personal Note · Private to your account</span>
        <span className="font-mono tabular-nums">
          Updated {formatRelativeTime(note.updated_at)}
        </span>
      </div>

      {error && (
        <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
          {error}
        </div>
      )}

      <div className="rounded-lg border border-slate-200 bg-white p-5 space-y-4">
        <input
          type="text"
          maxLength={200}
          value={title}
          onChange={(e) => {
            setTitle(e.target.value);
            setSaveState('dirty');
          }}
          onBlur={() => {
            if (saveState === 'dirty') {
              void persistNote(title, contentHtml);
            }
          }}
          placeholder="Note title..."
          className="w-full border-b border-slate-200 pb-2 font-display text-xl font-semibold text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
        />

        <RichTextEditor
          value={contentHtml}
          onChange={(html) => {
            setContentHtml(html);
            setSaveState('dirty');
          }}
          placeholder="Capture private thoughts, meeting notes, or draft snippets..."
          minHeightClass="min-h-[300px]"
        />

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-4">
          <button
            type="button"
            onClick={() => setConfirmDeleteOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-red-600 hover:border-red-200 hover:bg-red-50"
          >
            <Trash2 className="h-3.5 w-3.5" />
            <span>Delete Note</span>
          </button>

          <div className="flex items-center gap-3">
            <span className="text-xs text-slate-500">
              {saveState === 'saving'
                ? 'Saving...'
                : saveState === 'dirty'
                  ? 'Unsaved changes'
                  : 'Saved'}
            </span>
            <button
              type="button"
              disabled={saveState === 'saving'}
              onClick={() => void persistNote(title, contentHtml)}
              className="rounded-md bg-blue-600 px-4 py-1.5 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-50"
            >
              Save
            </button>
          </div>
        </div>
      </div>

      <ConfirmationDialog
        open={confirmDeleteOpen}
        title="Delete Personal Note"
        description={`Permanently delete "${title || 'Untitled Note'}"? This cannot be undone.`}
        confirmLabel="Delete Note"
        isBusy={deleting}
        onCancel={() => setConfirmDeleteOpen(false)}
        onConfirm={handleDeleteNote}
      />
    </div>
  );
}
