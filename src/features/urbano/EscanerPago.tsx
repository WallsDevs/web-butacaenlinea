import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { ScannerView } from '../chofer/ScannerView';
import { useSeo } from '../../lib/seo';
import { PaginaPasajero } from '../cuenta/CuentaLayout';
import css from '../cuenta/PagoPasajero.module.css';
import ui from '../../components/ui/ui.module.css';

/**
 * Escáner del pasajero (PWA): escanea el QR pegado en la buseta y va directo
 * a la pantalla de pago. Acepta el QR con la URL completa (/pagar/<id>) o un
 * id de unidad a secas. La cámara del navegador requiere HTTPS (en producción
 * siempre; en dev funciona en localhost) — el QR también se puede escanear
 * con la cámara nativa del teléfono, que abre el mismo link.
 */
export default function EscanerPago() {
  useSeo('Pagar pasaje — Butaca En Línea', undefined, { noindex: true });
  const navigate = useNavigate();
  const [error, setError] = useState(false);
  const [intentoCamara, setIntentoCamara] = useState(0);
  const pausado = useRef(false);
  useEffect(() => {
    if (!error) return;
    const temporizador = window.setTimeout(() => setError(false), 2500);
    return () => window.clearTimeout(temporizador);
  }, [error]);

  const alLeer = (raw: string) => {
    if (pausado.current) return;
    const codigo = raw.trim();
    let ruta: string | null = null;
    if (/^[A-Za-z0-9]{16,40}$/.test(codigo)) {
      ruta = `/pagar/${codigo}`;
    } else {
      try {
        const url = new URL(codigo, window.location.origin);
        const destino = url.pathname.match(/^\/(pagar|caja)\/([A-Za-z0-9_-]+)\/?$/);
        if (destino) {
          const params = new URLSearchParams();
          if (destino[1] === 'pagar') {
            for (const campo of ['turno', 'terminal']) {
              const valor = url.searchParams.get(campo);
              if (valor !== null) params.set(campo, valor);
            }
          }
          ruta = `/${destino[1]}/${destino[2]}${params.size ? '?' + params : ''}`;
        }
      } catch { /* El lector también puede encontrar códigos que no son enlaces. */ }
    }
    if (!ruta) {
      setError(true);
      return;
    }
    pausado.current = true;
    navigate(ruta, { replace: true });
  };

  return (
    <PaginaPasajero titulo="Pagar pasaje">
      <div className={css.escaner}>
        <ScannerView key={intentoCamara} onDecode={alLeer} pausado={false} hint="Enfoca el QR de la buseta o de la taquilla"
          sinCamaraHint={<>
            <p role="status">No pudimos abrir la cámara. Revisa el permiso de cámara para Butaca en tu navegador.</p>
            <button type="button" className={ui.btnSecondary} onClick={() => setIntentoCamara(i => i + 1)}>
              Volver a abrir la cámara
            </button>
          </>} />
        {error && <p className={css.error} role="alert">Escanea un código de buseta o taquilla de Butaca.</p>}
      </div>
    </PaginaPasajero>
  );
}
