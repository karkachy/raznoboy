import { Router } from 'express';
import { findEvent } from '../db/events.js';
import { deleteReview, listReviews, saveReview } from '../db/reviews.js';
import { requireUser } from '../middleware/session.js';
import { isRatingScore, reviewBody } from '../utils/input.js';

export const reviewRoutes = Router();

reviewRoutes.use('/:eventId', (req, res, next) => {
  if (!findEvent(req.params.eventId)) return res.status(404).json({ error: 'Концерт не найден.' });
  next();
});

reviewRoutes.get('/:eventId', (req, res) => {
  res.json(listReviews(req.params.eventId, req.user?.id ?? null));
});

reviewRoutes.put('/:eventId', requireUser, (req, res) => {
  const body = reviewBody(req.body?.body);
  if (body === null) {
    return res.status(400).json({ error: 'Введите отзыв длиной от 1 до 1000 символов.' });
  }
  const score = req.body?.score;
  if (score !== undefined && !isRatingScore(score)) {
    return res.status(400).json({ error: 'Выберите от 1 до 5 звёзд.' });
  }
  saveReview(req.params.eventId, req.user.id, body, score);
  res.json(listReviews(req.params.eventId, req.user.id));
});

reviewRoutes.delete('/:eventId', requireUser, (req, res) => {
  deleteReview(req.params.eventId, req.user.id);
  res.json(listReviews(req.params.eventId, req.user.id));
});
