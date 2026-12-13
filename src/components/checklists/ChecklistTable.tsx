import { ArrowRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import type { ChecklistStatus, ChecklistSummary } from '../../types/plan';
import { StatusBadge } from './StatusBadge';

interface ChecklistTableProps {
  checklists: ChecklistSummary[];
  advancingId: string | null;
  onAdvance: (checklistId: string) => void;
}

const NEXT_ACTION_LABEL: Record<ChecklistStatus, string | null> = {
  Assigned: 'Solve',
  Solved: 'Test',
  Testing: 'Done',
  Done: null,
};

export function ChecklistTable({ checklists, advancingId, onAdvance }: ChecklistTableProps) {
  return (
    <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
      <table className="w-full min-w-[720px] table-fixed border-collapse text-left">
        <thead>
          <tr className="border-b border-slate-200 bg-slate-50/90 text-xs font-semibold text-slate-600">
            <th className="w-[40%] px-4 py-2.5">Task Name</th>
            <th className="w-[20%] px-3 py-2.5">Assignee</th>
            <th className="w-[10%] px-3 py-2.5">Items</th>
            <th className="w-[15%] px-3 py-2.5">Status</th>
            <th className="w-[15%] px-4 py-2.5 text-right">Action</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-200 text-sm">
          {checklists.map((item) => {
            const actionLabel = NEXT_ACTION_LABEL[item.status];
            const isBusy = advancingId === item.id;
            return (
              <tr key={item.id} className="h-11 transition-colors hover:bg-slate-50/80">
                <td className="px-4 py-2.5">
                  <Link
                    to={`/checklists/${item.id}`}
                    className="block truncate font-medium text-slate-900 transition-colors hover:text-blue-600"
                    title={item.title}
                  >
                    {item.title}
                  </Link>
                </td>
                <td className="px-3 py-2.5">
                  <span
                    className={`block truncate text-xs ${
                      item.assignee_name ? 'text-slate-700' : 'text-slate-400'
                    }`}
                  >
                    {item.assignee_name || 'Unassigned'}
                  </span>
                </td>
                <td className="px-3 py-2.5 font-mono text-xs tabular-nums text-slate-600">
                  {item.completed_items}/{item.total_items}
                </td>
                <td className="px-3 py-2.5">
                  <StatusBadge status={item.status} />
                </td>
                <td className="px-4 py-2.5 text-right">
                  {actionLabel ? (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => onAdvance(item.id)}
                      className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 transition-colors hover:border-blue-300 hover:bg-blue-50 hover:text-blue-700 disabled:opacity-50 whitespace-nowrap shrink-0"
                    >
                      <ArrowRight className="h-3 w-3" />
                      <span>{isBusy ? '...' : actionLabel}</span>
                    </button>
                  ) : (
                    <span className="text-xs text-slate-400">—</span>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
