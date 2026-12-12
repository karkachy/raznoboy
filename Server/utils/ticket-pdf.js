import { readFileSync } from 'node:fs';
import PDFDocument from 'pdfkit';

const font = readFileSync(new URL('../assets/fonts/IBMPlexMono-Regular.ttf', import.meta.url));
const dateFormat = new Intl.DateTimeFormat('ru-RU', { dateStyle: 'long', timeZone: 'UTC' });
const oneLine = (text) => text.replace(/\s+/g, ' ').trim();

export function ticketCode(number) {
  return 'RZ-' + String(number).padStart(6, '0');
}

export function renderTicketPdf(ticket) {
  const code = ticketCode(ticket.number);
  const date = dateFormat.format(new Date(ticket.date + 'T00:00:00Z'));
  const doc = new PDFDocument({ size: 'A5', margin: 32, info: { Title: 'Билет ' + code } });
  const chunks = [];
  const result = new Promise((resolve, reject) => {
    doc.on('data', (chunk) => chunks.push(chunk));
    doc.once('end', () => resolve(Buffer.concat(chunks)));
    doc.once('error', reject);
  });

  const ink = '#161a11';
  const muted = '#41483a';
  const accent = '#b8db60';
  const width = doc.page.width - 64;

  doc.rect(0, 0, doc.page.width, 9).fill(accent);
  doc.font(font).fillColor(muted).fontSize(11).text('БИЛЕТ НА КОНЦЕРТ', 32, 34);
  doc.fillColor(ink).fontSize(32).text(code, 32, 54);
  doc.moveDown(.58).fontSize(22).text(oneLine(ticket.title), { width });
  doc.moveDown(.95);

  function detail(label, value) {
    doc.fillColor(muted).fontSize(10).text(label, { width });
    doc.fillColor(ink).fontSize(13).text(value, { width });
    doc.moveDown(.65);
  }

  detail('ДАТА И ВРЕМЯ', ticket.time ? date + ' · ' + ticket.time : date);
  detail('ГОРОД И ПЛОЩАДКА', [ticket.city, ticket.place].filter(Boolean).map(oneLine).join(' · '));
  if (ticket.seatRow !== null && ticket.seatNumber !== null) {
    detail('МЕСТО В ЗАЛЕ', 'Ряд ' + ticket.seatRow + ' · Место ' + ticket.seatNumber);
  }

  doc.moveDown(.4).fillColor(muted).fontSize(10)
    .text('Демонстрационный билет. Без оплаты, не даёт права на вход.', { width });
  doc.end();
  return result;
}
