import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { Folder, Plus, X } from 'lucide-react';
import { useMatch, useNavigate } from 'react-router-dom';
import { useWorkspace } from '../../context/WorkspaceContext';
import { apiRequest } from '../../lib/api';
import type { Topic } from '../../types/plan';
import { ConfirmationDialog } from '../ui/ConfirmationDialog';

export function LeftDrawer() {
  const {
    user,
    topics,
    leftDrawerOpen,
    setLeftDrawerOpen,
    refreshWorkspace,
    logout,
  } = useWorkspace();
  const navigate = useNavigate();
  const topicMatch = useMatch('/topics/:id');
  const activeTopicId = topicMatch?.params?.id;

  const [showCreate, setShowCreate] = useState(false);
  const [topicName, setTopicName] = useState('');
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState('');

  const [topicToDelete, setTopicToDelete] = useState<Topic | null>(null);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    if (!leftDrawerOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !topicToDelete) {
        setLeftDrawerOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [leftDrawerOpen, topicToDelete, setLeftDrawerOpen]);

  const handleCreateTopic = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = topicName.trim();
    if (!trimmed) {
      setCreateError('Enter a topic or client name.');
      return;
    }

    setCreating(true);
    setCreateError('');
    try {
      const res = await apiRequest<{ topic: Topic }>('/api/topics', {
        method: 'POST',
        body: JSON.stringify({ name: trimmed }),
      });
      await refreshWorkspace();
      setTopicName('');
      setShowCreate(false);
      setLeftDrawerOpen(false);
      navigate(`/topics/${res.topic.id}`);
    } catch (err) {
      setCreateError(err instanceof Error ? err.message : 'Unable to create topic.');
    } finally {
      setCreating(false);
    }
  };

  const handleConfirmDeleteTopic = async () => {
    if (!topicToDelete) return;
    setDeleting(true);
    try {
      await apiRequest(`/api/topics/${topicToDelete.id}`, { method: 'DELETE' });
      const deletedId = topicToDelete.id;
      setTopicToDelete(null);
      await refreshWorkspace();
      if (activeTopicId === deletedId) {
        const remaining = topics.filter((t) => t.id !== deletedId);
        if (remaining.length > 0) {
          navigate(`/topics/${remaining[0].id}`);
        } else {
          navigate('/');
        }
      }
    } finally {
      setDeleting(false);
    }
  };

  const handleLogout = async () => {
    await logout();
    navigate('/login', { replace: true });
  };

  return (
    <>
      {leftDrawerOpen && (
        <div
          className="fixed inset-0 z-40 bg-slate-900/25 transition-opacity"
          onClick={() => setLeftDrawerOpen(false)}
          aria-hidden="true"
        />
      )}

      <aside
        aria-label="Topics and clients navigation"
        className={`fixed inset-y-0 left-0 z-50 flex w-72 flex-col border-r border-slate-200 bg-white shadow-xl transition-transform duration-200 ease-out ${
          leftDrawerOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex h-12 items-center justify-between border-b border-slate-200 px-4">
          <span className="font-display text-sm font-semibold text-slate-900">
            Clients &amp; Topics
          </span>
          <button
            type="button"
            onClick={() => setLeftDrawerOpen(false)}
            aria-label="Close left drawer"
            className="flex h-7 w-7 items-center justify-center rounded text-red-600 transition-colors hover:bg-red-50"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="border-b border-slate-200 p-3">
          {!showCreate ? (
            <button
              type="button"
              onClick={() => {
                setShowCreate(true);
                setCreateError('');
              }}
              className="flex w-full items-center justify-center gap-1.5 rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-800 transition-colors hover:border-blue-300 hover:bg-blue-50/50 hover:text-blue-700"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Add New</span>
            </button>
          ) : (
            <form onSubmit={handleCreateTopic} className="space-y-2">
              <input
                type="text"
                autoFocus
                maxLength={100}
                value={topicName}
                onChange={(e) => setTopicName(e.target.value)}
                placeholder="Client or topic name..."
                className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
              />
              {createError && <p className="text-xs text-red-600">{createError}</p>}
              <div className="flex items-center justify-end gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setShowCreate(false);
                    setTopicName('');
                    setCreateError('');
                  }}
                  className="rounded px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-100"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={creating}
                  className="rounded bg-blue-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-50"
                >
                  {creating ? 'Adding...' : 'Create'}
                </button>
              </div>
            </form>
          )}
        </div>

        <nav className="flex-1 overflow-y-auto p-2 space-y-0.5">
          {topics.length === 0 ? (
            <p className="px-3 py-6 text-center text-xs text-slate-500">
              No active topics yet. Add one above to begin tracking checklists.
            </p>
          ) : (
            topics.map((topic) => {
              const isActive = activeTopicId === topic.id;
              return (
                <div
                  key={topic.id}
                  className={`group flex items-center justify-between rounded-md transition-colors ${
                    isActive
                      ? 'bg-blue-50 text-blue-700'
                      : 'text-slate-700 hover:bg-slate-100/80 hover:text-slate-900'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      navigate(`/topics/${topic.id}`);
                      setLeftDrawerOpen(false);
                    }}
                    className="flex min-w-0 flex-1 items-center gap-2.5 px-3 py-2 text-left text-sm font-medium"
                  >
                    <Folder
                      className={`h-4 w-4 shrink-0 ${
                        isActive ? 'text-blue-600' : 'text-slate-400'
                      }`}
                    />
                    <span className="truncate">{topic.name}</span>
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setTopicToDelete(topic);
                    }}
                    title={`Delete ${topic.name}`}
                    aria-label={`Delete topic ${topic.name}`}
                    className="mr-1.5 flex h-6 w-6 shrink-0 items-center justify-center rounded text-slate-400 opacity-0 transition-opacity hover:bg-red-50 hover:text-red-600 group-hover:opacity-100 focus:opacity-100"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              );
            })
          )}
        </nav>

        <div className="border-t border-slate-200 px-4 py-3 flex items-center justify-between">
          <span className="truncate text-xs text-slate-500">{user?.display_name}</span>
          <button
            type="button"
            onClick={handleLogout}
            className="text-xs font-medium text-slate-700 transition-colors hover:text-red-600 whitespace-nowrap shrink-0"
          >
            Log out
          </button>
        </div>
      </aside>

      <ConfirmationDialog
        open={Boolean(topicToDelete)}
        title="Delete Topic"
        description={`Delete "${topicToDelete?.name ?? ''}" and all checklists, items, comments, and attachments inside it? This action cannot be undone.`}
        confirmLabel="Delete Topic"
        isBusy={deleting}
        onCancel={() => setTopicToDelete(null)}
        onConfirm={handleConfirmDeleteTopic}
      />
    </>
  );
}
