export interface Concert {
  id: string;
  title: string;
  genre: string;
  kind: string;
  artist: string;
  city: string;
  place: string;
  date: string;
  time: string | null;
  dateLabel: string | null;
  desc: string;
  source: string;
  ticketUrl: string | null;
  cover: string;
  coverPosition: string | null;
  credit: string;
  featured: boolean;
  media?: ConcertMedia;
}
export interface ConcertMedia {
  video: { id: string; title: string; note: string; playlist?: boolean };
  photos: { src: string; credit: string; source: string }[];
}
export interface Rating {
  eventId: string;
  average: number;
  count: number;
  mine: number | null;
}
export interface Review {
  id: number;
  author: string;
  avatar?: string;
  body: string;
  updatedAt: number;
  mine: boolean;
  score: number | null;
}
export interface Seat {
  row: number;
  number: number;
}
export interface SeatMap {
  rowCount: number;
  seatsPerRow: number;
  occupied: Seat[];
}
export interface Ticket {
  number: number;
  eventId: string;
  title: string;
  date: string;
  time: string | null;
  city: string;
  place: string;
  requestId: string;
  seat: Seat | null;
}
export interface Session {
  user: { name: string; role: AccountRole; avatar?: string } | null;
  tickets: Ticket[];
  ratings: Rating[];
  savedConcerts?: SavedConcert[];
}
export type SavedConcert = Pick<Concert, 'id' | 'title' | 'date' | 'dateLabel' | 'time' | 'city' | 'place'>;
export interface Credentials {
  email: string;
  password: string;
  name?: string;
}
export type AccountRole = 'viewer' | 'artist' | 'admin' | 'support';

export type SupportThreadSummary = {
  id: number;
  accountId: number;
  subject: string;
  closed: 0 | 1;
};

export type SupportThread = SupportThreadSummary & {
  body: string;
  replies: { id: number; body: string; staff: 0 | 1 }[];
};
export type SubmissionStatus = 'draft' | 'pending' | 'returned' | 'published';
export type ReviewDecision = Extract<SubmissionStatus, 'returned' | 'published'>;
export type SubmissionContent = Pick<Concert, 'title' | 'artist' | 'genre' | 'kind' | 'city' | 'place'
  | 'date' | 'desc' | 'cover' | 'source'> & { time: string };
export interface Submission {
  id: string;
  status: SubmissionStatus;
  revision: number;
  content: SubmissionContent;
  updatedAt: number;
  author: string;
  comment: string | null;
  hasPublication: boolean;
  moderator?: string;
}
export interface ManagedAccount {
  id: number;
  name: string;
  email: string;
  role: AccountRole;
}
