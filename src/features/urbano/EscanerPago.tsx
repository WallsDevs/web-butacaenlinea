import { useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router';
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

  const alLeer = (raw: string) => {
    if (pausado.current) return;
    // QR de buseta (/pagar/<id>), QR de taquilla (/caja/<id>) o documentId pelado
    const porCaja = raw.match(/\/caja\/([A-Za-z0-9]+)/);
    if (porCaja) {
      pausado.current = true;
      navigate(`/caja/${porCaja[1]}`);
      return;
    }
    const porUrl = raw.match(/\/pagar\/([A-Za-z0-9]+)/);
    const id = porUrl?.[1] ?? (/^[A-Za-z0-9]{16,40}$/.test(raw.trim()) ? raw.trim() : null);
    if (id) {
      pausado.current = true;
      let params = '';
      if (porUrl) {
        try {
          const origen = new URL(raw, window.location.origin).searchParams;
          const destino = new URLSearchParams();
          for (const campo of ['turno', 'terminal']) if (origen.has(campo)) destino.set(campo, origen.get(campo)!);
          if (destino.size) params = '?' + destino.toString();
        } catch {
          setError(true);
          pausado.current = false;
          return;
        }
      }
      navigate(`/pagar/${id}${params}`);
    } else {
      setError(true);
      setTimeout(() => setError(false), 2500);
    }
  };

  return (
    <PaginaPasajero titulo="Pagar pasaje">
      <div className={css.columnas}>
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
        <section className={css.panel}>
          <h2>Escanear para pagar</h2>
          <p>Enfoca el código de la unidad o de la taquilla. Podrás revisar el importe antes de confirmar el pago.</p>
          <p>También puedes abrir el código directamente con la cámara de tu teléfono.</p>
          <Link to="/cuenta/saldo" className={ui.btnSecondary}>Ver mi saldo</Link>
        </section>
      </div>
    </PaginaPasajero>
  );
}
