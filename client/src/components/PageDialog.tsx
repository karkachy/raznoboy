import * as Dialog from '@radix-ui/react-dialog';
import { useLocation, useNavigate } from 'react-router-dom';
import { useRef, type ReactNode } from 'react';
import { paths } from '../routes/paths';

export function PageDialog({ title, children, backdrop }: { title: string; children: ReactNode; backdrop?: ReactNode }) {
  const navigate = useNavigate();
  const { state } = useLocation();
  const closeTo = state?.from === paths.favorites ? paths.favorites : paths.home;
  const previous = useRef(document.activeElement);
  return (
    <Dialog.Root
      open
      onOpenChange={(open) => {
        if (!open) navigate(closeTo, { replace: true });
      }}
    >
      <Dialog.Portal container={document.getElementById('dialog-root')!}>
        <Dialog.Overlay className="af-overlay" />
        <Dialog.Content
          className="af-modal"
          aria-describedby={undefined}
          onCloseAutoFocus={(e) => {
            e.preventDefault();
            if (previous.current instanceof HTMLElement && previous.current.isConnected)
              previous.current.focus({ preventScroll: true });
          }}
        >
          {backdrop}
          <div className="af-head">
            <Dialog.Title>{title}</Dialog.Title>
            <Dialog.Close className="af-icon" aria-label="Закрыть">
              ×
            </Dialog.Close>
          </div>
          <div id="af-dialog-body">{children}</div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
