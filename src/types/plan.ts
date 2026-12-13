export type ChecklistStatus = 'Assigned' | 'Solved' | 'Testing' | 'Done';

export interface UserPublic {
  id: string;
  username: string;
  display_name: string;
  created_at: string;
}

export interface Topic {
  id: string;
  name: string;
  created_at: string;
}

export interface ChecklistItem {
  id: string;
  checklist_id: string;
  text: string;
  is_done: 0 | 1;
  sort_order: number;
}

export interface ChecklistAttachment {
  id: string;
  checklist_id: string;
  file_name: string;
  file_size: number;
  mime_type: string;
  storage_key_or_url: string;
  uploaded_at: string;
}

export interface ChecklistComment {
  id: string;
  checklist_id: string;
  author_id: string;
  author_name: string;
  body: string;
  created_at: string;
}

export interface ChecklistSummary {
  id: string;
  topic_id: string;
  title: string;
  assignee_id: string | null;
  assignee_name: string | null;
  status: ChecklistStatus;
  completed_items: number;
  total_items: number;
  created_at: string;
  updated_at: string;
}

export interface ChecklistDetail {
  id: string;
  topic_id: string;
  topic_name: string;
  title: string;
  description_html: string;
  test_steps: string;
  assignee_id: string | null;
  assignee_name: string | null;
  status: ChecklistStatus;
  created_at: string;
  updated_at: string;
  items: ChecklistItem[];
  attachments: ChecklistAttachment[];
  comments: ChecklistComment[];
}

export interface PersonalNote {
  id: string;
  user_id: string;
  title: string;
  content_html: string;
  updated_at: string;
}

export interface PersonalListItem {
  id: string;
  list_id: string;
  text: string;
  is_done: 0 | 1;
}

export interface PersonalList {
  id: string;
  user_id: string;
  title: string;
  created_at: string;
  items: PersonalListItem[];
}

export interface AuthStatusResponse {
  authenticated: boolean;
  user: UserPublic | null;
  needsClaim: boolean;
  unclaimedAccounts: Array<{ username: string; display_name: string }>;
  hasPasscodeOverride: boolean;
}

export interface WorkspaceBootstrap {
  user: UserPublic;
  users: UserPublic[];
  topics: Topic[];
  personalNotes: PersonalNote[];
  personalLists: Array<{ id: string; title: string; created_at: string; item_count: number; done_count: number }>;
}
