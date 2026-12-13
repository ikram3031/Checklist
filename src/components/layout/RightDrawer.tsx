import { useEffect, useState } from 'react';
import { CheckSquare, FileText, Plus, X } from 'lucide-react';
import { useMatch, useNavigate } from 'react-router-dom';
import { useWorkspace } from '../../context/WorkspaceContext';
import { apiRequest } from '../../lib/api';
import type { PersonalList, PersonalNote } from '../../types/plan';

export function RightDrawer() {
  const {
    personalNotes,
    personalLists,
    rightDrawerOpen,
    setRightDrawerOpen,
    refreshWorkspace,
  } = useWorkspace();
  const navigate = useNavigate();
  const noteMatch = useMatch('/notes/:id');
  const listMatch = useMatch('/personal-lists/:id');

  const [creatingNote, setCreatingNote] = useState(false);
  const [creatingList, setCreatingList] = useState(false);

  useEffect(() => {
    if (!rightDrawerOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setRightDrawerOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [rightDrawerOpen, setRightDrawerOpen]);

  const handleCreateNote = async () => {
    if (creatingNote) return;
    setCreatingNote(true);
    try {
      const res = await apiRequest<{ note: PersonalNote }>('/api/notes', {
        method: 'POST',
        body: JSON.stringify({ title: 'Untitled Note', content_html: '' }),
      });
      await refreshWorkspace();
      setRightDrawerOpen(false);
      navigate(`/notes/${res.note.id}`);
    } finally {
      setCreatingNote(false);
    }
  };

  const handleCreateList = async () => {
    if (creatingList) return;
    setCreatingList(true);
    try {
      const res = await apiRequest<{ list: PersonalList }>('/api/personal-lists', {
        method: 'POST',
        body: JSON.stringify({ title: 'My List' }),
      });
      await refreshWorkspace();
      setRightDrawerOpen(false);
      navigate(`/personal-lists/${res.list.id}`);
    } finally {
      setCreatingList(false);
    }
  };

  return (
    <>
      {rightDrawerOpen && (
        <div
          className="fixed inset-0 z-40 bg-slate-900/25 transition-opacity"
          onClick={() => setRightDrawerOpen(false)}
          aria-hidden="true"
        />
      )}

      <aside
        aria-label="Personal workspace drawer"
        className={`fixed inset-y-0 right-0 z-50 flex w-80 flex-col border-l border-slate-200 bg-white shadow-xl transition-transform duration-200 ease-out ${
          rightDrawerOpen ? 'translate-x-0' : 'translate-x-full'
        }`}
      >
        <div className="flex h-12 items-center justify-between border-b border-slate-200 px-4">
          <span className="font-display text-sm font-semibold text-slate-900">
            Personal Space
          </span>
          <button
            type="button"
            onClick={() => setRightDrawerOpen(false)}
            aria-label="Close personal drawer"
            className="flex h-7 w-7 items-center justify-center rounded text-red-600 transition-colors hover:bg-red-50"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-slate-200">
          <section className="p-3">
            <div className="mb-2 flex items-center justify-between px-1">
              <h2 className="font-display text-xs font-semibold text-slate-700">
                Personal Notes
              </h2>
              <button
                type="button"
                disabled={creatingNote}
                onClick={handleCreateNote}
                aria-label="New personal note"
                title="Create note"
                className="flex h-6 w-6 items-center justify-center rounded text-blue-600 transition-colors hover:bg-blue-50 disabled:opacity-50"
              >
                <Plus className="h-4 w-4" />
              </button>
            </div>

            {personalNotes.length === 0 ? (
              <p className="px-2 py-3 text-xs text-slate-500">
                No notes yet. Click + to draft a private note.
              </p>
            ) : (
              <ul className="space-y-0.5">
                {personalNotes.map((note) => {
                  const isActive = noteMatch?.params?.id === note.id;
                  return (
                    <li key={note.id}>
                      <button
                        type="button"
                        onClick={() => {
                          navigate(`/notes/${note.id}`);
                          setRightDrawerOpen(false);
                        }}
                        className={`flex w-full items-center gap-2.5 rounded-md px-2.5 py-2 text-left text-sm transition-colors ${
                          isActive
                            ? 'bg-blue-50 font-medium text-blue-700'
                            : 'text-slate-700 hover:bg-slate-100/80 hover:text-slate-900'
                        }`}
                      >
                        <FileText
                          className={`h-4 w-4 shrink-0 ${
                            isActive ? 'text-blue-600' : 'text-slate-400'
                          }`}
                        />
                        <span className="truncate">{note.title || 'Untitled Note'}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          <section className="p-3">
            <div className="mb-2 flex items-center justify-between px-1">
              <h2 className="font-display text-xs font-semibold text-slate-700">
                Personal Lists
              </h2>
              <button
                type="button"
                disabled={creatingList}
                onClick={handleCreateList}
                aria-label="New personal list"
                title="Create list"
                className="flex h-6 w-6 items-center justify-center rounded text-blue-600 transition-colors hover:bg-blue-50 disabled:opacity-50"
              >
                <Plus className="h-4 w-4" />
              </button>
            </div>

            {personalLists.length === 0 ? (
              <p className="px-2 py-3 text-xs text-slate-500">
                No personal lists yet. Click + to start a todo list.
              </p>
            ) : (
              <ul className="space-y-0.5">
                {personalLists.map((list) => {
                  const isActive = listMatch?.params?.id === list.id;
                  return (
                    <li key={list.id}>
                      <button
                        type="button"
                        onClick={() => {
                          navigate(`/personal-lists/${list.id}`);
                          setRightDrawerOpen(false);
                        }}
                        className={`flex w-full items-center justify-between gap-2 rounded-md px-2.5 py-2 text-left text-sm transition-colors ${
                          isActive
                            ? 'bg-blue-50 font-medium text-blue-700'
                            : 'text-slate-700 hover:bg-slate-100/80 hover:text-slate-900'
                        }`}
                      >
                        <span className="flex min-w-0 items-center gap-2.5">
                          <CheckSquare
                            className={`h-4 w-4 shrink-0 ${
                              isActive ? 'text-blue-600' : 'text-slate-400'
                            }`}
                          />
                          <span className="truncate">{list.title || 'My List'}</span>
                        </span>
                        <span className="font-mono text-xs tabular-nums text-slate-400 shrink-0">
                          {list.done_count}/{list.item_count}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </div>
      </aside>
    </>
  );
}
