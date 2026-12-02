import { useLayoutEffect, useRef, type ReactNode } from 'react';
import css from './GestionLinea.module.css';

export function DialogoGestion({ titulo, cerrar, cerrarAlTocarFondo = false, className = '', children }: {
  titulo: string;
  cerrar: () => void;
  cerrarAlTocarFondo?: boolean;
  className?: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const dialogo = ref.current!;
    dialogo.showModal();
    return () => dialogo.close();
  }, []);
  return (
    <dialog ref={ref} aria-labelledby={titulo} onCancel={event => {
        event.preventDefault();
        event.stopPropagation();
        cerrar();
      }}
      onClick={event => {
        if (!cerrarAlTocarFondo || event.target !== event.currentTarget) return;
        const { left, right, top, bottom } = event.currentTarget.getBoundingClientRect();
        if (event.clientX < left || event.clientX > right || event.clientY < top || event.clientY > bottom) cerrar();
      }} className={css.dialogo + ' ' + className}>
      {children}
    </dialog>
  );
}
