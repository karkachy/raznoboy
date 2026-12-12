import express from 'express';
import cookieParser from 'cookie-parser';
import { clientOrigin, webRoot } from './config.js';
import { initializeDatabase } from './db/seed.js';
import { readSession } from './middleware/session.js';
import { logRequests, writeLog } from './middleware/logger.js';
import { allowClient } from './middleware/cors.js';
import { authRoutes } from './routes/auth.js';
import { avatarRoutes } from './routes/avatars.js';
import { eventRoutes } from './routes/events.js';
import { ticketRoutes } from './routes/tickets.js';
import { ratingRoutes } from './routes/ratings.js';
import { reviewRoutes } from './routes/reviews.js';
import { bookmarkRoutes } from './routes/bookmarks.js';
import { artistRoutes } from './routes/artist.js';
import { adminRoutes } from './routes/admin.js';
import { supportRoutes } from './routes/support.js';
import { mountWeb } from './web.js';

initializeDatabase();
export const app = express();
app.disable('x-powered-by');
app.use('/api', logRequests, allowClient, express.json({ limit: '16kb' }), cookieParser(), readSession, (req, res, next) => {
  res.set('Cache-Control', 'no-store');
  if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method) && req.get('X-Afisha-Request') !== '1')
    return res.status(403).json({ error: 'Запрос не принят.' });
  next();
});
app.use('/api', authRoutes);
app.use('/api', avatarRoutes);
app.use('/api/events', eventRoutes);
app.use('/api/tickets', ticketRoutes);
app.use('/api/ratings', ratingRoutes);
app.use('/api/reviews', reviewRoutes);
app.use('/api/bookmarks', bookmarkRoutes);
app.use('/api/artist', artistRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/support', supportRoutes);
// Сайт открывается на клиенте, а сервер отвечает только данными.
if (webRoot) mountWeb(app, webRoot);
else app.get('/', (req, res) => res.json({ message: 'Это сервер API. Сайт открывается на клиенте.', client: clientOrigin }));
app.use((req, res) => res.status(404).json({ error: 'Маршрут не найден.' }));
app.use((err, req, res, next) => {
  if (res.headersSent) return next(err);
  const status = err.status || 500;
  if (status >= 500) {
    console.error(err);
    writeLog('ERROR ' + req.method + ' ' + req.originalUrl.split('?')[0] + ' ' + (err.stack || err));
  }
  res
    .status(status)
    .json({ error: status >= 500 ? 'Сервер не смог выполнить запрос.' : 'Проверьте запрос.' });
});
