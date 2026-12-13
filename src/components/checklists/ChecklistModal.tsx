import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { ArrowDown, ArrowUp, Plus, X } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useWorkspace } from '../../context/WorkspaceContext';
import { apiRequest } from '../../lib/api';
import type { ChecklistDetail, ChecklistStatus } from '../../types/plan';
import { RichTextEditor } from '../ui/RichTextEditor';

interface DraftItem {
  key: string;
  id?: string;
  text: string;
  is_done?: 0 | 1;
}

const ALL_STATUSES: ChecklistStatus[] = ['Assigned', 'Solved', 'Testing', 'Done'];

export function ChecklistModal() {
  const {
    topics,
    users,
    checklistModalState,
    closeChecklistModal,
    notifyChecklistMutated,
  } = useWorkspace();
  const navigate = useNavigate();

  const isEdit = Boolean(checklistModalState.checklistIdToEdit);

  const [loadingDetail, setLoadingDetail] = useState(false);
  const [topicId, setTopicId] = useState('');
  const [assigneeId, setAssigneeId] = useState('');
  const [title, setTitle] = useState('');
  const [descriptionHtml, setDescriptionHtml] = useState('');
  const [testSteps, setTestSteps] = useState('');
  const [status, setStatus] = useState<ChecklistStatus>('Assigned');
  const [items, setItems] = useState<DraftItem[]>([]);
  const [newItemText, setNewItemText] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!checklistModalState.open) return;

    setError('');
    setNewItemText('');

    if (checklistModalState.checklistIdToEdit) {
      setLoadingDetail(true);
      apiRequest<{ checklist: ChecklistDetail }>(
        `/api/checklists/${checklistModalState.checklistIdToEdit}`
      )
        .then(({ checklist }) => {
          setTopicId(checklist.topic_id);
          setAssigneeId(checklist.assignee_id || '');
          setTitle(checklist.title);
          setDescriptionHtml(checklist.description_html || '');
          setTestSteps(checklist.test_steps || '');
          setStatus(checklist.status);
          setItems(
            checklist.items.map((i) => ({
              key: i.id,
              id: i.id,
              text: i.text,
              is_done: i.is_done,
            }))
          );
        })
        .catch((err) => {
          setError(err instanceof Error ? err.message : 'Unable to load checklist.');
        })
        .finally(() => setLoadingDetail(false));
    } else {
      const defaultTopic =
        checklistModalState.defaultTopicId &&
        topics.some((t) => t.id === checklistModalState.defaultTopicId)
          ? checklistModalState.defaultTopicId
          : topics[0]?.id || '';
      setTopicId(defaultTopic);
      setAssigneeId('');
      setTitle('');
      setDescriptionHtml('');
      setTestSteps('');
      setStatus('Assigned');
      setItems([]);
      setLoadingDetail(false);
    }
  }, [checklistModalState, topics]);

  useEffect(() => {
    if (!checklistModalState.open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !saving) {
        closeChecklistModal();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [checklistModalState.open, saving, closeChecklistModal]);

  if (!checklistModalState.open) return null;

  const appendDraftItem = () => {
    const trimmed = newItemText.trim();
    if (!trimmed) return;
    setItems((prev) => [
      ...prev,
      {
        key: `draft_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        text: trimmed,
        is_done: 0,
      },
    ]);
    setNewItemText('');
  };

  const moveItem = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= items.length) return;
    setItems((prev) => {
      const copy = [...prev];
      const [moved] = copy.splice(index, 1);
      copy.splice(target, 0, moved);
      return copy;
    });
  };

  const updateItemText = (key: string, text: string) => {
    setItems((prev) => prev.map((it) => (it.key === key ? { ...it, text } : it)));
  };

  const removeItem = (key: string) => {
    setItems((prev) => prev.filter((it) => it.key !== key));
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!topicId) {
      setError('Select a topic or client first.');
      return;
    }
    const trimmedTitle = title.trim();
    if (!trimmedTitle) {
      setError('Checklist title is required.');
      return;
    }

    setSaving(true);
    setError('');
    try {
      const payloadItems = items
        .map((it) => ({
          id: it.id,
          text: it.text.trim(),
          is_done: it.is_done ?? 0,
        }))
        .filter((it) => it.text.length > 0);

      if (isEdit && checklistModalState.checklistIdToEdit) {
        await apiRequest(`/api/checklists/${checklistModalState.checklistIdToEdit}`, {
          method: 'PATCH',
          body: JSON.stringify({
            topic_id: topicId,
            assignee_id: assigneeId || null,
            title: trimmedTitle,
            description_html: descriptionHtml,
            test_steps: testSteps,
            status,
            items: payloadItems,
          }),
        });
        notifyChecklistMutated();
        closeChecklistModal();
      } else {
        const res = await apiRequest<{ checklist: ChecklistDetail }>('/api/checklists', {
          method: 'POST',
          body: JSON.stringify({
            topic_id: topicId,
            assignee_id: assigneeId || null,
            title: trimmedTitle,
            description_html: descriptionHtml,
            test_steps: testSteps,
            items: payloadItems,
          }),
        });
        notifyChecklistMutated();
        closeChecklistModal();
        navigate(`/topics/${res.checklist.topic_id}`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save checklist.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-slate-900/40 p-4 sm:py-10"
      role="dialog"
      aria-modal="true"
      aria-labelledby="checklist-modal-title"
    >
      <div className="w-full max-w-2xl rounded-lg border border-slate-200 bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
          <h2
            id="checklist-modal-title"
            className="font-display text-base font-semibold text-slate-900"
          >
            {isEdit ? 'Edit Checklist' : 'New Checklist'}
          </h2>
          <button
            type="button"
            disabled={saving}
            onClick={closeChecklistModal}
            aria-label="Close modal"
            className="flex h-7 w-7 items-center justify-center rounded text-slate-500 hover:bg-slate-100 hover:text-slate-900"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {loadingDetail ? (
          <div className="space-y-4 p-5">
            <div className="h-9 rounded bg-slate-100 animate-pulse" />
            <div className="h-9 rounded bg-slate-100 animate-pulse" />
            <div className="h-32 rounded bg-slate-100 animate-pulse" />
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4 p-5">
            {error && (
              <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                {error}
              </div>
            )}

            <div className={`grid grid-cols-1 gap-4 ${isEdit ? 'sm:grid-cols-3' : 'sm:grid-cols-2'}`}>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Topic / Client
                </label>
                <select
                  value={topicId}
                  onChange={(e) => setTopicId(e.target.value)}
                  required
                  className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
                >
                  {topics.length === 0 ? (
                    <option value="">No topics available</option>
                  ) : (
                    topics.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))
                  )}
                </select>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Assignee
                </label>
                <select
                  value={assigneeId}
                  onChange={(e) => setAssigneeId(e.target.value)}
                  className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
                >
                  <option value="">Unassigned</option>
                  {users.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.display_name}
                    </option>
                  ))}
                </select>
              </div>

              {isEdit && (
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Workflow Stage
                  </label>
                  <select
                    value={status}
                    onChange={(e) => setStatus(e.target.value as ChecklistStatus)}
                    className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
                  >
                    {ALL_STATUSES.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Title <span className="text-red-600">*</span>
              </label>
              <input
                type="text"
                required
                maxLength={255}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Concise operational task title..."
                className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Description
              </label>
              <RichTextEditor
                value={descriptionHtml}
                onChange={setDescriptionHtml}
                placeholder="Add context, specifications, or acceptance criteria..."
                minHeightClass="min-h-[120px]"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Checklist Items
              </label>
              <div className="space-y-1.5 rounded-md border border-slate-200 bg-slate-50/70 p-2.5">
                {items.length > 0 && (
                  <ul className="space-y-1.5">
                    {items.map((item, idx) => (
                      <li key={item.key} className="flex items-center gap-1.5">
                        <span className="w-5 text-center font-mono text-xs tabular-nums text-slate-400">
                          {idx + 1}.
                        </span>
                        <input
                          type="text"
                          maxLength={500}
                          value={item.text}
                          onChange={(e) => updateItemText(item.key, e.target.value)}
                          className="min-w-0 flex-1 rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
                        />
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => moveItem(idx, -1)}
                          aria-label="Move item up"
                          className="flex h-7 w-7 items-center justify-center rounded border border-slate-200 bg-white text-slate-500 hover:text-slate-900 disabled:opacity-35"
                        >
                          <ArrowUp className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === items.length - 1}
                          onClick={() => moveItem(idx, 1)}
                          aria-label="Move item down"
                          className="flex h-7 w-7 items-center justify-center rounded border border-slate-200 bg-white text-slate-500 hover:text-slate-900 disabled:opacity-35"
                        >
                          <ArrowDown className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => removeItem(item.key)}
                          aria-label="Remove item"
                          className="flex h-7 w-7 items-center justify-center rounded text-red-600 hover:bg-red-50"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </li>
                    ))}
                  </ul>
                )}

                <div className="flex items-center gap-2 pt-0.5">
                  <input
                    type="text"
                    maxLength={500}
                    value={newItemText}
                    onChange={(e) => setNewItemText(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        appendDraftItem();
                      }
                    }}
                    placeholder="Add sub-task and press Enter..."
                    className="min-w-0 flex-1 rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={appendDraftItem}
                    className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 whitespace-nowrap shrink-0"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>Add</span>
                  </button>
                </div>
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                How to Test Steps
              </label>
              <textarea
                rows={3}
                value={testSteps}
                onChange={(e) => setTestSteps(e.target.value)}
                placeholder="QA verification steps, expected responses, and test conditions..."
                className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
              />
            </div>

            <div className="flex items-center justify-end gap-2.5 border-t border-slate-200 pt-4">
              <button
                type="button"
                disabled={saving}
                onClick={closeChecklistModal}
                className="rounded-md border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving || topics.length === 0}
                className="rounded-md bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                {saving ? 'Saving...' : isEdit ? 'Save Changes' : 'Create Checklist'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
