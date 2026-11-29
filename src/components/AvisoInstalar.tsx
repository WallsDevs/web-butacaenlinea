import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useInstalacion } from '../lib/instalacion';
import { Isotipo } from './brand/LogoMark';
import ui from './ui/ui.module.css';
import styles from './AvisoInstalar.module.css';

const CLAVE = 'bel-aviso-instalar-cerrado';
const PANTALLA_MOVIL = '(max-width: 1024px)';

export function AvisoInstalar() {
  const { puede, instalada, plataforma, instalar } = useInstalacion();
  const [cerrado, setCerrado] = useState(() => {
    try {
      return sessionStorage.getItem(CLAVE) === '1';
    } catch {
      return false;
    }
  });
  const [movil, setMovil] = useState(() => typeof window !== 'undefined' && window.matchMedia(PANTALLA_MOVIL).matches);
  const [abriendo, setAbriendo] = useState(false);
  const ref = useRef<HTMLDialogElement>(null);
  const visible = movil && !cerrado && !instalada;

  useEffect(() => {
    const media = window.matchMedia(PANTALLA_MOVIL);
    const actualizar = () => setMovil(media.matches);
    actualizar();
    media.addEventListener('change', actualizar);
    return () => media.removeEventListener('change', actualizar);
  }, []);

  useLayoutEffect(() => {
    const dialogo = ref.current;
    if (!visible || !dialogo) return;
    const focoAnterior = document.activeElement;
    dialogo.showModal();
    return () => {
      dialogo.close();
      if (document.activeElement === document.body && focoAnterior instanceof HTMLElement && focoAnterior.isConnected) {
        focoAnterior.focus({ preventScroll: true });
      }
    };
  }, [visible]);

  function cerrar() {
    setCerrado(true);
    try {
      sessionStorage.setItem(CLAVE, '1');
    } catch {
      /* En navegadores sin almacenamiento se cierra para esta pantalla. */
    }
  }

  async function agregar() {
    setAbriendo(true);
    const aceptada = await instalar();
    setAbriendo(false);
    // Si el diálogo nativo falló, la misma ventana muestra los pasos manuales.
    if (aceptada !== undefined) cerrar();
  }

  if (!visible) return null;
  const ofreceInstalacion = puede || abriendo;
  return createPortal(
    <dialog ref={ref} className={styles.aviso} aria-labelledby="titulo-instalar" aria-describedby="pasos-instalar"
      onCancel={(e) => { e.preventDefault(); cerrar(); }}
      onClick={(e) => { if (e.target === e.currentTarget) cerrar(); }}>
      <div className={styles.contenido}>
        <div className={styles.cabecera}>
          <span className={styles.icono} aria-hidden="true"><Isotipo size={32} fondo="navy" /></span>
          <h2 id="titulo-instalar" tabIndex={-1} autoFocus>Agrega Butaca a tu pantalla de inicio</h2>
        </div>
        <p id="pasos-instalar">
          {ofreceInstalacion ? 'Ábrela como una app, con tu boleto a mano aunque no tengas señal.' : plataforma === 'ios' ? (
            <>
              Toca <strong>Compartir</strong>{' '}
              <svg className={styles.compartir} viewBox="0 0 24 24" width="17" height="17" fill="none"
                stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M12 3v12M7.5 7.5 12 3l4.5 4.5M6 11H5a1 1 0 0 0-1 1v8a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-8a1 1 0 0 0-1-1h-1" />
              </svg>{' '}
              y elige <strong>Agregar a inicio</strong>.
            </>
          ) : (
            <>Abre el menú del navegador y elige <strong>Instalar app</strong> o <strong>Agregar a pantalla de inicio</strong>.</>
          )}
        </p>
        <div className={styles.botones}>
          {ofreceInstalacion ? (
            <>
              <button type="button" className={ui.btnSecondary} onClick={cerrar}>Ahora no</button>
              <button type="button" className={ui.btnPrimary} disabled={abriendo} onClick={() => void agregar()}>Agregar</button>
            </>
          ) : <button type="button" className={ui.btnPrimary} onClick={cerrar}>Entendido</button>}
        </div>
      </div>
    </dialog>,
    document.body,
  );
}
