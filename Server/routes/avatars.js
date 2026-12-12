import { randomUUID } from 'node:crypto';
import express, { Router } from 'express';
import jpeg from 'jpeg-js';
import { db } from '../db/connection.js';
import { snapshot } from '../db/viewer.js';
import { requireUser } from '../middleware/session.js';

export const avatarRoutes = Router();

avatarRoutes.put('/account/avatar', requireUser, express.raw({ type: 'image/jpeg', limit: '64kb' }), (req, res) => {
  let image;
  try {
    if (Buffer.isBuffer(req.body)) {
      const decoded = jpeg.decode(req.body, { maxResolutionInMP: .026, maxMemoryUsageInMB: 8, tolerantDecoding: false });
      if (decoded.width === 160 && decoded.height === 160) image = jpeg.encode(decoded, 88).data;
    }
  } catch {
    // Invalid JPEGs are handled like unsupported image types.
  }
  if (!image) return res.status(400).json({ error: 'Не удалось прочитать аватар. Выберите другое изображение.' });

  db.prepare(`INSERT INTO AccountAvatars (AccountId, ImageId, Image) VALUES (?, ?, ?)
    ON CONFLICT(AccountId) DO UPDATE SET ImageId=excluded.ImageId, Image=excluded.Image`)
    .run(req.user.id, randomUUID(), image);
  res.json(snapshot(req.user));
});

avatarRoutes.delete('/account/avatar', requireUser, (req, res) => {
  db.prepare('DELETE FROM AccountAvatars WHERE AccountId=?').run(req.user.id);
  res.json(snapshot(req.user));
});

avatarRoutes.get('/avatars/:id', (req, res) => {
  const row = db.prepare('SELECT Image FROM AccountAvatars WHERE ImageId=?').get(req.params.id);
  if (!row) return res.status(404).json({ error: 'Аватар не найден.' });
  res.set('X-Content-Type-Options', 'nosniff').type('jpeg').send(Buffer.from(row.Image));
});
