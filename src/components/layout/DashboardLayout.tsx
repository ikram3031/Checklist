import { Outlet } from 'react-router-dom';
import { ChecklistModal } from '../checklists/ChecklistModal';
import { LeftDrawer } from './LeftDrawer';
import { RightDrawer } from './RightDrawer';
import { TopHeader } from './TopHeader';

export function DashboardLayout() {
  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      <TopHeader />
      <LeftDrawer />
      <RightDrawer />
      <main className="mx-auto w-full max-w-[1280px] flex-1 px-4 py-6 sm:px-6 lg:px-8">
        <Outlet />
      </main>
      <ChecklistModal />
    </div>
  );
}
