import { useCallback, useEffect, useMemo, useState } from 'react';
import { Plus, Search } from 'lucide-react';
import { useParams } from 'react-router-dom';
import { ChecklistTable } from '../components/checklists/ChecklistTable';
import { useWorkspace } from '../context/WorkspaceContext';
import { apiRequest } from '../lib/api';
import type { ChecklistStatus, ChecklistSummary, Topic } from '../types/plan';

type FilterTab = 'All' | ChecklistStatus;

const FILTER_TABS: FilterTab[] = ['All', 'Assigned', 'Solved', 'Testing', 'Done'];

export function TopicBoardPage() {
  const { id } = useParams<{ id: string }>();
  const { openNewChecklistModal, workspaceRefreshTick } = useWorkspace();

  const [topic, setTopic] = useState<Topic | null>(null);
  const [checklists, setChecklists] = useState<ChecklistSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [activeTab, setActiveTab] = useState<FilterTab>('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [advancingId, setAdvancingId] = useState<string | null>(null);

  const loadTopicBoard = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    setError('');
    try {
      const data = await apiRequest<{ topic: Topic; checklists: ChecklistSummary[] }>(
        `/api/topics/${encodeURIComponent(id)}/checklists`
      );
      setTopic(data.topic);
      setChecklists(data.checklists);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load topic checklists.');
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    void loadTopicBoard();
  }, [loadTopicBoard, workspaceRefreshTick]);

  const counts = useMemo(() => {
    const map: Record<FilterTab, number> = {
      All: checklists.length,
      Assigned: 0,
      Solved: 0,
      Testing: 0,
      Done: 0,
    };
    for (const item of checklists) {
      map[item.status] += 1;
    }
    return map;
  }, [checklists]);

  const filteredChecklists = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return checklists.filter((item) => {
      if (activeTab !== 'All' && item.status !== activeTab) {
        return false;
      }
      if (!q) return true;
      const titleMatch = item.title.toLowerCase().includes(q);
      const assigneeMatch = (item.assignee_name || 'unassigned').toLowerCase().includes(q);
      return titleMatch || assigneeMatch;
    });
  }, [checklists, activeTab, searchQuery]);

  const handleAdvance = async (checklistId: string) => {
    setAdvancingId(checklistId);
    try {
      const res = await apiRequest<{ checklist: { id: string; status: ChecklistStatus } }>(
        `/api/checklists/${checklistId}/advance`,
        { method: 'POST' }
      );
      setChecklists((prev) =>
        prev.map((c) => (c.id === checklistId ? { ...c, status: res.checklist.status } : c))
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to advance workflow stage.');
    } finally {
      setAdvancingId(null);
    }
  };

  if (loading && !topic) {
    return (
      <div className="space-y-4">
        <div className="h-8 w-56 rounded bg-slate-200 animate-pulse" />
        <div className="h-10 w-full rounded bg-slate-200 animate-pulse" />
        <div className="space-y-2 rounded-lg border border-slate-200 bg-white p-4">
          <div className="h-9 rounded bg-slate-100 animate-pulse" />
          <div className="h-9 rounded bg-slate-100 animate-pulse" />
          <div className="h-9 rounded bg-slate-100 animate-pulse" />
        </div>
      </div>
    );
  }

  if (error && !topic) {
    return (
      <div className="rounded-lg border border-red-200 bg-white p-6">
        <h1 className="font-display text-base font-semibold text-slate-900">Topic Unavailable</h1>
        <p className="mt-1 text-sm text-red-600">{error}</p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-xl font-semibold tracking-tight text-slate-900">
            {topic?.name}
          </h1>
          <p className="mt-0.5 text-xs text-slate-500 font-mono tabular-nums">
            {counts.All} {counts.All === 1 ? 'checklist' : 'checklists'} total
          </p>
        </div>

        <button
          type="button"
          onClick={() => openNewChecklistModal(id)}
          className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:border-blue-300 hover:text-blue-700 whitespace-nowrap shrink-0"
        >
          <Plus className="h-3.5 w-3.5" />
          <span>Add to {topic?.name}</span>
        </button>
      </div>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div
          role="tablist"
          aria-label="Filter checklists by workflow stage"
          className="inline-flex flex-wrap items-center gap-1 rounded-lg border border-slate-200 bg-slate-100 p-1"
        >
          {FILTER_TABS.map((tab) => {
            const active = activeTab === tab;
            return (
              <button
                key={tab}
                role="tab"
                aria-selected={active}
                type="button"
                onClick={() => setActiveTab(tab)}
                className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <span>{tab}</span>{' '}
                <span className="font-mono tabular-nums text-slate-400">({counts[tab]})</span>
              </button>
            );
          })}
        </div>

        <div className="relative w-full sm:w-64">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Filter title or assignee..."
            className="w-full rounded-md border border-slate-200 bg-white py-1.5 pl-8 pr-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
          />
        </div>
      </div>

      {error && (
        <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
          {error}
        </div>
      )}

      {filteredChecklists.length > 0 ? (
        <ChecklistTable
          checklists={filteredChecklists}
          advancingId={advancingId}
          onAdvance={handleAdvance}
        />
      ) : (
        <div className="rounded-lg border border-slate-200 bg-white px-6 py-12 text-center">
          <h2 className="font-display text-sm font-semibold text-slate-900">
            {checklists.length === 0
              ? `No checklists in ${topic?.name ?? 'this topic'} yet`
              : 'No matching checklists'}
          </h2>
          <p className="mt-1 text-xs text-slate-500">
            {checklists.length === 0
              ? 'Create a checklist to start tracking implementation and QA verification.'
              : 'Try adjusting your status tab or search filter.'}
          </p>
          <div className="mt-4">
            {checklists.length === 0 ? (
              <button
                type="button"
                onClick={() => openNewChecklistModal(id)}
                className="inline-flex items-center gap-1.5 rounded-md bg-blue-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-blue-700"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Create First Checklist</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setActiveTab('All');
                  setSearchQuery('');
                }}
                className="rounded-md border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                Reset Filters
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
