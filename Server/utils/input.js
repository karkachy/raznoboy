export const hall = { rowCount: 6, seatsPerRow: 8 };

export function accountName(value) {
  if (typeof value !== 'string') return null;
  const name = value.trim();
  return name.length >= 1 && name.length <= 30 ? name : null;
}

export function registrationInput(input) {
  const { name, email, password } = input ?? {};
  const displayName = accountName(name);
  const address = typeof email === 'string' ? email.trim() : '';
  if (!displayName || address.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address) ||
      typeof password !== 'string' || password.length < 8 || password.length > 128) return null;
  return { name: displayName, email: address.toLowerCase(), password };
}

export function loginInput(input) {
  const { email, password } = input ?? {};
  if (typeof email !== 'string' || typeof password !== 'string' || !password || password.length > 128) return null;
  return { email: email.trim().toLowerCase(), password };
}

export function isRatingScore(value) {
  return Number.isInteger(value) && value >= 1 && value <= 5;
}

export function reviewBody(value) {
  if (typeof value !== 'string') return null;
  const body = value.trim();
  return body && body.length <= 1000 && !body.includes('\0') ? body : null;
}

export function isHallSeat(seat) {
  return Number.isInteger(seat?.row) && seat.row >= 1 && seat.row <= hall.rowCount &&
    Number.isInteger(seat?.number) && seat.number >= 1 && seat.number <= hall.seatsPerRow;
}

export function ticketRequestId(value) {
  if (typeof value !== 'string' || !/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(value)) return null;
  return value.toLowerCase();
}
