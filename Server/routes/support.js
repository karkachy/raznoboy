import { Router } from 'express';
import { requireRole, requireUser } from '../middleware/session.js';
import { closeThread, createThread, listThreads, readThread, replyToThread } from '../db/support.js';

export const supportRoutes = Router();
supportRoutes.use(requireUser);

function text(value, max) {
  if (typeof value !== 'string' || value.length > max || value.includes('\0')) return '';
  return value.trim();
}

supportRoutes.get('/mine', (req, res) => res.json(listThreads(req.user.id, Number(req.query.closed === 'true'))));
supportRoutes.post('/mine', (req, res) => {
  const subject = text(req.body?.subject, 120);
  const body = text(req.body?.body, 2000);
  if (!subject || !body)
    return res.status(400).json({ error: 'Введите тему до 120 символов и сообщение до 2000 символов.' });
  res.status(201).json(createThread(req.user.id, subject, body));
});

supportRoutes.use('/queue', requireRole('support', 'admin'));
supportRoutes.get('/queue', (req, res) => res.json(listThreads(null, Number(req.query.closed === 'true'))));

for (const section of ['mine', 'queue']) {
  const staff = section === 'queue';
  const route = '/' + section + '/:id';
  supportRoutes.use(route, (req, res, next) => {
    const id = /^\d+$/.test(req.params.id) ? Number(req.params.id) : NaN;
    const thread = Number.isSafeInteger(id) && readThread(id, staff ? null : req.user.id);
    if (!thread) return res.status(404).json({ error: 'Обращение не найдено.' });
    res.locals.thread = thread;
    next();
  });
  supportRoutes.get(route, (_req, res) => res.json(res.locals.thread));
  supportRoutes.post(route + '/replies', (req, res) => {
    const body = text(req.body?.body, 2000);
    if (!body) return res.status(400).json({ error: 'Введите сообщение до 2000 символов.' });
    const { id } = res.locals.thread;
    if (!replyToThread(id, body, Number(staff)))
      return res.status(409).json({ error: 'Обращение уже закрыто.' });
    res.status(201).json(readThread(id, staff ? null : req.user.id));
  });
}

supportRoutes.post('/queue/:id/close', (_req, res) => {
  const { id } = res.locals.thread;
  closeThread(id);
  res.json(readThread(id, null));
});
