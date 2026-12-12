import * as Dialog from '@radix-ui/react-dialog';
import { useLocation, useNavigate } from 'react-router-dom';
import { useRef, type ReactNode } from 'react';
import { paths } from '../routes/paths';

export function PageDialog({ title, children, backdrop, className, monochromeBackground = false }: {
  title: string;
  children: ReactNode;
  backdrop?: ReactNode;
  className?: string;
  monochromeBackground?: boolean;
}) {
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
        <Dialog.Overlay className={monochromeBackground ? 'af-overlay af-overlay-monochrome' : 'af-overlay'} />
        <Dialog.Content
          className={className ? 'af-modal ' + className : 'af-modal'}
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
