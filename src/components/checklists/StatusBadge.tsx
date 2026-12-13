import type { ChecklistStatus } from '../../types/plan';

interface StatusBadgeProps {
  status: ChecklistStatus;
}

const STATUS_STYLES: Record<ChecklistStatus, string> = {
  Assigned: 'bg-slate-100 text-slate-700 border-slate-300',
  Solved: 'bg-blue-50 text-blue-700 border-blue-200',
  Testing: 'bg-amber-50 text-amber-800 border-amber-200',
  Done: 'bg-emerald-50 text-emerald-700 border-emerald-200',
};

export function StatusBadge({ status }: StatusBadgeProps) {
  return (
    <span
      className={`inline-flex items-center rounded border px-2 py-0.5 text-xs font-medium whitespace-nowrap shrink-0 ${STATUS_STYLES[status]}`}
    >
      {status}
    </span>
  );
}
