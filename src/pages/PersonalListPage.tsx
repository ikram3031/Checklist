import { useCallback, useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { Plus, Trash2, X } from 'lucide-react';
import { useNavigate, useParams } from 'react-router-dom';
import { ConfirmationDialog } from '../components/ui/ConfirmationDialog';
import { useWorkspace } from '../context/WorkspaceContext';
import { apiRequest } from '../lib/api';
import type { PersonalList, PersonalListItem } from '../types/plan';

export function PersonalListPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { personalLists, refreshWorkspace } = useWorkspace();

  const [list, setList] = useState<PersonalList | null>(null);
  const [title, setTitle] = useState('');
  const [newItemText, setNewItemText] = useState('');
  const [loading, setLoading] = useState(true);
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState('');
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [deletingList, setDeletingList] = useState(false);

  const loadList = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    setError('');
    try {
      const res = await apiRequest<{ list: PersonalList }>(
        `/api/personal-lists/${encodeURIComponent(id)}`
      );
      setList(res.list);
      setTitle(res.list.title);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load personal list.');
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    void loadList();
  }, [loadList]);

  const handleSaveTitle = async () => {
    if (!id || !list) return;
    const trimmed = title.trim() || 'My List';
    if (trimmed === list.title) return;
    try {
      const res = await apiRequest<{ list: PersonalList }>(
        `/api/personal-lists/${encodeURIComponent(id)}`,
        {
          method: 'PATCH',
          body: JSON.stringify({ title: trimmed }),
        }
      );
      setList(res.list);
      setTitle(res.list.title);
      await refreshWorkspace();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to rename list.');
    }
  };

  const handleAddItem = async (e: FormEvent) => {
    e.preventDefault();
    if (!id || adding) return;
    const trimmed = newItemText.trim();
    if (!trimmed) return;

    setAdding(true);
    setError('');
    try {
      const res = await apiRequest<{ item: PersonalListItem }>(
        `/api/personal-lists/${encodeURIComponent(id)}/items`,
        {
          method: 'POST',
          body: JSON.stringify({ text: trimmed }),
        }
      );
      setList((prev) =>
        prev ? { ...prev, items: [res.item, ...prev.items] } : prev
      );
      setNewItemText('');
      await refreshWorkspace();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to add item.');
    } finally {
      setAdding(false);
    }
  };

  const handleToggleItem = async (item: PersonalListItem) => {
    if (!id) return;
    const nextDone: 0 | 1 = item.is_done === 1 ? 0 : 1;
    setList((prev) =>
      prev
        ? {
            ...prev,
            items: prev.items.map((it) =>
              it.id === item.id ? { ...it, is_done: nextDone } : it
            ),
          }
        : prev
    );

    try {
      await apiRequest(`/api/personal-lists/${encodeURIComponent(id)}/items/${item.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ is_done: nextDone === 1 }),
      });
      await refreshWorkspace();
    } catch {
      void loadList();
    }
  };

  const handleDeleteItem = async (itemId: string) => {
    if (!id) return;
    setList((prev) =>
      prev ? { ...prev, items: prev.items.filter((it) => it.id !== itemId) } : prev
    );
    try {
      await apiRequest(`/api/personal-lists/${encodeURIComponent(id)}/items/${itemId}`, {
        method: 'DELETE',
      });
      await refreshWorkspace();
    } catch {
      void loadList();
    }
  };

  const handleDeleteList = async () => {
    if (!id) return;
    setDeletingList(true);
    try {
      await apiRequest(`/api/personal-lists/${encodeURIComponent(id)}`, {
        method: 'DELETE',
      });
      setConfirmDeleteOpen(false);
      await refreshWorkspace();
      const remaining = personalLists.filter((l) => l.id !== id);
      if (remaining.length > 0) {
        navigate(`/personal-lists/${remaining[0].id}`, { replace: true });
      } else {
        navigate('/', { replace: true });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to delete list.');
      setDeletingList(false);
    }
  };

  if (loading && !list) {
    return (
      <div className="mx-auto max-w-2xl space-y-4">
        <div className="h-10 w-56 rounded bg-slate-200 animate-pulse" />
        <div className="h-60 rounded-lg border border-slate-200 bg-white animate-pulse" />
      </div>
    );
  }

  if (!list) {
    return (
      <div className="mx-auto max-w-2xl rounded-lg border border-red-200 bg-white p-6">
        <h1 className="font-display text-base font-semibold text-slate-900">
          Personal List Unavailable
        </h1>
        <p className="mt-1 text-sm text-red-600">{error || 'List could not be found.'}</p>
      </div>
    );
  }

  const doneCount = list.items.filter((i) => i.is_done === 1).length;

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <div className="flex items-center justify-between text-xs text-slate-500">
        <span>Personal List · Private to your account</span>
        <span className="font-mono tabular-nums">
          {doneCount}/{list.items.length} done
        </span>
      </div>

      {error && (
        <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
          {error}
        </div>
      )}

      <div className="rounded-lg border border-slate-200 bg-white p-5 space-y-4">
        <div className="flex items-center justify-between gap-3 border-b border-slate-200 pb-3">
          <input
            type="text"
            maxLength={200}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            onBlur={() => void handleSaveTitle()}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.currentTarget.blur();
              }
            }}
            className="min-w-0 flex-1 font-display text-xl font-semibold text-slate-900 focus:outline-none"
          />

          <button
            type="button"
            onClick={() => setConfirmDeleteOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-red-600 hover:border-red-200 hover:bg-red-50 whitespace-nowrap shrink-0"
          >
            <Trash2 className="h-3.5 w-3.5" />
            <span>Delete List</span>
          </button>
        </div>

        <form onSubmit={handleAddItem} className="flex items-center gap-2">
          <input
            type="text"
            maxLength={500}
            value={newItemText}
            onChange={(e) => setNewItemText(e.target.value)}
            placeholder="Quick entry — press Enter to add..."
            className="min-w-0 flex-1 rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
          />
          <button
            type="submit"
            disabled={adding || !newItemText.trim()}
            className="inline-flex items-center gap-1 rounded-md bg-blue-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Add</span>
          </button>
        </form>

        {list.items.length === 0 ? (
          <p className="py-6 text-center text-xs text-slate-500">
            This list is empty. Type an item above and press Enter.
          </p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {list.items.map((item) => (
              <li
                key={item.id}
                className="flex items-center justify-between gap-3 py-2.5"
              >
                <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2.5">
                  <input
                    type="checkbox"
                    checked={item.is_done === 1}
                    onChange={() => void handleToggleItem(item)}
                    className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-600"
                  />
                  <span
                    className={`text-sm ${
                      item.is_done === 1
                        ? 'text-slate-400 line-through'
                        : 'text-slate-800'
                    }`}
                  >
                    {item.text}
                  </span>
                </label>

                <button
                  type="button"
                  onClick={() => void handleDeleteItem(item.id)}
                  aria-label={`Delete ${item.text}`}
                  className="flex h-7 w-7 shrink-0 items-center justify-center rounded text-red-600 hover:bg-red-50"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      <ConfirmationDialog
        open={confirmDeleteOpen}
        title="Delete Personal List"
        description={`Delete "${title || 'My List'}" and all its entries? This cannot be undone.`}
        confirmLabel="Delete List"
        isBusy={deletingList}
        onCancel={() => setConfirmDeleteOpen(false)}
        onConfirm={handleDeleteList}
      />
    </div>
  );
}
