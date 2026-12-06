import { Router } from 'express';
import { requireRole } from '../middleware/session.js';
import { artistEvent, createDraft, listArtistEvents, saveDraft, submitDraft } from '../db/submissions.js';
import { draftInput, submissionError, validRevision } from '../utils/submission-input.js';

export const artistRoutes = Router();
artistRoutes.use(requireRole('artist'));
artistRoutes.get('/events', (req, res) => res.json(listArtistEvents(req.user.id)));
artistRoutes.post('/events', (req, res) => {
  const content = draftInput(req.body);
  if (!content) return res.status(400).json({ error: 'Проверьте длину полей афиши.' });
  res.status(201).json(createDraft(req.user.id, content));
});

artistRoutes.use('/events/:id', (req, res, next) => {
  req.submission = artistEvent(req.params.id, req.user.id);
  if (!req.submission) return res.status(404).json({ error: 'Афиша не найдена.' });
  next();
});
artistRoutes.get('/events/:id', (req, res) => res.json(req.submission));
artistRoutes.patch('/events/:id', (req, res) => {
  const revision = req.body?.revision;
  const content = draftInput(req.body?.content);
  if (!content || !validRevision(revision))
    return res.status(400).json({ error: 'Проверьте поля и версию афиши.' });
  if (!saveDraft(req.params.id, req.user.id, revision, content))
    return res.status(409).json({ error: 'Афиша изменилась или уже на проверке. Обновите список.' });
  res.json(artistEvent(req.params.id, req.user.id));
});
artistRoutes.post('/events/:id/submit', (req, res) => {
  const revision = req.body?.revision;
  if (!validRevision(revision)) return res.status(400).json({ error: 'Укажите версию афиши.' });
  if (req.submission.revision !== revision || !['draft', 'returned'].includes(req.submission.status))
    return res.status(409).json({ error: 'Афиша изменилась. Обновите список.' });
  const error = submissionError(req.submission.content);
  if (error) return res.status(400).json({ error });
  if (!submitDraft(req.params.id, req.user.id, revision))
    return res.status(409).json({ error: 'Афиша изменилась. Обновите список.' });
  res.json(artistEvent(req.params.id, req.user.id));
});
