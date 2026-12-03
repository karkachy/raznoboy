import { accessSync } from 'node:fs';
import path from 'node:path';
import express from 'express';

export function mountWeb(app, directory) {
  const index = path.join(directory, 'index.html');
  accessSync(index);
  app.use('/api', (_req, res) => res.status(404).json({ error: 'Маршрут не найден.' }));
  app.use(express.static(directory));
  app.get('/{*route}', (req, res, next) => {
    if (path.extname(req.path) || !req.get('Accept')?.includes('text/html')) return next();
    res.sendFile(index);
  });
}
