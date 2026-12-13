import { useId, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { DialogoGestion } from '../../features/empresa/DialogoGestion';
import s from './CatalogoEmbarque.module.css';

export function DialogoCatalogo({ titulo, cerrar, children, className }: {
  titulo: string;
  cerrar: () => void;
  children: ReactNode;
  className?: string;
}) {
  const id = useId();
  return createPortal(<DialogoGestion titulo={id} cerrar={cerrar} cerrarAlTocarFondo className={className}>
    <header className={s.cabecera}><h2 id={id}>{titulo}</h2>
      <button type="button" aria-label="Cerrar" className={s.cerrar} onClick={cerrar}>×</button>
    </header>
    {children}
  </DialogoGestion>, document.body);
}
