import { Router } from 'express';
import { requireUser } from '../middleware/session.js';
import { findEvent } from '../db/events.js';
import { deleteTicket, findTicket, issueTicket, occupiedSeats, snapshot } from '../db/viewer.js';
import { today } from '../config.js';
import { hall, isHallSeat, ticketRequestId } from '../utils/input.js';
import { renderTicketPdf, ticketCode } from '../utils/ticket-pdf.js';

export const ticketRoutes = Router();

ticketRoutes.get('/:eventId/seats', requireUser, (req, res) => {
  const event = findEvent(req.params.eventId);
  if (!event) return res.status(404).json({ error: 'Концерт не найден.' });
  res.json({ ...hall, occupied: occupiedSeats(event.id) });
});

ticketRoutes.get('/:number/pdf', requireUser, async (req, res) => {
  if (!/^[1-9]\d{0,9}$/.test(req.params.number))
    return res.status(400).json({ error: 'Неверный номер билета.' });
  const ticket = findTicket(Number(req.params.number), req.user.id);
  if (!ticket) return res.status(404).json({ error: 'Билет не найден.' });
  const pdf = await renderTicketPdf(ticket);
  res.attachment(ticketCode(ticket.number) + '.pdf').send(pdf);
});

ticketRoutes.post('/:eventId', requireUser, (req, res, next) => {
  try {
    const event = findEvent(req.params.eventId);
    const requestId = ticketRequestId(req.body?.requestId);
    if (!requestId)
      return res.status(400).json({ error: 'Откройте оформление заново.' });
    if (!event) return res.status(404).json({ error: 'Концерт не найден.' });
    if (event.date < today()) return res.status(409).json({ error: 'Концерт уже в архиве.' });
    const seat = req.body?.seat;
    if (!isHallSeat(seat)) {
      return res.status(400).json({ error: 'Выберите место на схеме зала.' });
    }
    if (!issueTicket(event, req.user.id, requestId, seat)) {
      return res.status(409).json({ error: 'Это место уже заняли. Выберите другое.' });
    }
    res.json(snapshot(req.user));
  } catch (err) {
    next(err);
  }
});
// Возврат билета: только свой и только до даты концерта.
ticketRoutes.delete('/:number', requireUser, (req, res, next) => {
  try {
    if (!/^[1-9]\d{0,9}$/.test(req.params.number))
      return res.status(400).json({ error: 'Неверный номер билета.' });
    const ticket = findTicket(Number(req.params.number), req.user.id);
    if (!ticket) return res.status(404).json({ error: 'Билет не найден.' });
    if (ticket.date < today())
      return res.status(409).json({ error: 'Билет на прошедший концерт не возвращается.' });
    deleteTicket(ticket.number, req.user.id);
    res.json(snapshot(req.user));
  } catch (err) {
    next(err);
  }
});
