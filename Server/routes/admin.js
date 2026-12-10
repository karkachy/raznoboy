import { Router } from 'express';
import { requireRole } from '../middleware/session.js';
import { findManagedAccount, setAccountRole } from '../db/accounts.js';
import { decideSubmission, listSubmissions } from '../db/submissions.js';
import { decisionInput } from '../utils/submission-input.js';

export const adminRoutes = Router();
adminRoutes.use(requireRole('admin'));

adminRoutes.get('/submissions', (req, res) => res.json(listSubmissions(req.query.status === 'reviewed')));
adminRoutes.post('/submissions/:id/decision', (req, res) => {
  const decision = decisionInput(req.body);
  if (!decision)
    return res.status(400).json({ error: 'Выберите решение. Для возврата напишите замечание до 1000 символов.' });
  const result = decideSubmission(req.params.id, req.user.id, decision);
  if (!result) return res.status(404).json({ error: 'Заявка не найдена.' });
  if (result.conflict)
    return res.status(409).json({ error: 'Заявка уже изменилась. Очередь будет обновлена.', current: result.conflict });
  res.json(result);
});

adminRoutes.get('/accounts', (req, res) => {
  const query = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';
  if (!query || query.length > 254)
    return res.status(400).json({ error: 'Введите почту или номер аккаунта.' });
  const id = /^\d+$/.test(query) ? Number(query) : null;
  const account = findManagedAccount(Number.isSafeInteger(id) ? id : query);
  if (!account) return res.status(404).json({ error: 'Аккаунт не найден.' });
  res.json(account);
});
adminRoutes.patch('/accounts/:id/role', (req, res) => {
  const id = /^\d+$/.test(req.params.id) ? Number(req.params.id) : NaN;
  const role = req.body?.role;
  if (!Number.isSafeInteger(id) || id < 1 || !['artist', 'support', 'viewer'].includes(role))
    return res.status(400).json({ error: 'Выберите роль артиста, сотрудника поддержки или зрителя.' });
  const account = setAccountRole(id, role);
  if (!account) return res.status(404).json({ error: 'Аккаунт не найден.' });
  if (account.role === 'admin')
    return res.status(403).json({ error: 'Права администратора меняются только на сервере.' });
  if (account.role !== role)
    return res.status(409).json({ error: 'Сначала снимите текущую роль.' });
  res.json(account);
});
