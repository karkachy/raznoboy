import { Router } from 'express';
import { findEvent } from '../db/events.js';
import { deleteReview, listReviews, saveReview } from '../db/reviews.js';
import { requireUser } from '../middleware/session.js';

export const reviewRoutes = Router();

reviewRoutes.use('/:eventId', (req, res, next) => {
  if (!findEvent(req.params.eventId)) return res.status(404).json({ error: 'Концерт не найден.' });
  next();
});

reviewRoutes.get('/:eventId', (req, res) => {
  res.json(listReviews(req.params.eventId, req.user?.id ?? null));
});

reviewRoutes.put('/:eventId', requireUser, (req, res) => {
  const body = typeof req.body?.body === 'string' ? req.body.body.trim() : '';
  if (!body || body.length > 1000 || body.includes('\0')) {
    return res.status(400).json({ error: 'Введите отзыв длиной от 1 до 1000 символов.' });
  }
  const score = req.body?.score;
  if (score !== undefined && (!Number.isInteger(score) || score < 1 || score > 5)) {
    return res.status(400).json({ error: 'Выберите от 1 до 5 звёзд.' });
  }
  saveReview(req.params.eventId, req.user.id, body, score);
  res.json(listReviews(req.params.eventId, req.user.id));
});

reviewRoutes.delete('/:eventId', requireUser, (req, res) => {
  deleteReview(req.params.eventId, req.user.id);
  res.json(listReviews(req.params.eventId, req.user.id));
});
