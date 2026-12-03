import { useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { WEB_URL } from '../../lib/api/client';
import ui from '../../components/ui/ui.module.css';
import styles from './flota.module.css';

export function QrPagoUnidad({ unidadId, numeroUnidad, lineaNombre }: { unidadId: string; numeroUnidad: string; lineaNombre: string }) {
  const [abierto, setAbierto] = useState(false);
  const urlPago = `${WEB_URL}/pagar/${encodeURIComponent(unidadId)}`;
  return <>
    <button className={ui.btnSecondary} onClick={() => setAbierto(true)}>QR de pago de la unidad</button>
      {abierto && (
        <div className={styles.velo}>
          <div role="dialog" aria-modal="true" aria-label="QR de pago de la unidad" className={styles.modal} onClick={(e) => e.stopPropagation()} style={{ maxWidth: 420 }}>
            <div className="ficha-imprimible" style={{ textAlign: 'center', padding: '10px 0', background: '#fff' }}>
              <div style={{ fontSize: 13, letterSpacing: '0.14em', textTransform: 'uppercase', color: 'var(--text-faint)' }}>
                Paga tu pasaje aquí
              </div>
              <div style={{ fontSize: 24, fontWeight: 700, margin: '6px 0 2px' }}>{lineaNombre}</div>
              <div style={{ fontSize: 15, color: 'var(--text-soft)', marginBottom: 14 }}>
                Unidad {numeroUnidad}
              </div>
              <div style={{ background: '#fff', display: 'inline-block', padding: 16, borderRadius: 16, border: '1px solid var(--border)' }}>
                <QRCodeSVG value={urlPago} size={220} level="M" />
              </div>
              <div style={{ fontSize: 13, color: 'var(--text-soft)', marginTop: 12 }}>
                Escanea con la cámara de tu teléfono y paga con tu saldo de Butaca En Línea.
              </div>
              <div style={{ fontSize: 12, color: 'var(--text-faint)', marginTop: 4 }}>butacaenlinea.com</div>
            </div>
            <p className="no-print" style={{ color: 'var(--text-soft)', marginTop: 14 }}>
              Imprime este QR una sola vez. Sirve para todos los turnos de esta unidad.
            </p>
            <div className="no-print" style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', marginTop: 16 }}>
              <button className={ui.btnSecondary} onClick={() => setAbierto(false)}>
                Cerrar
              </button>
              <button className={ui.btnPrimary} onClick={() => window.print()}>
                Imprimir
              </button>
            </div>
          </div>
        </div>
      )}
  </>;
}
