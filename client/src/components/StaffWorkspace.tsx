import { useEffect, type ReactNode } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { useSession } from '../auth/SessionContext';
import { paths, signInFor } from '../routes/paths';
import type { SubmissionStatus } from '../types';
import '../staff.css';

export const statusLabels: Record<SubmissionStatus, string> = {
  draft: 'Черновик', pending: 'На проверке', returned: 'На доработке', published: 'Опубликовано',
};

export function StaffWorkspace({ role, children }: { role: 'admin' | 'artist'; children: ReactNode }) {
  const { session, error, refresh } = useSession();
  useEffect(() => {
    void refresh();
  }, [refresh]);
  if (session && !session.user) return <Navigate to={signInFor(paths[role])} replace />;
  return (
    <div className="af af-staff">
      <main className="af-wrap af-staff-main">
        <nav className="af-staff-nav" aria-label="Навигация кабинета">
          <Link className="af-staff-brand" to={paths.home}>
            <img src="/art/brand-logo.webp" alt="Разнобой" width={540} height={248} />
          </Link>
          <Link to={paths.home}>Афиша</Link>
          <Link to={paths.profile}>Профиль</Link>
        </nav>
        <h1>{role === 'admin' ? 'Кабинет администратора' : 'Мои концерты'}</h1>
        {error && !session ? (
          <div role="alert">
            <p>{error}</p>
            <button type="button" className="af-text-button" onClick={() => void refresh()}>Повторить</button>
          </div>
        ) : !session ? (
          <p role="status">Загружаем кабинет…</p>
        ) : session.user?.role === role ? children : (
          <p role="alert">У аккаунта нет доступа к этому разделу.</p>
        )}
      </main>
    </div>
  );
}
