import { Menu, PanelRight, Plus } from 'lucide-react';
import { Link, useMatch } from 'react-router-dom';
import { useWorkspace } from '../../context/WorkspaceContext';

export function TopHeader() {
  const { setLeftDrawerOpen, setRightDrawerOpen, openNewChecklistModal } = useWorkspace();
  const topicMatch = useMatch('/topics/:id');
  const activeTopicId = topicMatch?.params?.id;

  return (
    <header className="sticky top-0 z-30 flex h-12 w-full items-center justify-between border-b border-slate-200 bg-white px-4 sm:px-6">
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={() => setLeftDrawerOpen(true)}
          aria-label="Open topics navigation drawer"
          className="flex h-8 w-8 items-center justify-center rounded-md bg-blue-50 text-blue-600 transition-colors hover:bg-blue-100 focus-visible:outline-2 focus-visible:outline-blue-600 shrink-0"
        >
          <Menu className="h-4 w-4" />
        </button>
        <Link
          to="/"
          className="font-display text-base font-semibold tracking-tight text-slate-900 hover:text-blue-600 transition-colors whitespace-nowrap shrink-0"
        >
          Plan Manager
        </Link>
      </div>

      <div className="flex items-center gap-2.5 shrink-0">
        <button
          type="button"
          onClick={() => openNewChecklistModal(activeTopicId)}
          className="inline-flex items-center gap-1.5 rounded-md bg-blue-600 px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-blue-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 whitespace-nowrap shrink-0"
        >
          <Plus className="h-3.5 w-3.5" />
          <span>New Checklist</span>
        </button>

        <button
          type="button"
          onClick={() => setRightDrawerOpen(true)}
          aria-label="Open personal workspace drawer"
          className="flex h-8 w-8 items-center justify-center rounded-md bg-blue-50 text-blue-600 transition-colors hover:bg-blue-100 focus-visible:outline-2 focus-visible:outline-blue-600 shrink-0"
        >
          <PanelRight className="h-4 w-4" />
        </button>
      </div>
    </header>
  );
}
