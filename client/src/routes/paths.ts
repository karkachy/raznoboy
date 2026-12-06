export const paths = {
  home: '/',
  favorites: '/favorites',
  profile: '/profile',
  login: '/login',
  register: '/register',
  admin: '/admin',
  artist: '/artist',
  eventPattern: '/events/:eventId',
  checkoutPattern: '/events/:eventId/checkout',
  event: (id: string) => '/events/' + encodeURIComponent(id),
  checkout: (id: string) => '/events/' + encodeURIComponent(id) + '/checkout',
};
export const signInFor = (target: string) => paths.login + '?next=' + encodeURIComponent(target);
export function returnPath(search: string) {
  const next = new URLSearchParams(search).get('next');
  return next && (/^\/events\/[a-z0-9-]+(?:\/checkout|#(?:rating|reviews|bookmark))?$/.test(next) ||
      [paths.profile, paths.favorites, paths.admin, paths.artist].includes(next))
    ? next
    : paths.profile;
}
