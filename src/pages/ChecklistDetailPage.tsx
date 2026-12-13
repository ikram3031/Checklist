import { useCallback, useEffect, useRef, useState } from 'react';
import type { DragEvent, FormEvent } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Download,
  Paperclip,
  Pencil,
  Plus,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { StatusBadge } from '../components/checklists/StatusBadge';
import { ConfirmationDialog } from '../components/ui/ConfirmationDialog';
import { useWorkspace } from '../context/WorkspaceContext';
import { apiRequest, downloadAuthenticatedFile } from '../lib/api';
import { formatFileSize, formatRelativeTime } from '../lib/format';
import { sanitizeClientHtml } from '../lib/sanitizeClient';
import type {
  ChecklistAttachment,
  ChecklistComment,
  ChecklistDetail,
  ChecklistItem,
  ChecklistStatus,
} from '../types/plan';

const NEXT_STAGE_LABEL: Record<ChecklistStatus, string | null> = {
  Assigned: 'Solve',
  Solved: 'Test',
  Testing: 'Done',
  Done: null,
};

export function ChecklistDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { user, openEditChecklistModal, workspaceRefreshTick } = useWorkspace();

  const [checklist, setChecklist] = useState<ChecklistDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [advancing, setAdvancing] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [deletingChecklist, setDeletingChecklist] = useState(false);

  const [newItemText, setNewItemText] = useState('');
  const [addingItem, setAddingItem] = useState(false);

  const [uploading, setUploading] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [commentBody, setCommentBody] = useState('');
  const [postingComment, setPostingComment] = useState(false);

  const loadChecklist = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    setError('');
    try {
      const res = await apiRequest<{ checklist: ChecklistDetail }>(
        `/api/checklists/${encodeURIComponent(id)}`
      );
      setChecklist(res.checklist);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load checklist.');
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    void loadChecklist();
  }, [loadChecklist, workspaceRefreshTick]);

  const handleAdvanceStatus = async () => {
    if (!checklist || advancing) return;
    setAdvancing(true);
    try {
      const res = await apiRequest<{ checklist: ChecklistDetail }>(
        `/api/checklists/${checklist.id}/advance`,
        { method: 'POST' }
      );
      setChecklist(res.checklist);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to advance workflow.');
    } finally {
      setAdvancing(false);
    }
  };

  const handleDeleteChecklist = async () => {
    if (!checklist) return;
    setDeletingChecklist(true);
    try {
      await apiRequest(`/api/checklists/${checklist.id}`, { method: 'DELETE' });
      const topicId = checklist.topic_id;
      setConfirmDeleteOpen(false);
      navigate(`/topics/${topicId}`, { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to delete checklist.');
      setDeletingChecklist(false);
    }
  };

  const handleToggleItem = async (item: ChecklistItem) => {
    if (!checklist) return;
    const nextDone: 0 | 1 = item.is_done === 1 ? 0 : 1;
    setChecklist((prev) =>
      prev
        ? {
            ...prev,
            items: prev.items.map((it) => (it.id === item.id ? { ...it, is_done: nextDone } : it)),
          }
        : prev
    );

    try {
      await apiRequest(`/api/checklists/${checklist.id}/items/${item.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ is_done: nextDone === 1 }),
      });
    } catch {
      void loadChecklist();
    }
  };

  const handleAddItem = async (e: FormEvent) => {
    e.preventDefault();
    if (!checklist) return;
    const trimmed = newItemText.trim();
    if (!trimmed || addingItem) return;

    setAddingItem(true);
    try {
      const res = await apiRequest<{ item: ChecklistItem }>(
        `/api/checklists/${checklist.id}/items`,
        {
          method: 'POST',
          body: JSON.stringify({ text: trimmed }),
        }
      );
      setChecklist((prev) =>
        prev ? { ...prev, items: [...prev.items, res.item] } : prev
      );
      setNewItemText('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to add item.');
    } finally {
      setAddingItem(false);
    }
  };

  const handleDeleteItem = async (itemId: string) => {
    if (!checklist) return;
    setChecklist((prev) =>
      prev ? { ...prev, items: prev.items.filter((i) => i.id !== itemId) } : prev
    );
    try {
      await apiRequest(`/api/checklists/${checklist.id}/items/${itemId}`, {
        method: 'DELETE',
      });
    } catch {
      void loadChecklist();
    }
  };

  const uploadFiles = async (fileList: FileList | null) => {
    if (!checklist || !fileList || fileList.length === 0) return;
    const formData = new FormData();
    Array.from(fileList).forEach((f) => formData.append('files', f));

    setUploading(true);
    setError('');
    try {
      const res = await apiRequest<{ attachments: ChecklistAttachment[] }>(
        `/api/checklists/${checklist.id}/attachments`,
        {
          method: 'POST',
          body: formData,
        }
      );
      setChecklist((prev) =>
        prev
          ? { ...prev, attachments: [...res.attachments, ...prev.attachments] }
          : prev
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'File upload failed.');
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragOver(false);
    void uploadFiles(e.dataTransfer.files);
  };

  const handleDeleteAttachment = async (attachmentId: string) => {
    if (!checklist) return;
    setChecklist((prev) =>
      prev
        ? {
            ...prev,
            attachments: prev.attachments.filter((a) => a.id !== attachmentId),
          }
        : prev
    );
    try {
      await apiRequest(`/api/attachments/${attachmentId}`, { method: 'DELETE' });
    } catch {
      void loadChecklist();
    }
  };

  const handlePostComment = async (e: FormEvent) => {
    e.preventDefault();
    if (!checklist || postingComment) return;
    const trimmed = commentBody.trim();
    if (!trimmed) return;

    setPostingComment(true);
    try {
      const res = await apiRequest<{ comment: ChecklistComment }>(
        `/api/checklists/${checklist.id}/comments`,
        {
          method: 'POST',
          body: JSON.stringify({ body: trimmed }),
        }
      );
      setChecklist((prev) =>
        prev ? { ...prev, comments: [...prev.comments, res.comment] } : prev
      );
      setCommentBody('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to post comment.');
    } finally {
      setPostingComment(false);
    }
  };

  const handleDeleteComment = async (commentId: string) => {
    if (!checklist) return;
    setChecklist((prev) =>
      prev
        ? { ...prev, comments: prev.comments.filter((c) => c.id !== commentId) }
        : prev
    );
    try {
      await apiRequest(`/api/checklists/${checklist.id}/comments/${commentId}`, {
        method: 'DELETE',
      });
    } catch {
      void loadChecklist();
    }
  };

  if (loading && !checklist) {
    return (
      <div className="mx-auto max-w-4xl space-y-4">
        <div className="h-6 w-40 rounded bg-slate-200 animate-pulse" />
        <div className="h-24 rounded-lg bg-white border border-slate-200 animate-pulse" />
        <div className="h-48 rounded-lg bg-white border border-slate-200 animate-pulse" />
      </div>
    );
  }

  if (!checklist) {
    return (
      <div className="mx-auto max-w-4xl rounded-lg border border-red-200 bg-white p-6">
        <h1 className="font-display text-base font-semibold text-slate-900">
          Checklist Not Found
        </h1>
        <p className="mt-1 text-sm text-red-600">{error || 'This checklist may have been deleted.'}</p>
        <Link
          to="/"
          className="mt-4 inline-flex items-center gap-1.5 text-xs font-medium text-blue-600 hover:underline"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>Return to workspace</span>
        </Link>
      </div>
    );
  }

  const nextActionLabel = NEXT_STAGE_LABEL[checklist.status];
  const doneCount = checklist.items.filter((i) => i.is_done === 1).length;
  const totalCount = checklist.items.length;

  return (
    <div className="mx-auto max-w-4xl space-y-6 pb-8">
      <div className="space-y-3">
        <Link
          to={`/topics/${checklist.topic_id}`}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 transition-colors hover:text-blue-600"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>Back to {checklist.topic_name}</span>
        </Link>

        <div className="flex flex-col gap-4 rounded-lg border border-slate-200 bg-white p-5 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0 flex-1 space-y-2">
            <h1 className="font-display text-xl font-semibold tracking-tight text-slate-900 text-balance">
              {checklist.title}
            </h1>
            <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500">
              <StatusBadge status={checklist.status} />
              <span aria-hidden="true">·</span>
              <span>
                Assignee:{' '}
                <strong className="font-medium text-slate-800">
                  {checklist.assignee_name || 'Unassigned'}
                </strong>
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">
                Updated {formatRelativeTime(checklist.updated_at)}
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => openEditChecklistModal(checklist.id)}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0"
            >
              <Pencil className="h-3.5 w-3.5" />
              <span>Edit</span>
            </button>

            <button
              type="button"
              onClick={() => setConfirmDeleteOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-red-600 transition-colors hover:border-red-200 hover:bg-red-50 whitespace-nowrap shrink-0"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>Delete</span>
            </button>

            {nextActionLabel && (
              <button
                type="button"
                disabled={advancing}
                onClick={handleAdvanceStatus}
                className="inline-flex items-center gap-1.5 rounded-md bg-blue-600 px-3.5 py-1.5 text-xs font-medium text-white transition-colors hover:bg-blue-700 disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                <ArrowRight className="h-3.5 w-3.5" />
                <span>{advancing ? 'Updating...' : nextActionLabel}</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {error && (
        <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
          {error}
        </div>
      )}

      <section className="rounded-lg border border-slate-200 bg-white p-5 space-y-2.5">
        <h2 className="font-display text-sm font-semibold text-slate-900">Description</h2>
        {checklist.description_html ? (
          <div
            className="rich-prose"
            dangerouslySetInnerHTML={{
              __html: sanitizeClientHtml(checklist.description_html),
            }}
          />
        ) : (
          <p className="text-sm text-slate-400">No description provided.</p>
        )}
      </section>

      <section className="rounded-lg border border-slate-200 bg-white p-5 space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-sm font-semibold text-slate-900">
            Checklist Items
          </h2>
          <span className="font-mono text-xs tabular-nums text-slate-500">
            {doneCount}/{totalCount} completed
          </span>
        </div>

        {checklist.items.length > 0 ? (
          <ul className="divide-y divide-slate-100 border-t border-b border-slate-100">
            {checklist.items.map((item) => (
              <li
                key={item.id}
                className="group flex items-center justify-between gap-3 py-2.5"
              >
                <label className="flex min-w-0 flex-1 cursor-pointer items-start gap-2.5">
                  <input
                    type="checkbox"
                    checked={item.is_done === 1}
                    onChange={() => void handleToggleItem(item)}
                    className="mt-0.5 h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-600"
                  />
                  <span
                    className={`text-sm leading-snug ${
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
                  aria-label="Remove checklist item"
                  className="flex h-6 w-6 shrink-0 items-center justify-center rounded text-slate-400 opacity-0 transition-opacity hover:bg-red-50 hover:text-red-600 group-hover:opacity-100 focus:opacity-100"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-xs text-slate-500">
            No sub-items yet. Add one below to track granular progress.
          </p>
        )}

        <form onSubmit={handleAddItem} className="flex items-center gap-2 pt-1">
          <input
            type="text"
            maxLength={500}
            value={newItemText}
            onChange={(e) => setNewItemText(e.target.value)}
            placeholder="+ Add item..."
            className="min-w-0 flex-1 rounded-md border border-slate-200 bg-slate-50 px-3 py-1.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:bg-white focus:outline-none"
          />
          <button
            type="submit"
            disabled={addingItem || !newItemText.trim()}
            className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-45 whitespace-nowrap shrink-0"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Add</span>
          </button>
        </form>
      </section>

      <section className="rounded-lg border border-slate-200 bg-slate-100/70 p-5 space-y-2">
        <h2 className="font-display text-sm font-semibold text-slate-900">How to Test</h2>
        {checklist.test_steps ? (
          <pre className="whitespace-pre-wrap font-sans text-sm leading-relaxed text-slate-700">
            {checklist.test_steps}
          </pre>
        ) : (
          <p className="text-sm text-slate-500">
            No QA verification steps specified. Use Edit to add test instructions.
          </p>
        )}
      </section>

      <section className="rounded-lg border border-slate-200 bg-white p-5 space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-sm font-semibold text-slate-900">
            Attachments
          </h2>
          <span className="font-mono text-xs tabular-nums text-slate-500">
            {checklist.attachments.length} files
          </span>
        </div>

        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragOver(true);
          }}
          onDragLeave={() => setDragOver(false)}
          onDrop={handleDrop}
          className={`flex flex-col items-center justify-center rounded-md border border-dashed px-4 py-5 text-center transition-colors ${
            dragOver
              ? 'border-blue-500 bg-blue-50/60'
              : 'border-slate-300 bg-slate-50/60 hover:border-slate-400'
          }`}
        >
          <Upload className="h-4 w-4 text-slate-400" />
          <p className="mt-1.5 text-xs text-slate-600">
            Drag and drop files here, or{' '}
            <button
              type="button"
              disabled={uploading}
              onClick={() => fileInputRef.current?.click()}
              className="font-medium text-blue-600 hover:underline"
            >
              browse files
            </button>
          </p>
          <p className="mt-0.5 text-[11px] text-slate-400">Up to 10 MB per file</p>
          <input
            ref={fileInputRef}
            type="file"
            multiple
            className="hidden"
            onChange={(e) => void uploadFiles(e.target.files)}
          />
          {uploading && (
            <p className="mt-2 text-xs font-medium text-blue-600">Uploading files...</p>
          )}
        </div>

        {checklist.attachments.length > 0 && (
          <ul className="divide-y divide-slate-100 rounded-md border border-slate-200">
            {checklist.attachments.map((att) => (
              <li
                key={att.id}
                className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-sm"
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <Paperclip className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                  <span className="truncate font-medium text-slate-800">{att.file_name}</span>
                  <span className="font-mono text-xs tabular-nums text-slate-400 shrink-0">
                    {formatFileSize(att.file_size)}
                  </span>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => void downloadAuthenticatedFile(att.id, att.file_name)}
                    aria-label={`Download ${att.file_name}`}
                    className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    <Download className="h-3 w-3" />
                    <span>Download</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDeleteAttachment(att.id)}
                    aria-label={`Delete ${att.file_name}`}
                    className="flex h-7 w-7 items-center justify-center rounded text-red-600 hover:bg-red-50"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="rounded-lg border border-slate-200 bg-white p-5 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-sm font-semibold text-slate-900">Comments</h2>
          <span className="font-mono text-xs tabular-nums text-slate-500">
            {checklist.comments.length}
          </span>
        </div>

        {checklist.comments.length === 0 ? (
          <p className="text-xs text-slate-500">
            No comments yet. Post an update or QA note below.
          </p>
        ) : (
          <ul className="space-y-3">
            {checklist.comments.map((cmt) => (
              <li
                key={cmt.id}
                className="rounded-md border border-slate-200 bg-slate-50/50 px-3.5 py-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs">
                    <span className="font-semibold text-slate-900">{cmt.author_name}</span>
                    <span aria-hidden="true" className="text-slate-300">
                      ·
                    </span>
                    <span
                      className="font-mono tabular-nums text-slate-400"
                      title={new Date(cmt.created_at).toLocaleString()}
                    >
                      {formatRelativeTime(cmt.created_at)}
                    </span>
                  </div>
                  {cmt.author_id === user?.id && (
                    <button
                      type="button"
                      onClick={() => void handleDeleteComment(cmt.id)}
                      aria-label="Delete comment"
                      className="text-xs font-medium text-slate-400 hover:text-red-600"
                    >
                      Delete
                    </button>
                  )}
                </div>
                <p className="mt-1.5 whitespace-pre-wrap text-sm leading-relaxed text-slate-700">
                  {cmt.body}
                </p>
              </li>
            ))}
          </ul>
        )}

        <form onSubmit={handlePostComment} className="space-y-2 border-t border-slate-200 pt-3">
          <textarea
            rows={2}
            maxLength={4000}
            value={commentBody}
            onChange={(e) => setCommentBody(e.target.value)}
            placeholder="Write an update or QA observation..."
            className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
          />
          <div className="flex justify-end">
            <button
              type="submit"
              disabled={postingComment || !commentBody.trim()}
              className="rounded-md bg-blue-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-50"
            >
              {postingComment ? 'Posting...' : 'Post Comment'}
            </button>
          </div>
        </form>
      </section>

      <ConfirmationDialog
        open={confirmDeleteOpen}
        title="Delete Checklist"
        description={`Delete "${checklist.title}" along with all items, comments, and uploaded attachments? This cannot be undone.`}
        confirmLabel="Delete Checklist"
        isBusy={deletingChecklist}
        onCancel={() => setConfirmDeleteOpen(false)}
        onConfirm={handleDeleteChecklist}
      />
    </div>
  );
}
