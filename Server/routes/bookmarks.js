import { Router } from 'express';
import { findEvent } from '../db/events.js';
import { deleteBookmark, saveBookmark } from '../db/bookmarks.js';
import { requireUser } from '../middleware/session.js';

export const bookmarkRoutes = Router();
bookmarkRoutes.use(requireUser);
bookmarkRoutes.put('/:eventId', (req, res) => {
  const { eventId } = req.params;
  if (!findEvent(eventId)) return res.status(404).json({ error: 'Концерт не найден.' });
  saveBookmark(req.user.id, eventId);
  res.json({ saved: true });
});
bookmarkRoutes.delete('/:eventId', (req, res) => {
  deleteBookmark(req.user.id, req.params.eventId);
  res.json({ saved: false });
});
