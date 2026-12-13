import { useEffect } from 'react';
import { FolderPlus } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useWorkspace } from '../context/WorkspaceContext';

export function WorkspaceIndexPage() {
  const { topics, setLeftDrawerOpen } = useWorkspace();
  const navigate = useNavigate();

  useEffect(() => {
    if (topics.length > 0) {
      navigate(`/topics/${topics[0].id}`, { replace: true });
    }
  }, [topics, navigate]);

  if (topics.length > 0) {
    return null;
  }

  return (
    <div className="mx-auto max-w-lg rounded-lg border border-slate-200 bg-white px-6 py-12 text-center">
      <FolderPlus className="mx-auto h-8 w-8 text-slate-400" />
      <h1 className="mt-3 font-display text-base font-semibold text-slate-900">
        Create your first Topic or Client
      </h1>
      <p className="mt-1 text-xs text-slate-500">
        Open the left navigation drawer to add a client workspace or project topic.
      </p>
      <button
        type="button"
        onClick={() => setLeftDrawerOpen(true)}
        className="mt-4 rounded-md bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-700"
      >
        Open Topics Drawer
      </button>
    </div>
  );
}
