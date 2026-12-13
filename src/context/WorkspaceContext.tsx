import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { apiRequest, setAuthToken } from '../lib/api';
import type {
  AuthStatusResponse,
  PersonalNote,
  Topic,
  UserPublic,
  WorkspaceBootstrap,
} from '../types/plan';

interface PersonalListSummary {
  id: string;
  title: string;
  created_at: string;
  item_count: number;
  done_count: number;
}

interface WorkspaceContextValue {
  authLoading: boolean;
  authStatus: AuthStatusResponse | null;
  user: UserPublic | null;
  users: UserPublic[];
  topics: Topic[];
  personalNotes: PersonalNote[];
  personalLists: PersonalListSummary[];
  leftDrawerOpen: boolean;
  rightDrawerOpen: boolean;
  setLeftDrawerOpen: (open: boolean) => void;
  setRightDrawerOpen: (open: boolean) => void;
  checklistModalState: {
    open: boolean;
    defaultTopicId?: string;
    checklistIdToEdit?: string;
  };
  openNewChecklistModal: (defaultTopicId?: string) => void;
  openEditChecklistModal: (checklistId: string) => void;
  closeChecklistModal: () => void;
  workspaceRefreshTick: number;
  notifyChecklistMutated: () => void;
  refreshWorkspace: () => Promise<void>;
  refreshAuthStatus: () => Promise<void>;
  completeAuth: (user: UserPublic, token: string) => Promise<void>;
  logout: () => Promise<void>;
}

const WorkspaceContext = createContext<WorkspaceContextValue | null>(null);

export function WorkspaceProvider({ children }: { children: ReactNode }) {
  const [authLoading, setAuthLoading] = useState(true);
  const [authStatus, setAuthStatus] = useState<AuthStatusResponse | null>(null);
  const [user, setUser] = useState<UserPublic | null>(null);
  const [users, setUsers] = useState<UserPublic[]>([]);
  const [topics, setTopics] = useState<Topic[]>([]);
  const [personalNotes, setPersonalNotes] = useState<PersonalNote[]>([]);
  const [personalLists, setPersonalLists] = useState<PersonalListSummary[]>([]);

  const [leftDrawerOpen, setLeftDrawerOpen] = useState(false);
  const [rightDrawerOpen, setRightDrawerOpen] = useState(false);
  const [workspaceRefreshTick, setWorkspaceRefreshTick] = useState(0);
  const [checklistModalState, setChecklistModalState] = useState<{
    open: boolean;
    defaultTopicId?: string;
    checklistIdToEdit?: string;
  }>({ open: false });

  const refreshWorkspace = useCallback(async () => {
    try {
      const data = await apiRequest<WorkspaceBootstrap>('/api/workspace');
      setUser(data.user);
      setUsers(data.users);
      setTopics(data.topics);
      setPersonalNotes(data.personalNotes);
      setPersonalLists(data.personalLists);
    } catch {
      setUser(null);
    }
  }, []);

  const refreshAuthStatus = useCallback(async () => {
    setAuthLoading(true);
    try {
      const status = await apiRequest<AuthStatusResponse>('/api/auth/status');
      setAuthStatus(status);
      if (status.authenticated && status.user) {
        setUser(status.user);
        await refreshWorkspace();
      } else {
        setUser(null);
      }
    } catch {
      setUser(null);
    } finally {
      setAuthLoading(false);
    }
  }, [refreshWorkspace]);

  useEffect(() => {
    void refreshAuthStatus();
  }, [refreshAuthStatus]);

  const completeAuth = useCallback(
    async (authedUser: UserPublic, token: string) => {
      setAuthToken(token);
      setUser(authedUser);
      await refreshWorkspace();
      const status = await apiRequest<AuthStatusResponse>('/api/auth/status');
      setAuthStatus(status);
    },
    [refreshWorkspace]
  );

  const logout = useCallback(async () => {
    try {
      await apiRequest('/api/auth/logout', { method: 'POST' });
    } finally {
      setAuthToken(null);
      setUser(null);
      setTopics([]);
      setPersonalNotes([]);
      setPersonalLists([]);
      setLeftDrawerOpen(false);
      setRightDrawerOpen(false);
      const status = await apiRequest<AuthStatusResponse>('/api/auth/status').catch(() => null);
      if (status) setAuthStatus(status);
    }
  }, []);

  const openNewChecklistModal = useCallback((defaultTopicId?: string) => {
    setChecklistModalState({ open: true, defaultTopicId });
  }, []);

  const openEditChecklistModal = useCallback((checklistId: string) => {
    setChecklistModalState({ open: true, checklistIdToEdit: checklistId });
  }, []);

  const closeChecklistModal = useCallback(() => {
    setChecklistModalState({ open: false });
  }, []);

  const notifyChecklistMutated = useCallback(() => {
    setWorkspaceRefreshTick((t) => t + 1);
  }, []);

  return (
    <WorkspaceContext.Provider
      value={{
        authLoading,
        authStatus,
        user,
        users,
        topics,
        personalNotes,
        personalLists,
        leftDrawerOpen,
        rightDrawerOpen,
        setLeftDrawerOpen,
        setRightDrawerOpen,
        checklistModalState,
        openNewChecklistModal,
        openEditChecklistModal,
        closeChecklistModal,
        workspaceRefreshTick,
        notifyChecklistMutated,
        refreshWorkspace,
        refreshAuthStatus,
        completeAuth,
        logout,
      }}
    >
      {children}
    </WorkspaceContext.Provider>
  );
}

export function useWorkspace(): WorkspaceContextValue {
  const ctx = useContext(WorkspaceContext);
  if (!ctx) {
    throw new Error('useWorkspace must be used inside WorkspaceProvider');
  }
  return ctx;
}
