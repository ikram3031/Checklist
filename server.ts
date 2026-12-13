import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import type { NextFunction, Request, Response } from 'express';
import multer from 'multer';
import {
  clearSessionCookie,
  extractAuthContext,
  hashPassword,
  isValidCsrfForCookieMutation,
  setSessionCookie,
  signSessionToken,
  verifyPasscodeConstantTime,
  verifyPassword,
  verifySessionToken,
} from './server/auth.ts';
import {
  addChecklistComment,
  addChecklistItem,
  addPersonalListItemByOwner,
  createChecklistWithItems,
  createPersonalList,
  createPersonalNote,
  createTopic,
  deleteAttachmentById,
  deleteChecklistAndCollectAttachments,
  deleteChecklistCommentByAuthor,
  deleteChecklistItem,
  deletePersonalListByOwner,
  deletePersonalListItemByOwner,
  deletePersonalNoteByOwner,
  deleteTopicAndCollectAttachments,
  getAllTopics,
  getAllUsers,
  getAttachmentById,
  getChecklistDetailById,
  getChecklistSummariesByTopic,
  getPersonalListByOwner,
  getPersonalListSummariesByUser,
  getPersonalNoteByOwner,
  getPersonalNotesByUser,
  getTopicById,
  getUploadDir,
  getUserById,
  getUserByUsername,
  initDatabase,
  insertChecklistAttachment,
  newId,
  resolveSafeUploadPath,
  setUserPasswordHash,
  toPublicUser,
  updateChecklistById,
  updateChecklistItem,
  updatePersonalListByOwner,
  updatePersonalListItemByOwner,
  updatePersonalNoteByOwner,
} from './server/db.ts';
import type { DbUser } from './server/db.ts';
import { sanitizeRichHtml } from './server/sanitize.ts';
import type { ChecklistStatus } from './src/types/plan.ts';

interface AuthenticatedRequest extends Request {
  authUser?: DbUser;
}

const VALID_STATUSES: ChecklistStatus[] = ['Assigned', 'Solved', 'Testing', 'Done'];
const NEXT_STATUS_MAP: Record<ChecklistStatus, ChecklistStatus | null> = {
  Assigned: 'Solved',
  Solved: 'Testing',
  Testing: 'Done',
  Done: null,
};

function asyncHandler(
  fn: (req: AuthenticatedRequest, res: Response, next: NextFunction) => Promise<void>
) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}

const requireAuth = asyncHandler(
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    const { token, source } = extractAuthContext(req);
    if (!token) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }

    const payload = verifySessionToken(token);
    if (!payload) {
      res.status(401).json({ error: 'Session expired or invalid.' });
      return;
    }

    if (
      source === 'cookie' &&
      ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method.toUpperCase()) &&
      !isValidCsrfForCookieMutation(req)
    ) {
      res.status(403).json({ error: 'CSRF validation failed.' });
      return;
    }

    const user = await getUserById(payload.uid);
    if (!user) {
      res.status(401).json({ error: 'Account not found.' });
      return;
    }

    req.authUser = user;
    next();
  }
);

function deleteAttachmentFile(storageKey: string): void {
  const filePath = resolveSafeUploadPath(storageKey);
  if (filePath && fs.existsSync(filePath)) {
    try {
      fs.unlinkSync(filePath);
    } catch {
      // Ignore cleanup errors
    }
  }
}

async function startServer(): Promise<void> {
  await initDatabase();

  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '2mb' }));

  const upload = multer({
    storage: multer.memoryStorage(),
    limits: {
      fileSize: 10 * 1024 * 1024,
      files: 10,
    },
  });

  // Auth status endpoint
  app.get(
    '/api/auth/status',
    asyncHandler(async (req: Request, res: Response) => {
      const users = await getAllUsers();
      const { token } = extractAuthContext(req);
      let currentUser: DbUser | null = null;
      if (token) {
        const payload = verifySessionToken(token);
        if (payload) {
          currentUser = users.find((u) => u.id === payload.uid) || null;
        }
      }

      const unclaimedAccounts = users
        .filter((u) => !u.password_hash)
        .map((u) => ({ username: u.username, display_name: u.display_name }));

      const hasAnyClaimed = users.some((u) => Boolean(u.password_hash));
      const hasPasscodeOverride = Boolean(process.env.WORKSPACE_PASSCODE?.trim());

      res.json({
        authenticated: Boolean(currentUser),
        user: currentUser ? toPublicUser(currentUser) : null,
        needsClaim: !hasAnyClaimed && !hasPasscodeOverride,
        unclaimedAccounts,
        hasPasscodeOverride,
      });
    })
  );

  // First-run account claim endpoint
  app.post(
    '/api/auth/claim',
    asyncHandler(async (req: Request, res: Response) => {
      const configuredPasscode = process.env.WORKSPACE_PASSCODE?.trim();
      if (configuredPasscode) {
        res
          .status(403)
          .json({ error: 'Account activation is disabled while WORKSPACE_PASSCODE is active.' });
        return;
      }

      const username =
        typeof req.body?.username === 'string' ? req.body.username.trim().toLowerCase() : '';
      const password = typeof req.body?.password === 'string' ? req.body.password : '';

      if (!username || password.length < 6 || password.length > 128) {
        res
          .status(400)
          .json({ error: 'Select a valid username and enter a password of at least 6 characters.' });
        return;
      }

      const user = await getUserByUsername(username);
      if (!user) {
        res.status(404).json({ error: 'Pre-provisioned account not found.' });
        return;
      }
      if (user.password_hash) {
        res
          .status(409)
          .json({ error: 'Account is already activated. Please sign in with your password.' });
        return;
      }

      const hashed = await hashPassword(password);
      await setUserPasswordHash(user.id, hashed);

      const token = signSessionToken(user.id);
      setSessionCookie(req, res, token);
      res.json({ user: toPublicUser(user), token });
    })
  );

  // Standard login endpoint
  app.post(
    '/api/auth/login',
    asyncHandler(async (req: Request, res: Response) => {
      const username =
        typeof req.body?.username === 'string' ? req.body.username.trim().toLowerCase() : '';
      const password = typeof req.body?.password === 'string' ? req.body.password : '';

      if (!username || !password) {
        res.status(400).json({ error: 'Username and password are required.' });
        return;
      }

      const user = await getUserByUsername(username);
      if (!user) {
        res.status(401).json({ error: 'Invalid username or password.' });
        return;
      }

      const configuredPasscode = process.env.WORKSPACE_PASSCODE?.trim();
      let valid = false;

      if (configuredPasscode && verifyPasscodeConstantTime(password, configuredPasscode)) {
        valid = true;
      } else if (user.password_hash) {
        valid = await verifyPassword(password, user.password_hash);
      }

      if (!valid) {
        res.status(401).json({ error: 'Invalid username or password.' });
        return;
      }

      const token = signSessionToken(user.id);
      setSessionCookie(req, res, token);
      res.json({ user: toPublicUser(user), token });
    })
  );

  app.post('/api/auth/logout', (req: Request, res: Response) => {
    clearSessionCookie(req, res);
    res.json({ ok: true });
  });

  // Workspace bootstrap
  app.get(
    '/api/workspace',
    requireAuth,
    asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
      const user = req.authUser!;
      const [users, topics, personalNotes, personalLists] = await Promise.all([
        getAllUsers(),
        getAllTopics(),
        getPersonalNotesByUser(user.id),
        getPersonalListSummariesByUser(user.id),
      ]);

      res.json({
        user: toPublicUser(user),
        users: users.map(toPublicUser),
        topics,
        personalNotes,
        personalLists,
      });
    })
  );

  // Topics CRUD
  app.post(
    '/api/topics',
    requireAuth,
    asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
      const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
      if (!name || name.length > 100) {
        res.status(400).json({ error: 'Topic name is required (1–100 characters).' });
        return;
      }

      const topic = await createTopic(name);
      res.status(201).json({ topic });
    })
  );

  app.delete(
    '/api/topics/:id',
    requireAuth,
    asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
      const topicId = String(req.params.id);
      const { deleted, storageKeys } = await deleteTopicAndCollectAttachments(topicId);
      if (!deleted) {
        res.status(404).json({ error: 'Topic not found.' });
        return;
      }

      for (const key of storageKeys) {
        deleteAttachmentFile(key);
      }
      res.json({ ok: true });
    })
  );

  // Topic checklists board
  app.get(
    '/api/topics/:id/checklists',
    requireAuth,
    asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
      const topicId = String(req.params.id);
      const topic = await getTopicById(topicId);
      if (!topic) {
        res.status(404).json({ error: 'Topic not found.' });
        return;
      }

      const checklists = await getChecklistSummariesByTopic(topicId);
      res.json({ topic, checklists });
    })
  );

  // Create checklist
  app.post(
    '/api/checklists',
    requireAuth,
    asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
      const topicId = typeof req.body?.topic_id === 'string' ? req.body.topic_id.trim() : '';
      const title = typeof req.body?.title === 'string' ? req.body.title.trim() : '';
      const rawDesc =
        typeof req.body?.description_html === 'string' ? req.body.description_html : '';
      const testSteps =
        typeof req.body?.test_steps === 'string' ? req.body.test_steps.trim() : '';
      const assigneeId =
        typeof req.body?.assignee_id === 'string' && req.body.assignee_id.trim()
          ? req.body.assignee_id.trim()
          : null;
      const rawItems: unknown[] = Array.isArray(req.body?.items) ? req.body.items : [];

      const topic = await getTopicById(topicId);
      if (!topic) {
        res.status(400).json({ error: 'Valid topic is required.' });
        return;
      }
      if (!title || title.length > 255) {
        res.status(400).json({ error: 'Checklist title is required (max 255 characters).' });
        return;
      }
      if (assigneeId) {
        const assignee = await getUserById(assigneeId);
        if (!assignee) {
          res.status(400).json({ error: 'Selected assignee does not exist.' });
          return;
        }
      }

      const items: string[] = [];
      for (const entry of rawItems) {
        const text =
          typeof entry === 'string'
            ? entry.trim()
            : typeof (entry as { text?: unknown })?.text === 'string'
              ? (entry as { text: string }).text.trim()
              : '';
        if (text) {
          items.push(text.slice(0, 500));
        }
      }

      const checklist = await createChecklistWithItems({
        topic_id: topicId,
        title,
        description_html: sanitizeRichHtml(rawDesc),
        test_steps: testSteps,
        assignee_id: assigneeId,
        items,
      });

      res.status(201).json({ checklist });
    })
  );

  // Get checklist detail
  app.get(
    '/api/checklists/:id',
    requireAuth,
    asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
      const detail = await getChecklistDetailById(String(req.params.id));
      if (!detail) {
        res.status(404).json({ error: 'Checklist not found.' });
        return;
      }
      res.json({ checklist: detail });
    })
  );

  // Update checklist
  app.patch(
    '/api/checklists/:id',
    requireAuth,
    asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
      const checklistId = String(req.params.id);
      const updates: Parameters<typeof updateChecklistById>[1] = {};

      if (typeof req.body?.topic_id === 'string') {
        const tid = req.body.topic_id.trim();
        const topic = await getTopicById(tid);
        if (!topic) {
          res.status(400).json({ error: 'Valid topic is required.' });
          return;
        }
        updates.topic_id = tid;
      }

      if (typeof req.body?.title === 'string') {
        const title = req.body.title.trim();
        if (!title || title.length > 255) {
          res.status(400).json({ error: 'Title must be 1–255 characters.' });
          return;
        }
        updates.title = title;
      }

      if (typeof req.body?.description_html === 'string') {
        updates.description_html = sanitizeRichHtml(req.body.description_html);
      }

      if (typeof req.body?.test_steps === 'string') {
        updates.test_steps = req.body.test_steps.trim();
      }

      if (req.body?.assignee_id !== undefined) {
        const aid =
          typeof req.body.assignee_id === 'string' && req.body.assignee_id.trim()
            ? req.body.assignee_id.trim()
            : null;
        if (aid) {
          const assignee = await getUserById(aid);
          if (!assignee) {
            res.status(400).json({ error: 'Assignee does not exist.' });
            return;
          }
        }
        updates.assignee_id = aid;
      }

      if (typeof req.body?.status === 'string') {
        const nextStatus = req.body.status as ChecklistStatus;
        if (!VALID_STATUSES.includes(nextStatus)) {
          res.status(400).json({ error: 'Invalid status.' });
          return;
        }
        updates.status = nextStatus;
      }

      if (Array.isArray(req.body?.items)) {
        const nextItems: Array<{ id?: string; text: string; is_done?: 0 | 1 }> = [];
        for (const raw of req.body.items) {
          const obj = raw as { id?: unknown; text?: unknown; is_done?: unknown };
          const text = typeof obj?.text === 'string' ? obj.text.trim() : '';
          if (!text) continue;
          nextItems.push({
            id: typeof obj?.id === 'string' ? obj.id : undefined,
            text: text.slice(0, 500),
            is_done:
              obj?.is_done === undefined
                ? undefined
                : obj.is_done === 1 || obj.is_done === true
                  ? 1
                  : 0,
          });
        }
        updates.items = nextItems;
      }

      const updated = await updateChecklistById(checklistId, updates);
      if (!updated) {
        res.status(404).json({ error: 'Checklist not found.' });
        return;
      }
      res.json({ checklist: updated });
    })
  );

  // Advance checklist status strictly along linear chain
  app.post(
    '/api/checklists/:id/advance',
    requireAuth,
    asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
      const checklistId = String(req.params.id);
      const current = await getChecklistDetailById(checklistId);
      if (!current) {
        res.status(404).json({ error: 'Checklist not found.' });
        return;
      }

      const next = NEXT_STATUS_MAP[current.status];
      if (!next) {
        res.status(400).json({ error: 'Checklist is already Done. Use Edit to reopen.' });
        return;
      }

      const updated = await updateChecklistById(checklistId, { status: next });
      res.json({ checklist: updated });
    })
  );

  // Delete checklist
  app.delete(
    '/api/checklists/:id',
    requireAuth,
    asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
      const checklistId = String(req.params.id);
      const { deleted, storageKeys } = await deleteChecklistAndCollectAttachments(checklistId);
      if (!deleted) {
        res.status(404).json({ error: 'Checklist not found.' });
        return;
      }

      for (const key of storageKeys) {
        deleteAttachmentFile(key);
      }
      res.json({ ok: true });
    })
  );

  // Checklist sub-items
  app.post(
    '/api/checklists/:id/items',
    requireAuth,
    asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
      const checklistId = String(req.params.id);
      const text = typeof req.body?.text === 'string' ? req.body.text.trim() : '';
      if (!text || text.length > 500) {
        res.status(400).json({ error: 'Item text is required (1–500 characters).' });
        return;
      }

      const item = await addChecklistItem(checklistId, text);
      if (!item) {
        res.status(404).json({ error: 'Checklist not found.' });
        return;
      }
      res.status(201).json({ item });
    })
  );

  app.patch(
    '/api/checklists/:id/items/:itemId',
    requireAuth,
    asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
      const checklistId = String(req.params.id);
      const itemId = String(req.params.itemId);
      const updates: { is_done?: 0 | 1; text?: string } = {};

      if (req.body?.is_done !== undefined) {
        updates.is_done = req.body.is_done === true || req.body.is_done === 1 ? 1 : 0;
      }
      if (typeof req.body?.text === 'string') {
        const text = req.body.text.trim();
        if (!text || text.length > 500) {
          res.status(400).json({ error: 'Item text must be 1–500 characters.' });
          return;
        }
        updates.text = text;
      }

      const item = await updateChecklistItem(checklistId, itemId, updates);
      if (!item) {
        res.status(404).json({ error: 'Checklist item not found.' });
        return;
      }
      res.json({ item });
    })
  );

  app.delete(
    '/api/checklists/:id/items/:itemId',
    requireAuth,
    asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
      const checklistId = String(req.params.id);
      const itemId = String(req.params.itemId);
      const deleted = await deleteChecklistItem(checklistId, itemId);
      if (!deleted) {
        res.status(404).json({ error: 'Checklist item not found.' });
        return;
      }
      res.json({ ok: true });
    })
  );

  // Attachments upload/download/delete
  app.post(
    '/api/checklists/:id/attachments',
    requireAuth,
    upload.array('files', 10),
    asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
      const checklistId = String(req.params.id);
      const existing = await getChecklistDetailById(checklistId);
      if (!existing) {
        res.status(404).json({ error: 'Checklist not found.' });
        return;
      }

      const files = (req.files as Express.Multer.File[] | undefined) || [];
      if (files.length === 0) {
        res.status(400).json({ error: 'No files provided.' });
        return;
      }

      const uploadDir = getUploadDir();
      const created = [];

      for (const file of files) {
        const storageKey = `${crypto.randomUUID()}.bin`;
        const destPath = path.resolve(uploadDir, storageKey);
        if (!destPath.startsWith(uploadDir + path.sep)) {
          res.status(400).json({ error: 'Invalid upload destination.' });
          return;
        }
        fs.writeFileSync(destPath, file.buffer);
        const safeOriginal = path.basename(file.originalname || 'attachment').slice(0, 180);

        const record = await insertChecklistAttachment({
          id: newId('att'),
          checklist_id: checklistId,
          file_name: safeOriginal,
          file_size: file.size,
          mime_type: file.mimetype || 'application/octet-stream',
          storage_key_or_url: storageKey,
          uploaded_at: new Date().toISOString(),
        });
        created.push(record);
      }

      res.status(201).json({ attachments: created });
    })
  );

  app.get(
    '/api/attachments/:id/download',
    requireAuth,
    asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
      const att = await getAttachmentById(String(req.params.id));
      if (!att) {
        res.status(404).json({ error: 'Attachment not found.' });
        return;
      }

      const filePath = resolveSafeUploadPath(att.storage_key_or_url);
      if (!filePath || !fs.existsSync(filePath)) {
        res.status(404).json({ error: 'Attachment binary missing on storage.' });
        return;
      }

      const safeFileName = att.file_name.replace(/["\r\n]/g, '_');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Content-Type', att.mime_type || 'application/octet-stream');
      res.setHeader('Content-Disposition', `attachment; filename="${safeFileName}"`);
      res.sendFile(filePath);
    })
  );

  app.delete(
    '/api/attachments/:id',
    requireAuth,
    asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
      const removed = await deleteAttachmentById(String(req.params.id));
      if (!removed) {
        res.status(404).json({ error: 'Attachment not found.' });
        return;
      }
      deleteAttachmentFile(removed.storage_key_or_url);
      res.json({ ok: true });
    })
  );

  // Comments
  app.post(
    '/api/checklists/:id/comments',
    requireAuth,
    asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
      const checklistId = String(req.params.id);
      const body = typeof req.body?.body === 'string' ? req.body.body.trim() : '';
      if (!body || body.length > 4000) {
        res.status(400).json({ error: 'Comment text is required (1–4000 characters).' });
        return;
      }

      const user = req.authUser!;
      const comment = await addChecklistComment(checklistId, user.id, user.display_name, body);
      if (!comment) {
        res.status(404).json({ error: 'Checklist not found.' });
        return;
      }

      res.status(201).json({ comment });
    })
  );

  app.delete(
    '/api/checklists/:id/comments/:commentId',
    requireAuth,
    asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
      const result = await deleteChecklistCommentByAuthor(
        String(req.params.id),
        String(req.params.commentId),
        req.authUser!.id
      );

      if (result === 'not_found') {
        res.status(404).json({ error: 'Comment not found.' });
        return;
      }
      if (result === 'forbidden') {
        res.status(403).json({ error: 'Only the comment author can delete this comment.' });
        return;
      }
      res.json({ ok: true });
    })
  );

  // Personal Notes (strictly owner-only)
  app.post(
    '/api/notes',
    requireAuth,
    asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
      const title =
        typeof req.body?.title === 'string' && req.body.title.trim()
          ? req.body.title.trim().slice(0, 200)
          : 'Untitled Note';
      const contentHtml = sanitizeRichHtml(
        typeof req.body?.content_html === 'string' ? req.body.content_html : ''
      );
      const note = await createPersonalNote(req.authUser!.id, title, contentHtml);
      res.status(201).json({ note });
    })
  );

  app.get(
    '/api/notes/:id',
    requireAuth,
    asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
      const note = await getPersonalNoteByOwner(String(req.params.id), req.authUser!.id);
      if (!note) {
        res.status(404).json({ error: 'Personal note not found.' });
        return;
      }
      res.json({ note });
    })
  );

  app.patch(
    '/api/notes/:id',
    requireAuth,
    asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
      const updates: { title?: string; content_html?: string } = {};
      if (typeof req.body?.title === 'string') {
        updates.title = req.body.title.trim().slice(0, 200) || 'Untitled Note';
      }
      if (typeof req.body?.content_html === 'string') {
        updates.content_html = sanitizeRichHtml(req.body.content_html);
      }

      const note = await updatePersonalNoteByOwner(
        String(req.params.id),
        req.authUser!.id,
        updates
      );
      if (!note) {
        res.status(404).json({ error: 'Personal note not found.' });
        return;
      }
      res.json({ note });
    })
  );

  app.delete(
    '/api/notes/:id',
    requireAuth,
    asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
      const deleted = await deletePersonalNoteByOwner(String(req.params.id), req.authUser!.id);
      if (!deleted) {
        res.status(404).json({ error: 'Personal note not found.' });
        return;
      }
      res.json({ ok: true });
    })
  );

  // Personal Lists (strictly owner-only)
  app.post(
    '/api/personal-lists',
    requireAuth,
    asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
      const title =
        typeof req.body?.title === 'string' && req.body.title.trim()
          ? req.body.title.trim().slice(0, 200)
          : 'My List';
      const list = await createPersonalList(req.authUser!.id, title);
      res.status(201).json({ list });
    })
  );

  app.get(
    '/api/personal-lists/:id',
    requireAuth,
    asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
      const list = await getPersonalListByOwner(String(req.params.id), req.authUser!.id);
      if (!list) {
        res.status(404).json({ error: 'Personal list not found.' });
        return;
      }
      res.json({ list });
    })
  );

  app.patch(
    '/api/personal-lists/:id',
    requireAuth,
    asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
      const title =
        typeof req.body?.title === 'string'
          ? req.body.title.trim().slice(0, 200) || 'My List'
          : 'My List';
      const list = await updatePersonalListByOwner(String(req.params.id), req.authUser!.id, title);
      if (!list) {
        res.status(404).json({ error: 'Personal list not found.' });
        return;
      }
      res.json({ list });
    })
  );

  app.delete(
    '/api/personal-lists/:id',
    requireAuth,
    asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
      const deleted = await deletePersonalListByOwner(String(req.params.id), req.authUser!.id);
      if (!deleted) {
        res.status(404).json({ error: 'Personal list not found.' });
        return;
      }
      res.json({ ok: true });
    })
  );

  app.post(
    '/api/personal-lists/:id/items',
    requireAuth,
    asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
      const text = typeof req.body?.text === 'string' ? req.body.text.trim() : '';
      if (!text || text.length > 500) {
        res.status(400).json({ error: 'List item text is required (1–500 characters).' });
        return;
      }

      const item = await addPersonalListItemByOwner(
        String(req.params.id),
        req.authUser!.id,
        text
      );
      if (!item) {
        res.status(404).json({ error: 'Personal list not found.' });
        return;
      }
      res.status(201).json({ item });
    })
  );

  app.patch(
    '/api/personal-lists/:id/items/:itemId',
    requireAuth,
    asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
      const updates: { is_done?: 0 | 1; text?: string } = {};
      if (req.body?.is_done !== undefined) {
        updates.is_done = req.body.is_done === true || req.body.is_done === 1 ? 1 : 0;
      }
      if (typeof req.body?.text === 'string') {
        const text = req.body.text.trim();
        if (!text || text.length > 500) {
          res.status(400).json({ error: 'List item text must be 1–500 characters.' });
          return;
        }
        updates.text = text;
      }

      const item = await updatePersonalListItemByOwner(
        String(req.params.id),
        String(req.params.itemId),
        req.authUser!.id,
        updates
      );
      if (!item) {
        res.status(404).json({ error: 'List item not found.' });
        return;
      }
      res.json({ item });
    })
  );

  app.delete(
    '/api/personal-lists/:id/items/:itemId',
    requireAuth,
    asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
      const deleted = await deletePersonalListItemByOwner(
        String(req.params.id),
        String(req.params.itemId),
        req.authUser!.id
      );
      if (!deleted) {
        res.status(404).json({ error: 'List item not found.' });
        return;
      }
      res.json({ ok: true });
    })
  );

  // Error handler for multer & database/server errors
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof multer.MulterError) {
      res.status(400).json({ error: err.message });
      return;
    }
    console.error('API Error:', err instanceof Error ? err.message : err);
    res.status(500).json({ error: 'Internal server error.' });
  });

  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  }

  const port = Number(process.env.PORT) || 3000;
  app.listen(port, '0.0.0.0', () => {
    console.log(`Plan Manager running on http://0.0.0.0:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
