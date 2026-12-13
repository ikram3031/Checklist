import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type {
  ChecklistAttachment,
  ChecklistComment,
  ChecklistDetail,
  ChecklistItem,
  ChecklistStatus,
  ChecklistSummary,
  PersonalList,
  PersonalListItem,
  PersonalNote,
  Topic,
  UserPublic,
} from '../src/types/plan.ts';
import { getD1 } from './d1.ts';

export interface DbUser extends UserPublic {
  password_hash: string | null;
}

export interface PersonalListSummaryRow {
  id: string;
  title: string;
  created_at: string;
  item_count: number;
  done_count: number;
}

const DATA_DIR = path.resolve(process.cwd(), '.data');
const UPLOAD_DIR = path.resolve(DATA_DIR, 'uploads');

export function getUploadDir(): string {
  fs.mkdirSync(UPLOAD_DIR, { recursive: true });
  return UPLOAD_DIR;
}

export function resolveSafeUploadPath(storageKey: string): string | null {
  const baseDir = getUploadDir();
  const safeName = path.basename(storageKey);
  if (!safeName || safeName !== storageKey) {
    return null;
  }
  const resolved = path.resolve(baseDir, safeName);
  if (!resolved.startsWith(baseDir + path.sep)) {
    return null;
  }
  return resolved;
}

export function newId(prefix: string): string {
  return `${prefix}_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`;
}

export function toPublicUser(user: DbUser): UserPublic {
  return {
    id: user.id,
    username: user.username,
    display_name: user.display_name,
    created_at: user.created_at,
  };
}

const SCHEMA_STATEMENTS: string[] = [
  `CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    username TEXT NOT NULL UNIQUE,
    password_hash TEXT,
    display_name TEXT NOT NULL,
    created_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS topics (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    created_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS checklists (
    id TEXT PRIMARY KEY,
    topic_id TEXT NOT NULL,
    title TEXT NOT NULL,
    description_html TEXT NOT NULL DEFAULT '',
    test_steps TEXT NOT NULL DEFAULT '',
    assignee_id TEXT,
    status TEXT NOT NULL DEFAULT 'Assigned' CHECK (status IN ('Assigned', 'Solved', 'Testing', 'Done')),
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    FOREIGN KEY (topic_id) REFERENCES topics(id) ON DELETE CASCADE,
    FOREIGN KEY (assignee_id) REFERENCES users(id) ON DELETE SET NULL
  )`,
  `CREATE TABLE IF NOT EXISTS checklist_items (
    id TEXT PRIMARY KEY,
    checklist_id TEXT NOT NULL,
    text TEXT NOT NULL,
    is_done INTEGER NOT NULL DEFAULT 0 CHECK (is_done IN (0, 1)),
    sort_order INTEGER NOT NULL DEFAULT 0,
    FOREIGN KEY (checklist_id) REFERENCES checklists(id) ON DELETE CASCADE
  )`,
  `CREATE TABLE IF NOT EXISTS checklist_attachments (
    id TEXT PRIMARY KEY,
    checklist_id TEXT NOT NULL,
    file_name TEXT NOT NULL,
    file_size INTEGER NOT NULL,
    mime_type TEXT NOT NULL,
    storage_key_or_url TEXT NOT NULL,
    uploaded_at TEXT NOT NULL,
    FOREIGN KEY (checklist_id) REFERENCES checklists(id) ON DELETE CASCADE
  )`,
  `CREATE TABLE IF NOT EXISTS checklist_comments (
    id TEXT PRIMARY KEY,
    checklist_id TEXT NOT NULL,
    author_id TEXT NOT NULL,
    body TEXT NOT NULL,
    created_at TEXT NOT NULL,
    FOREIGN KEY (checklist_id) REFERENCES checklists(id) ON DELETE CASCADE,
    FOREIGN KEY (author_id) REFERENCES users(id) ON DELETE CASCADE
  )`,
  `CREATE TABLE IF NOT EXISTS personal_notes (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    title TEXT NOT NULL,
    content_html TEXT NOT NULL DEFAULT '',
    updated_at TEXT NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  )`,
  `CREATE TABLE IF NOT EXISTS personal_lists (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    title TEXT NOT NULL,
    created_at TEXT NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  )`,
  `CREATE TABLE IF NOT EXISTS personal_list_items (
    id TEXT PRIMARY KEY,
    list_id TEXT NOT NULL,
    text TEXT NOT NULL,
    is_done INTEGER NOT NULL DEFAULT 0 CHECK (is_done IN (0, 1)),
    FOREIGN KEY (list_id) REFERENCES personal_lists(id) ON DELETE CASCADE
  )`,
  `CREATE INDEX IF NOT EXISTS idx_checklists_topic ON checklists(topic_id, updated_at DESC)`,
  `CREATE INDEX IF NOT EXISTS idx_checklist_items_checklist ON checklist_items(checklist_id, sort_order ASC)`,
  `CREATE INDEX IF NOT EXISTS idx_checklist_attachments_checklist ON checklist_attachments(checklist_id, uploaded_at DESC)`,
  `CREATE INDEX IF NOT EXISTS idx_checklist_comments_checklist ON checklist_comments(checklist_id, created_at ASC)`,
  `CREATE INDEX IF NOT EXISTS idx_personal_notes_user ON personal_notes(user_id, updated_at DESC)`,
  `CREATE INDEX IF NOT EXISTS idx_personal_lists_user ON personal_lists(user_id, created_at DESC)`,
  `CREATE INDEX IF NOT EXISTS idx_personal_list_items_list ON personal_list_items(list_id)`,
];

function minutesAgo(mins: number): string {
  return new Date(Date.now() - mins * 60 * 1000).toISOString();
}

function hoursAgo(hrs: number): string {
  return new Date(Date.now() - hrs * 60 * 60 * 1000).toISOString();
}

function daysAgo(days: number): string {
  return new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();
}

export async function initDatabase(): Promise<void> {
  getUploadDir();
  const d1 = getD1();

  for (const ddl of SCHEMA_STATEMENTS) {
    await d1.execute(ddl);
  }

  const existing = await d1.queryOne<{ count: number }>('SELECT COUNT(*) AS count FROM users');
  if (existing && Number(existing.count) > 0) {
    return;
  }

  const seedUsers = [
    { id: 'usr_maya', username: 'maya.lin', display_name: 'Maya Lin', created_at: daysAgo(45) },
    { id: 'usr_jordan', username: 'jordan.vance', display_name: 'Jordan Vance', created_at: daysAgo(44) },
    { id: 'usr_priya', username: 'priya.nair', display_name: 'Priya Nair', created_at: daysAgo(40) },
    { id: 'usr_sam', username: 'sam.chen', display_name: 'Sam Chen', created_at: daysAgo(35) },
  ];

  for (const u of seedUsers) {
    await d1.execute(
      `INSERT OR IGNORE INTO users (id, username, password_hash, display_name, created_at)
       VALUES (?, ?, NULL, ?, ?)`,
      [u.id, u.username, u.display_name, u.created_at]
    );
  }

  const seedTopics = [
    { id: 'top_apex', name: 'Apex Logistics', created_at: daysAgo(28) },
    { id: 'top_northstar', name: 'Northstar Portal', created_at: daysAgo(21) },
    { id: 'top_internal', name: 'Internal Ops', created_at: daysAgo(14) },
  ];

  for (const t of seedTopics) {
    await d1.execute(
      `INSERT OR IGNORE INTO topics (id, name, created_at) VALUES (?, ?, ?)`,
      [t.id, t.name, t.created_at]
    );
  }

  const seedChecklists: Array<{
    id: string;
    topic_id: string;
    title: string;
    description_html: string;
    test_steps: string;
    assignee_id: string | null;
    status: ChecklistStatus;
    created_at: string;
    updated_at: string;
  }> = [
    {
      id: 'chk_101',
      topic_id: 'top_apex',
      title: 'Configure webhook signature verification for carrier dispatch events',
      description_html:
        '<p>Validate incoming <code>X-Carrier-Signature</code> HMAC-SHA256 headers before enqueueing shipment updates.</p><ul><li>Use constant-time digest comparison against the stored webhook secret</li><li>Reject payloads older than <strong>300 seconds</strong> to prevent replay attacks</li></ul>',
      test_steps:
        '1. Send POST /webhooks/dispatch with a valid signed payload and verify HTTP 202.\n2. Mutate one byte in body and confirm HTTP 401.\n3. Replay a timestamp older than 5 minutes and confirm rejection.',
      assignee_id: 'usr_maya',
      status: 'Testing',
      created_at: daysAgo(3),
      updated_at: hoursAgo(4),
    },
    {
      id: 'chk_102',
      topic_id: 'top_apex',
      title: 'Migrate customs manifest CSV export to streaming writer',
      description_html:
        '<p>Large client manifests exceed memory limits during Friday batch generation. Stream rows directly to response with UTF-8 BOM support for Excel.</p>',
      test_steps:
        '1. Export a 25,000-row manifest for Apex Logistics.\n2. Confirm peak heap remains under 128 MB.\n3. Open generated CSV in Excel and verify column alignment.',
      assignee_id: 'usr_jordan',
      status: 'Solved',
      created_at: daysAgo(4),
      updated_at: hoursAgo(9),
    },
    {
      id: 'chk_103',
      topic_id: 'top_apex',
      title: 'Add warehouse cutoff timezone override per regional hub',
      description_html:
        '<p>Each distribution hub requires an explicit IANA timezone (e.g., <code>America/Chicago</code>) so same-day dispatch cutoffs calculate accurately.</p>',
      test_steps:
        '1. Set Hub-04 to America/Chicago.\n2. Submit an order at 16:45 CT and confirm next-day routing applies.',
      assignee_id: 'usr_priya',
      status: 'Assigned',
      created_at: daysAgo(2),
      updated_at: hoursAgo(18),
    },
    {
      id: 'chk_104',
      topic_id: 'top_apex',
      title: 'Audit SFTP key rotation and disable legacy RSA-1024 cipher',
      description_html:
        '<p>Enforce Ed25519 host keys across all Apex carrier ingestion endpoints and archive deprecated RSA fingerprints.</p>',
      test_steps:
        '1. Connect with Ed25519 key and verify upload succeeds.\n2. Attempt handshake with RSA-1024 client and verify refusal.',
      assignee_id: 'usr_sam',
      status: 'Done',
      created_at: daysAgo(7),
      updated_at: daysAgo(1),
    },
    {
      id: 'chk_201',
      topic_id: 'top_northstar',
      title: 'Enforce idempotency keys on invoice settlement retries',
      description_html:
        '<p>Prevent duplicate ledger entries when gateway callbacks arrive concurrently during retry windows.</p><ol><li>Require <code>Idempotency-Key</code> UUID header</li><li>Cache settled response for 24 hours</li></ol>',
      test_steps:
        '1. Fire two parallel POST /settlements requests with identical Idempotency-Key.\n2. Verify only one ledger row is inserted and both callers receive HTTP 200.',
      assignee_id: 'usr_maya',
      status: 'Assigned',
      created_at: daysAgo(2),
      updated_at: hoursAgo(6),
    },
    {
      id: 'chk_202',
      topic_id: 'top_northstar',
      title: 'Resolve session timeout banner flicker on multi-tab dashboard',
      description_html:
        '<p>Synchronize token refresh state via <code>BroadcastChannel</code> so active secondary tabs do not trigger false logout prompts.</p>',
      test_steps:
        '1. Open two tabs on /topics.\n2. Let idle timer reach 55m in Tab A while working in Tab B.\n3. Verify Tab B extends session for both tabs.',
      assignee_id: 'usr_jordan',
      status: 'Testing',
      created_at: daysAgo(5),
      updated_at: hoursAgo(2),
    },
    {
      id: 'chk_301',
      topic_id: 'top_internal',
      title: 'Automate nightly D1 snapshot verification restore drill',
      description_html:
        '<p>Verify backup integrity by restoring the latest snapshot into an ephemeral verification database and running row-count sanity checks.</p>',
      test_steps:
        '1. Trigger restore verification script manually.\n2. Confirm checksum match and table count validation pass.',
      assignee_id: null,
      status: 'Assigned',
      created_at: daysAgo(1),
      updated_at: hoursAgo(3),
    },
  ];

  for (const c of seedChecklists) {
    await d1.execute(
      `INSERT OR IGNORE INTO checklists
       (id, topic_id, title, description_html, test_steps, assignee_id, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        c.id,
        c.topic_id,
        c.title,
        c.description_html,
        c.test_steps,
        c.assignee_id,
        c.status,
        c.created_at,
        c.updated_at,
      ]
    );
  }

  const seedItems: Array<[string, string, string, number, number]> = [
    ['itm_1', 'chk_101', 'Implement raw body buffer middleware before JSON parsing', 1, 0],
    ['itm_2', 'chk_101', 'Add 300-second replay timestamp tolerance check', 1, 1],
    ['itm_3', 'chk_101', 'Run staging webhook replay test suite with QA', 0, 2],
    ['itm_4', 'chk_102', 'Replace array join export with TransformStream chunking', 1, 0],
    ['itm_5', 'chk_102', 'Prepend UTF-8 BOM bytes for Windows Excel compatibility', 1, 1],
    ['itm_6', 'chk_103', 'Add timezone column to hubs configuration', 1, 0],
    ['itm_7', 'chk_103', 'Update cutoff evaluator to convert UTC to hub local time', 0, 1],
    ['itm_8', 'chk_104', 'Provision Ed25519 host keys in production', 1, 0],
    ['itm_9', 'chk_104', 'Confirm carrier partner switched over without errors', 1, 1],
    ['itm_10', 'chk_201', 'Create unique constraint on idempotency_key + merchant_id', 0, 0],
    ['itm_11', 'chk_201', 'Return cached response payload on duplicate retry', 0, 1],
    ['itm_12', 'chk_202', 'Broadcast heartbeat across tabs on API activity', 1, 0],
    ['itm_13', 'chk_202', 'Verify Safari private mode fallback', 0, 1],
  ];

  for (const [id, checklistId, text, isDone, sortOrder] of seedItems) {
    await d1.execute(
      `INSERT OR IGNORE INTO checklist_items (id, checklist_id, text, is_done, sort_order)
       VALUES (?, ?, ?, ?, ?)`,
      [id, checklistId, text, isDone, sortOrder]
    );
  }

  const seedComments: Array<[string, string, string, string, string]> = [
    [
      'cmt_1',
      'chk_101',
      'usr_maya',
      'Deployed signature middleware to staging. Ready for QA replay verification.',
      hoursAgo(4),
    ],
    [
      'cmt_2',
      'chk_101',
      'usr_priya',
      'Picking this up for test pass now; checking clock skew edge cases.',
      minutesAgo(42),
    ],
    [
      'cmt_3',
      'chk_102',
      'usr_jordan',
      'Streaming writer tested locally with 30k synthetic rows — memory stayed flat at 48 MB.',
      hoursAgo(9),
    ],
  ];

  for (const [id, checklistId, authorId, body, createdAt] of seedComments) {
    await d1.execute(
      `INSERT OR IGNORE INTO checklist_comments (id, checklist_id, author_id, body, created_at)
       VALUES (?, ?, ?, ?, ?)`,
      [id, checklistId, authorId, body, createdAt]
    );
  }

  for (const u of seedUsers) {
    const slug = u.id.replace('usr_', '');
    const noteId = `note_${slug}_1`;
    await d1.execute(
      `INSERT OR IGNORE INTO personal_notes (id, user_id, title, content_html, updated_at)
       VALUES (?, ?, ?, ?, ?)`,
      [
        noteId,
        u.id,
        'Weekly Focus & Review Notes',
        '<p>Keep track of private triage items, staging verification links, and architecture notes before team standup.</p><ul><li>Confirm Q4 release checklist items move cleanly from <strong>Solved</strong> to <strong>Testing</strong></li><li>Document edge-case reproduction steps in <code>How to Test</code></li></ul>',
        hoursAgo(5),
      ]
    );

    const listId = `plist_${slug}_1`;
    await d1.execute(
      `INSERT OR IGNORE INTO personal_lists (id, user_id, title, created_at)
       VALUES (?, ?, ?, ?)`,
      [listId, u.id, 'Today’s Quick Todos', daysAgo(1)]
    );

    const listItems: Array<[string, string, number]> = [
      [`pli_${slug}_1`, 'Review assigned Apex Logistics checklists', 1],
      [`pli_${slug}_2`, 'Prepare staging test fixtures for webhook replay', 0],
      [`pli_${slug}_3`, 'Update release readiness notes before 4:00 PM', 0],
    ];
    for (const [itemId, text, isDone] of listItems) {
      await d1.execute(
        `INSERT OR IGNORE INTO personal_list_items (id, list_id, text, is_done)
         VALUES (?, ?, ?, ?)`,
        [itemId, listId, text, isDone]
      );
    }
  }
}

// Users
export async function getAllUsers(): Promise<DbUser[]> {
  const d1 = getD1();
  return d1.query<DbUser>(
    `SELECT id, username, password_hash, display_name, created_at
     FROM users
     ORDER BY created_at ASC`
  );
}

export async function getUserById(id: string): Promise<DbUser | null> {
  const d1 = getD1();
  return d1.queryOne<DbUser>(
    `SELECT id, username, password_hash, display_name, created_at
     FROM users
     WHERE id = ?`,
    [id]
  );
}

export async function getUserByUsername(username: string): Promise<DbUser | null> {
  const d1 = getD1();
  return d1.queryOne<DbUser>(
    `SELECT id, username, password_hash, display_name, created_at
     FROM users
     WHERE LOWER(username) = LOWER(?)`,
    [username]
  );
}

export async function setUserPasswordHash(userId: string, passwordHash: string): Promise<void> {
  const d1 = getD1();
  await d1.execute(`UPDATE users SET password_hash = ? WHERE id = ?`, [passwordHash, userId]);
}

// Topics
export async function getAllTopics(): Promise<Topic[]> {
  const d1 = getD1();
  return d1.query<Topic>(
    `SELECT id, name, created_at FROM topics ORDER BY created_at ASC`
  );
}

export async function getTopicById(topicId: string): Promise<Topic | null> {
  const d1 = getD1();
  return d1.queryOne<Topic>(
    `SELECT id, name, created_at FROM topics WHERE id = ?`,
    [topicId]
  );
}

export async function createTopic(name: string): Promise<Topic> {
  const d1 = getD1();
  const topic: Topic = {
    id: newId('top'),
    name,
    created_at: new Date().toISOString(),
  };
  await d1.execute(
    `INSERT INTO topics (id, name, created_at) VALUES (?, ?, ?)`,
    [topic.id, topic.name, topic.created_at]
  );
  return topic;
}

export async function deleteTopicAndCollectAttachments(topicId: string): Promise<{
  deleted: boolean;
  storageKeys: string[];
}> {
  const d1 = getD1();
  const topic = await getTopicById(topicId);
  if (!topic) return { deleted: false, storageKeys: [] };

  const attRows = await d1.query<{ storage_key_or_url: string }>(
    `SELECT ca.storage_key_or_url
     FROM checklist_attachments ca
     INNER JOIN checklists c ON c.id = ca.checklist_id
     WHERE c.topic_id = ?`,
    [topicId]
  );

  // Explicit child cleanup guarantees cascade consistency across remote HTTP D1 calls
  await d1.execute(
    `DELETE FROM checklist_items WHERE checklist_id IN (SELECT id FROM checklists WHERE topic_id = ?)`,
    [topicId]
  );
  await d1.execute(
    `DELETE FROM checklist_attachments WHERE checklist_id IN (SELECT id FROM checklists WHERE topic_id = ?)`,
    [topicId]
  );
  await d1.execute(
    `DELETE FROM checklist_comments WHERE checklist_id IN (SELECT id FROM checklists WHERE topic_id = ?)`,
    [topicId]
  );
  await d1.execute(`DELETE FROM checklists WHERE topic_id = ?`, [topicId]);
  await d1.execute(`DELETE FROM topics WHERE id = ?`, [topicId]);

  return {
    deleted: true,
    storageKeys: attRows.map((r) => r.storage_key_or_url),
  };
}

// Checklists
export async function getChecklistSummariesByTopic(topicId: string): Promise<ChecklistSummary[]> {
  const d1 = getD1();
  const rows = await d1.query<{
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
  }>(
    `SELECT
       c.id,
       c.topic_id,
       c.title,
       c.assignee_id,
       u.display_name AS assignee_name,
       c.status,
       COALESCE(SUM(CASE WHEN ci.is_done = 1 THEN 1 ELSE 0 END), 0) AS completed_items,
       COUNT(ci.id) AS total_items,
       c.created_at,
       c.updated_at
     FROM checklists c
     LEFT JOIN users u ON u.id = c.assignee_id
     LEFT JOIN checklist_items ci ON ci.checklist_id = c.id
     WHERE c.topic_id = ?
     GROUP BY c.id
     ORDER BY c.updated_at DESC`,
    [topicId]
  );

  return rows.map((r) => ({
    ...r,
    completed_items: Number(r.completed_items ?? 0),
    total_items: Number(r.total_items ?? 0),
  }));
}

export async function getChecklistDetailById(checklistId: string): Promise<ChecklistDetail | null> {
  const d1 = getD1();
  const row = await d1.queryOne<{
    id: string;
    topic_id: string;
    topic_name: string | null;
    title: string;
    description_html: string;
    test_steps: string;
    assignee_id: string | null;
    assignee_name: string | null;
    status: ChecklistStatus;
    created_at: string;
    updated_at: string;
  }>(
    `SELECT
       c.id,
       c.topic_id,
       t.name AS topic_name,
       c.title,
       c.description_html,
       c.test_steps,
       c.assignee_id,
       u.display_name AS assignee_name,
       c.status,
       c.created_at,
       c.updated_at
     FROM checklists c
     LEFT JOIN topics t ON t.id = c.topic_id
     LEFT JOIN users u ON u.id = c.assignee_id
     WHERE c.id = ?`,
    [checklistId]
  );

  if (!row) return null;

  const [items, attachments, comments] = await Promise.all([
    d1.query<ChecklistItem>(
      `SELECT id, checklist_id, text, is_done, sort_order
       FROM checklist_items
       WHERE checklist_id = ?
       ORDER BY sort_order ASC`,
      [checklistId]
    ),
    d1.query<ChecklistAttachment>(
      `SELECT id, checklist_id, file_name, file_size, mime_type, storage_key_or_url, uploaded_at
       FROM checklist_attachments
       WHERE checklist_id = ?
       ORDER BY uploaded_at DESC`,
      [checklistId]
    ),
    d1.query<ChecklistComment>(
      `SELECT
         cm.id,
         cm.checklist_id,
         cm.author_id,
         COALESCE(u.display_name, 'Team Member') AS author_name,
         cm.body,
         cm.created_at
       FROM checklist_comments cm
       LEFT JOIN users u ON u.id = cm.author_id
       WHERE cm.checklist_id = ?
       ORDER BY cm.created_at ASC`,
      [checklistId]
    ),
  ]);

  return {
    id: row.id,
    topic_id: row.topic_id,
    topic_name: row.topic_name || 'Topic',
    title: row.title,
    description_html: row.description_html,
    test_steps: row.test_steps,
    assignee_id: row.assignee_id,
    assignee_name: row.assignee_name || null,
    status: row.status,
    created_at: row.created_at,
    updated_at: row.updated_at,
    items: items.map((i) => ({
      ...i,
      is_done: (Number(i.is_done) === 1 ? 1 : 0) as 0 | 1,
      sort_order: Number(i.sort_order),
    })),
    attachments: attachments.map((a) => ({
      ...a,
      file_size: Number(a.file_size),
    })),
    comments,
  };
}

export async function createChecklistWithItems(input: {
  topic_id: string;
  title: string;
  description_html: string;
  test_steps: string;
  assignee_id: string | null;
  items: string[];
}): Promise<ChecklistDetail> {
  const d1 = getD1();
  const checklistId = newId('chk');
  const now = new Date().toISOString();

  await d1.execute(
    `INSERT INTO checklists
     (id, topic_id, title, description_html, test_steps, assignee_id, status, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, 'Assigned', ?, ?)`,
    [
      checklistId,
      input.topic_id,
      input.title,
      input.description_html,
      input.test_steps,
      input.assignee_id,
      now,
      now,
    ]
  );

  for (let i = 0; i < input.items.length; i++) {
    await d1.execute(
      `INSERT INTO checklist_items (id, checklist_id, text, is_done, sort_order)
       VALUES (?, ?, ?, 0, ?)`,
      [newId('itm'), checklistId, input.items[i], i]
    );
  }

  return (await getChecklistDetailById(checklistId))!;
}

export async function updateChecklistById(
  checklistId: string,
  updates: {
    topic_id?: string;
    title?: string;
    description_html?: string;
    test_steps?: string;
    assignee_id?: string | null;
    status?: ChecklistStatus;
    items?: Array<{ id?: string; text: string; is_done?: 0 | 1 }>;
  }
): Promise<ChecklistDetail | null> {
  const d1 = getD1();
  const current = await d1.queryOne<{
    id: string;
    topic_id: string;
    title: string;
    description_html: string;
    test_steps: string;
    assignee_id: string | null;
    status: ChecklistStatus;
  }>(
    `SELECT id, topic_id, title, description_html, test_steps, assignee_id, status
     FROM checklists
     WHERE id = ?`,
    [checklistId]
  );

  if (!current) return null;

  const now = new Date().toISOString();
  await d1.execute(
    `UPDATE checklists
     SET topic_id = ?,
         title = ?,
         description_html = ?,
         test_steps = ?,
         assignee_id = ?,
         status = ?,
         updated_at = ?
     WHERE id = ?`,
    [
      updates.topic_id ?? current.topic_id,
      updates.title ?? current.title,
      updates.description_html ?? current.description_html,
      updates.test_steps ?? current.test_steps,
      updates.assignee_id !== undefined ? updates.assignee_id : current.assignee_id,
      updates.status ?? current.status,
      now,
      checklistId,
    ]
  );

  if (updates.items) {
    const existingRows = await d1.query<{ id: string; is_done: number }>(
      `SELECT id, is_done FROM checklist_items WHERE checklist_id = ?`,
      [checklistId]
    );
    const existingMap = new Map(existingRows.map((r) => [r.id, Number(r.is_done) === 1 ? 1 : 0]));

    await d1.execute(`DELETE FROM checklist_items WHERE checklist_id = ?`, [checklistId]);

    for (let i = 0; i < updates.items.length; i++) {
      const entry = updates.items[i];
      const existingDone = entry.id ? existingMap.get(entry.id) : undefined;
      const itemId = entry.id && existingDone !== undefined ? entry.id : newId('itm');
      const isDone = entry.is_done !== undefined ? entry.is_done : existingDone ?? 0;

      await d1.execute(
        `INSERT INTO checklist_items (id, checklist_id, text, is_done, sort_order)
         VALUES (?, ?, ?, ?, ?)`,
        [itemId, checklistId, entry.text, isDone, i]
      );
    }
  }

  return getChecklistDetailById(checklistId);
}

export async function deleteChecklistAndCollectAttachments(checklistId: string): Promise<{
  deleted: boolean;
  storageKeys: string[];
}> {
  const d1 = getD1();
  const exists = await d1.queryOne<{ id: string }>(
    `SELECT id FROM checklists WHERE id = ?`,
    [checklistId]
  );
  if (!exists) return { deleted: false, storageKeys: [] };

  const attRows = await d1.query<{ storage_key_or_url: string }>(
    `SELECT storage_key_or_url FROM checklist_attachments WHERE checklist_id = ?`,
    [checklistId]
  );

  await d1.execute(`DELETE FROM checklist_items WHERE checklist_id = ?`, [checklistId]);
  await d1.execute(`DELETE FROM checklist_attachments WHERE checklist_id = ?`, [checklistId]);
  await d1.execute(`DELETE FROM checklist_comments WHERE checklist_id = ?`, [checklistId]);
  await d1.execute(`DELETE FROM checklists WHERE id = ?`, [checklistId]);

  return {
    deleted: true,
    storageKeys: attRows.map((r) => r.storage_key_or_url),
  };
}

// Checklist Sub-Items
export async function addChecklistItem(checklistId: string, text: string): Promise<ChecklistItem | null> {
  const d1 = getD1();
  const exists = await d1.queryOne<{ id: string }>(
    `SELECT id FROM checklists WHERE id = ?`,
    [checklistId]
  );
  if (!exists) return null;

  const orderRow = await d1.queryOne<{ max_order: number | null }>(
    `SELECT MAX(sort_order) AS max_order FROM checklist_items WHERE checklist_id = ?`,
    [checklistId]
  );
  const nextOrder =
    orderRow && orderRow.max_order !== null && orderRow.max_order !== undefined
      ? Number(orderRow.max_order) + 1
      : 0;

  const item: ChecklistItem = {
    id: newId('itm'),
    checklist_id: checklistId,
    text,
    is_done: 0,
    sort_order: nextOrder,
  };

  await d1.execute(
    `INSERT INTO checklist_items (id, checklist_id, text, is_done, sort_order)
     VALUES (?, ?, ?, 0, ?)`,
    [item.id, item.checklist_id, item.text, item.sort_order]
  );
  await d1.execute(`UPDATE checklists SET updated_at = ? WHERE id = ?`, [
    new Date().toISOString(),
    checklistId,
  ]);

  return item;
}

export async function updateChecklistItem(
  checklistId: string,
  itemId: string,
  updates: { is_done?: 0 | 1; text?: string }
): Promise<ChecklistItem | null> {
  const d1 = getD1();
  const current = await d1.queryOne<ChecklistItem>(
    `SELECT id, checklist_id, text, is_done, sort_order
     FROM checklist_items
     WHERE id = ? AND checklist_id = ?`,
    [itemId, checklistId]
  );
  if (!current) return null;

  const nextText = updates.text ?? current.text;
  const nextDone = (
    updates.is_done !== undefined ? updates.is_done : Number(current.is_done) === 1 ? 1 : 0
  ) as 0 | 1;

  await d1.execute(
    `UPDATE checklist_items SET text = ?, is_done = ? WHERE id = ? AND checklist_id = ?`,
    [nextText, nextDone, itemId, checklistId]
  );
  await d1.execute(`UPDATE checklists SET updated_at = ? WHERE id = ?`, [
    new Date().toISOString(),
    checklistId,
  ]);

  return {
    ...current,
    text: nextText,
    is_done: nextDone,
    sort_order: Number(current.sort_order),
  };
}

export async function deleteChecklistItem(checklistId: string, itemId: string): Promise<boolean> {
  const d1 = getD1();
  const res = await d1.execute(
    `DELETE FROM checklist_items WHERE id = ? AND checklist_id = ?`,
    [itemId, checklistId]
  );
  return res.changes > 0;
}

// Attachments
export async function insertChecklistAttachment(
  record: ChecklistAttachment
): Promise<ChecklistAttachment> {
  const d1 = getD1();
  await d1.execute(
    `INSERT INTO checklist_attachments
     (id, checklist_id, file_name, file_size, mime_type, storage_key_or_url, uploaded_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [
      record.id,
      record.checklist_id,
      record.file_name,
      record.file_size,
      record.mime_type,
      record.storage_key_or_url,
      record.uploaded_at,
    ]
  );
  await d1.execute(`UPDATE checklists SET updated_at = ? WHERE id = ?`, [
    record.uploaded_at,
    record.checklist_id,
  ]);
  return record;
}

export async function getAttachmentById(attId: string): Promise<ChecklistAttachment | null> {
  const d1 = getD1();
  const row = await d1.queryOne<ChecklistAttachment>(
    `SELECT id, checklist_id, file_name, file_size, mime_type, storage_key_or_url, uploaded_at
     FROM checklist_attachments
     WHERE id = ?`,
    [attId]
  );
  return row ? { ...row, file_size: Number(row.file_size) } : null;
}

export async function deleteAttachmentById(attId: string): Promise<ChecklistAttachment | null> {
  const d1 = getD1();
  const att = await getAttachmentById(attId);
  if (!att) return null;
  await d1.execute(`DELETE FROM checklist_attachments WHERE id = ?`, [attId]);
  return att;
}

// Comments
export async function addChecklistComment(
  checklistId: string,
  authorId: string,
  authorName: string,
  body: string
): Promise<ChecklistComment | null> {
  const d1 = getD1();
  const exists = await d1.queryOne<{ id: string }>(
    `SELECT id FROM checklists WHERE id = ?`,
    [checklistId]
  );
  if (!exists) return null;

  const now = new Date().toISOString();
  const id = newId('cmt');
  await d1.execute(
    `INSERT INTO checklist_comments (id, checklist_id, author_id, body, created_at)
     VALUES (?, ?, ?, ?, ?)`,
    [id, checklistId, authorId, body, now]
  );
  await d1.execute(`UPDATE checklists SET updated_at = ? WHERE id = ?`, [now, checklistId]);

  return {
    id,
    checklist_id: checklistId,
    author_id: authorId,
    author_name: authorName,
    body,
    created_at: now,
  };
}

export async function deleteChecklistCommentByAuthor(
  checklistId: string,
  commentId: string,
  authorId: string
): Promise<'deleted' | 'not_found' | 'forbidden'> {
  const d1 = getD1();
  const comment = await d1.queryOne<{ id: string; author_id: string }>(
    `SELECT id, author_id FROM checklist_comments WHERE id = ? AND checklist_id = ?`,
    [commentId, checklistId]
  );
  if (!comment) return 'not_found';
  if (comment.author_id !== authorId) return 'forbidden';

  await d1.execute(
    `DELETE FROM checklist_comments WHERE id = ? AND checklist_id = ? AND author_id = ?`,
    [commentId, checklistId, authorId]
  );
  return 'deleted';
}

// Personal Notes (strictly owner-scoped)
export async function getPersonalNotesByUser(userId: string): Promise<PersonalNote[]> {
  const d1 = getD1();
  return d1.query<PersonalNote>(
    `SELECT id, user_id, title, content_html, updated_at
     FROM personal_notes
     WHERE user_id = ?
     ORDER BY updated_at DESC`,
    [userId]
  );
}

export async function createPersonalNote(
  userId: string,
  title: string,
  contentHtml: string
): Promise<PersonalNote> {
  const d1 = getD1();
  const note: PersonalNote = {
    id: newId('note'),
    user_id: userId,
    title,
    content_html: contentHtml,
    updated_at: new Date().toISOString(),
  };
  await d1.execute(
    `INSERT INTO personal_notes (id, user_id, title, content_html, updated_at)
     VALUES (?, ?, ?, ?, ?)`,
    [note.id, note.user_id, note.title, note.content_html, note.updated_at]
  );
  return note;
}

export async function getPersonalNoteByOwner(
  noteId: string,
  userId: string
): Promise<PersonalNote | null> {
  const d1 = getD1();
  return d1.queryOne<PersonalNote>(
    `SELECT id, user_id, title, content_html, updated_at
     FROM personal_notes
     WHERE id = ? AND user_id = ?`,
    [noteId, userId]
  );
}

export async function updatePersonalNoteByOwner(
  noteId: string,
  userId: string,
  updates: { title?: string; content_html?: string }
): Promise<PersonalNote | null> {
  const d1 = getD1();
  const current = await getPersonalNoteByOwner(noteId, userId);
  if (!current) return null;

  const nextTitle = updates.title ?? current.title;
  const nextHtml = updates.content_html ?? current.content_html;
  const now = new Date().toISOString();

  await d1.execute(
    `UPDATE personal_notes
     SET title = ?, content_html = ?, updated_at = ?
     WHERE id = ? AND user_id = ?`,
    [nextTitle, nextHtml, now, noteId, userId]
  );

  return {
    ...current,
    title: nextTitle,
    content_html: nextHtml,
    updated_at: now,
  };
}

export async function deletePersonalNoteByOwner(noteId: string, userId: string): Promise<boolean> {
  const d1 = getD1();
  const res = await d1.execute(
    `DELETE FROM personal_notes WHERE id = ? AND user_id = ?`,
    [noteId, userId]
  );
  return res.changes > 0;
}

// Personal Lists (strictly owner-scoped)
export async function getPersonalListSummariesByUser(
  userId: string
): Promise<PersonalListSummaryRow[]> {
  const d1 = getD1();
  const rows = await d1.query<PersonalListSummaryRow>(
    `SELECT
       pl.id,
       pl.title,
       pl.created_at,
       COUNT(pli.id) AS item_count,
       COALESCE(SUM(CASE WHEN pli.is_done = 1 THEN 1 ELSE 0 END), 0) AS done_count
     FROM personal_lists pl
     LEFT JOIN personal_list_items pli ON pli.list_id = pl.id
     WHERE pl.user_id = ?
     GROUP BY pl.id
     ORDER BY pl.created_at DESC`,
    [userId]
  );
  return rows.map((r) => ({
    ...r,
    item_count: Number(r.item_count ?? 0),
    done_count: Number(r.done_count ?? 0),
  }));
}

export async function createPersonalList(userId: string, title: string): Promise<PersonalList> {
  const d1 = getD1();
  const list: PersonalList = {
    id: newId('plist'),
    user_id: userId,
    title,
    created_at: new Date().toISOString(),
    items: [],
  };
  await d1.execute(
    `INSERT INTO personal_lists (id, user_id, title, created_at) VALUES (?, ?, ?, ?)`,
    [list.id, list.user_id, list.title, list.created_at]
  );
  return list;
}

export async function getPersonalListByOwner(
  listId: string,
  userId: string
): Promise<PersonalList | null> {
  const d1 = getD1();
  const meta = await d1.queryOne<{
    id: string;
    user_id: string;
    title: string;
    created_at: string;
  }>(
    `SELECT id, user_id, title, created_at
     FROM personal_lists
     WHERE id = ? AND user_id = ?`,
    [listId, userId]
  );
  if (!meta) return null;

  const items = await d1.query<PersonalListItem>(
    `SELECT id, list_id, text, is_done
     FROM personal_list_items
     WHERE list_id = ?
     ORDER BY rowid DESC`,
    [listId]
  );

  return {
    ...meta,
    items: items.map((i) => ({
      ...i,
      is_done: (Number(i.is_done) === 1 ? 1 : 0) as 0 | 1,
    })),
  };
}

export async function updatePersonalListByOwner(
  listId: string,
  userId: string,
  title: string
): Promise<PersonalList | null> {
  const d1 = getD1();
  const res = await d1.execute(
    `UPDATE personal_lists SET title = ? WHERE id = ? AND user_id = ?`,
    [title, listId, userId]
  );
  if (res.changes === 0) return null;
  return getPersonalListByOwner(listId, userId);
}

export async function deletePersonalListByOwner(listId: string, userId: string): Promise<boolean> {
  const d1 = getD1();
  const ownerCheck = await d1.queryOne<{ id: string }>(
    `SELECT id FROM personal_lists WHERE id = ? AND user_id = ?`,
    [listId, userId]
  );
  if (!ownerCheck) return false;

  await d1.execute(`DELETE FROM personal_list_items WHERE list_id = ?`, [listId]);
  await d1.execute(`DELETE FROM personal_lists WHERE id = ? AND user_id = ?`, [listId, userId]);
  return true;
}

export async function addPersonalListItemByOwner(
  listId: string,
  userId: string,
  text: string
): Promise<PersonalListItem | null> {
  const d1 = getD1();
  const ownerCheck = await d1.queryOne<{ id: string }>(
    `SELECT id FROM personal_lists WHERE id = ? AND user_id = ?`,
    [listId, userId]
  );
  if (!ownerCheck) return null;

  const item: PersonalListItem = {
    id: newId('pli'),
    list_id: listId,
    text,
    is_done: 0,
  };
  await d1.execute(
    `INSERT INTO personal_list_items (id, list_id, text, is_done) VALUES (?, ?, ?, 0)`,
    [item.id, item.list_id, item.text]
  );
  return item;
}

export async function updatePersonalListItemByOwner(
  listId: string,
  itemId: string,
  userId: string,
  updates: { is_done?: 0 | 1; text?: string }
): Promise<PersonalListItem | null> {
  const d1 = getD1();
  const ownerCheck = await d1.queryOne<{ id: string }>(
    `SELECT id FROM personal_lists WHERE id = ? AND user_id = ?`,
    [listId, userId]
  );
  if (!ownerCheck) return null;

  const current = await d1.queryOne<PersonalListItem>(
    `SELECT id, list_id, text, is_done
     FROM personal_list_items
     WHERE id = ? AND list_id = ?`,
    [itemId, listId]
  );
  if (!current) return null;

  const nextText = updates.text ?? current.text;
  const nextDone = (
    updates.is_done !== undefined ? updates.is_done : Number(current.is_done) === 1 ? 1 : 0
  ) as 0 | 1;

  await d1.execute(
    `UPDATE personal_list_items SET text = ?, is_done = ? WHERE id = ? AND list_id = ?`,
    [nextText, nextDone, itemId, listId]
  );

  return {
    ...current,
    text: nextText,
    is_done: nextDone,
  };
}

export async function deletePersonalListItemByOwner(
  listId: string,
  itemId: string,
  userId: string
): Promise<boolean> {
  const d1 = getD1();
  const ownerCheck = await d1.queryOne<{ id: string }>(
    `SELECT id FROM personal_lists WHERE id = ? AND user_id = ?`,
    [listId, userId]
  );
  if (!ownerCheck) return false;

  const res = await d1.execute(
    `DELETE FROM personal_list_items WHERE id = ? AND list_id = ?`,
    [itemId, listId]
  );
  return res.changes > 0;
}
