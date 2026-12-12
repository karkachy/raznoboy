import type {
  Concert, Credentials, ManagedAccount, Review, ReviewDecision, Seat, SeatMap,
  Session, Submission, SubmissionContent, SupportThread, SupportThreadSummary,
} from './types';

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

// Сервер работает отдельно, на своём порту. Адрес можно переопределить переменной VITE_API_URL.
export const API_URL = import.meta.env.VITE_API_URL ?? 'http://localhost:5198/api';

async function request<T>(path: string, method = 'GET', body?: object): Promise<T> {
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (method !== 'GET') {
    headers['X-Afisha-Request'] = '1';
    headers['Content-Type'] = body instanceof Blob ? body.type : 'application/json';
  }
  let response: Response;
  try {
    response = await fetch(API_URL + path, {
      method,
      headers,
      // Cookie сессии отправляется и на другой порт.
      credentials: 'include',
      body: body instanceof Blob ? body : JSON.stringify(body),
    });
  } catch {
    // fetch падает только без ответа сервера: нет сети или сервер не запущен.
    throw new Error('Нет связи с сервером. Попробуйте ещё раз.');
  }
  // Ответ может оказаться не JSON (например, HTML-страница прокси при 502).
  let data: unknown = null;
  try {
    data = await response.json();
  } catch {
    data = null;
  }
  if (!response.ok) {
    const message = serverMessage(data);
    throw new ApiError(response.status, message || 'Не удалось выполнить запрос (код ' + response.status + ').');
  }
  if (data === null) throw new ApiError(response.status, 'Сервер прислал непонятный ответ.');
  return data as T;
}
// Текст ошибки, который сервер кладёт в поле error.
function serverMessage(data: unknown) {
  return typeof data === 'object' && data !== null && 'error' in data && typeof data.error === 'string'
    ? data.error
    : '';
}
export const api = {
  events: () => request<Concert[]>('/events'),
  session: () => request<Session>('/session'),
  login: (fields: Credentials) => request<Session>('/login', 'POST', fields),
  register: (fields: Credentials) => request<Session>('/accounts', 'POST', fields),
  logout: () => request<Session>('/logout', 'POST', {}),
  rate: (id: string, score: number) =>
    request<Session>('/ratings/' + encodeURIComponent(id), 'PUT', { score }),
  seats: (id: string) => request<SeatMap>('/tickets/' + encodeURIComponent(id) + '/seats'),
  buy: (id: string, requestId: string, seat: Seat) =>
    request<Session>('/tickets/' + encodeURIComponent(id), 'POST', { requestId, seat }),
  rename: (name: string) => request<Session>('/account', 'PATCH', { name }),
  setAvatar: (image: Blob) => request<Session>('/account/avatar', 'PUT', image),
  removeAvatar: () => request<Session>('/account/avatar', 'DELETE'),
  returnTicket: (number: number) => request<Session>('/tickets/' + number, 'DELETE'),
  unrate: (id: string) => request<Session>('/ratings/' + encodeURIComponent(id), 'DELETE'),
  reviews: (id: string) => request<Review[]>('/reviews/' + encodeURIComponent(id)),
  saveReview: (id: string, body: string, score: number) =>
    request<Review[]>('/reviews/' + encodeURIComponent(id), 'PUT', { body, score }),
  deleteReview: (id: string) => request<Review[]>('/reviews/' + encodeURIComponent(id), 'DELETE'),
  setBookmark: (id: string, saved: boolean) =>
    request<{ saved: boolean }>('/bookmarks/' + encodeURIComponent(id), saved ? 'PUT' : 'DELETE'),
  artistEvents: () => request<Submission[]>('/artist/events'),
  createDraft: (content: SubmissionContent) => request<Submission>('/artist/events', 'POST', content),
  saveDraft: (id: string, revision: number, content: SubmissionContent) =>
    request<Submission>('/artist/events/' + encodeURIComponent(id), 'PATCH', { revision, content }),
  submitDraft: (id: string, revision: number) =>
    request<Submission>('/artist/events/' + encodeURIComponent(id) + '/submit', 'POST', { revision }),
  submissions: (reviewed: boolean) =>
    request<Submission[]>('/admin/submissions' + (reviewed ? '?status=reviewed' : '')),
  decideSubmission: (id: string, revision: number, decision: ReviewDecision, comment: string) =>
    request<{ status: ReviewDecision }>('/admin/submissions/' + encodeURIComponent(id) + '/decision',
      'POST', { revision, decision, comment }),
  findAccount: (query: string) => request<ManagedAccount>('/admin/accounts?q=' + encodeURIComponent(query)),
  setArtistRole: (id: number, role: 'artist' | 'viewer') =>
    request<ManagedAccount>('/admin/accounts/' + id + '/role', 'PATCH', { role }),
  setSupportRole: (id: number, role: 'support' | 'viewer') =>
    request<ManagedAccount>('/admin/accounts/' + id + '/role', 'PATCH', { role }),
  supportThreads: (queue: boolean, closed: boolean) =>
    request<SupportThreadSummary[]>(supportPath(queue) + '?closed=' + closed),
  supportThread: (queue: boolean, id: number) =>
    request<SupportThread>(supportPath(queue) + '/' + id),
  createSupportThread: (subject: string, body: string) =>
    request<{ id: number }>('/support/mine', 'POST', { subject, body }),
  replyToSupportThread: (queue: boolean, id: number, body: string) =>
    request<SupportThread>(supportPath(queue) + '/' + id + '/replies', 'POST', { body }),
  closeSupportThread: (id: number) =>
    request<SupportThread>('/support/queue/' + id + '/close', 'POST', {}),
};
function supportPath(queue: boolean) {
  return queue ? '/support/queue' : '/support/mine';
}
export function errorText(error: unknown) {
  return error instanceof Error ? error.message : 'Ошибка запроса.';
}
