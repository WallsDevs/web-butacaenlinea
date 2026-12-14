import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { getCobrosUrbanos, getUnidadesColector } from '../../lib/api/endpoints';
import { textoTarifa } from '../../lib/urbano';
import { hora } from '../../lib/time';
import { useAuth } from '../../stores/auth';
import ui from '../../components/ui/ui.module.css';
import styles from '../flota/flota.module.css';

const bs = (n: number) => `Bs ${n.toLocaleString('es-VE', { minimumFractionDigits: 2 })}`;

/**
 * Pantalla del colector (móvil primero; será la pantalla principal de la app):
 * pagos de la unidad entrando EN VIVO (polling 5 s + sonido), total del día.
 * Solo monitoreo — el reparto no lo toca (regla de producto). Sin equipaje.
 */
export default function Colector() {
  const usuario = useAuth((s) => s.usuario);
  const [unidadId, setUnidadId] = useState<string>('');
  const ultimoTotal = useRef<{ unidadId: string; total: number } | null>(null);
  const [nuevoPago, setNuevoPago] = useState(false);
  const audio = useRef<AudioContext | null>(null);
  const [sonidoActivo, setSonidoActivo] = useState(false);
  const [errorSonido, setErrorSonido] = useState(false);

  useEffect(() => () => {
    if (audio.current) {
      audio.current.onstatechange = null;
      void audio.current.close().catch(() => undefined);
      audio.current = null;
    }
  }, []);

  async function cambiarSonido() {
    try {
      const contexto = audio.current ??= new AudioContext();
      contexto.onstatechange = () => setSonidoActivo(contexto.state === 'running');
      if (sonidoActivo) await contexto.suspend();
      else await contexto.resume();
      setSonidoActivo(contexto.state === 'running');
      setErrorSonido(false);
    } catch {
      setErrorSonido(true);
    }
  }

  const { data: unidades, isError: errorUnidades, refetch: cargarUnidades } = useQuery({
    queryKey: ['unidades-colector', usuario?.linea?.slug],
    queryFn: ({ signal }) => getUnidadesColector(usuario!.linea!.slug, signal),
    enabled: Boolean(usuario?.linea?.slug),
    networkMode: 'always',
    retry: false,
  });
  useEffect(() => {
    if (!unidadId && unidades?.length === 1) setUnidadId(unidades[0].documentId);
  }, [unidades, unidadId]);

  const { data: cobros, isError: errorCobros, refetch: cargarCobros, dataUpdatedAt } = useQuery({
    queryKey: ['cobros-urbanos', unidadId],
    queryFn: () => getCobrosUrbanos(unidadId),
    enabled: Boolean(unidadId),
    refetchInterval: 5000,
    networkMode: 'always',
    retry: false,
  });

  // Sonido + destello cuando entra un pago nuevo
  useEffect(() => {
    if (!cobros) return;
    const anterior = ultimoTotal.current;
    ultimoTotal.current = { unidadId, total: cobros.totalHoy };
    if (anterior?.unidadId === unidadId && cobros.totalHoy > anterior.total) {
      setNuevoPago(true);
      const apagar = setTimeout(() => setNuevoPago(false), 1800);
      const actx = audio.current;
      if (actx?.state === 'running') {
        const osc = actx.createOscillator();
        const gain = actx.createGain();
        osc.connect(gain);
        gain.connect(actx.destination);
        osc.frequency.value = 880;
        gain.gain.setValueAtTime(0.25, actx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, actx.currentTime + 0.5);
        osc.start();
        osc.stop(actx.currentTime + 0.5);
      }
      return () => clearTimeout(apagar);
    }
    setNuevoPago(false);
  }, [cobros, unidadId]);

  return (
    <div className={styles.contenido} style={{ maxWidth: 520 }}>
      {(unidades?.length ?? 0) > 1 && (
        <label className={ui.field} style={{ marginBottom: 14 }}>
          <span className={ui.fieldLabel}>Unidad</span>
          <select className={ui.fieldInput} value={unidadId} onChange={(e) => setUnidadId(e.target.value)}>
            <option value="">Escoge tu unidad…</option>
            {(unidades ?? []).map((u) => (
              <option key={u.documentId} value={u.documentId}>
                {u.numero} · {u.marcaModelo}
              </option>
            ))}
          </select>
        </label>
      )}

      {errorUnidades && <div role="alert">No se pudo consultar la flota. <button className={ui.btnSecondary} onClick={() => void cargarUnidades()}>Volver a consultar</button></div>}
      {errorCobros && <div role="alert">
        No se están actualizando los pagos.{dataUpdatedAt > 0 && ' Última consulta a las ' + hora(new Date(dataUpdatedAt).toISOString()) + '.'}{' '}
        <button className={ui.btnSecondary} onClick={() => void cargarCobros()}>Consultar pagos</button>
      </div>}
      {!unidadId ? (
        <div className={ui.card} style={{ padding: 28, textAlign: 'center', color: 'var(--text-soft)' }}>
          {unidades?.length ? 'Escoge la unidad donde estás trabajando.' : !usuario?.linea?.slug ? 'Tu cuenta necesita una línea asignada.' : unidades ? 'Esta línea aún no tiene unidades disponibles.' : !errorUnidades ? 'Consultando unidades…' : null}
        </div>
      ) : !cobros ? !errorCobros && (
        <div style={{ padding: 32, textAlign: 'center', color: 'var(--text-soft)' }}>Conectando…</div>
      ) : (
        <>
          <button className={ui.btnSecondary} aria-pressed={sonidoActivo} onClick={() => void cambiarSonido()}>
            {sonidoActivo ? 'Desactivar avisos sonoros' : 'Activar avisos sonoros'}
          </button>
          {errorSonido && <p role="status">Este navegador no pudo activar el audio. Los pagos se muestran en pantalla.</p>}
          <div
            className={ui.card}
            style={{
              padding: 22,
              textAlign: 'center',
              marginBottom: 14,
              transition: 'box-shadow 200ms',
              boxShadow: nuevoPago ? '0 0 0 4px var(--ok-dot)' : undefined,
            }}
          >
            <div style={{ fontSize: 13, color: 'var(--text-soft)' }}>
              Unidad {cobros.unidad} · {cobros.ruta ?? 'sin ruta'}{cobros.ruta && ' · ' + textoTarifa(cobros)}
            </div>
            <div style={{ display: 'flex', justifyContent: 'center', gap: 36, marginTop: 10 }}>
              <div>
                <div style={{ fontSize: 38, fontWeight: 700 }}>{cobros.totalHoy}</div>
                <div style={{ fontSize: 12, color: 'var(--text-faint)' }}>pasajes hoy</div>
              </div>
              <div>
                <div style={{ fontSize: 38, fontWeight: 700 }}>{bs(cobros.recaudoHoyBs)}</div>
                <div style={{ fontSize: 12, color: 'var(--text-faint)' }}>recaudo del día</div>
              </div>
            </div>
          </div>

          <div className={ui.card} style={{ overflow: 'hidden' }}>
            <div style={{ padding: '12px 16px', fontWeight: 700, fontSize: 15 }}>Pagos en vivo</div>
            {cobros.pagos.map((p, i) => (
              <div
                key={p.documentId}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 12,
                  padding: '12px 16px',
                  borderTop: '1px solid var(--border)',
                  background: i === 0 && nuevoPago ? 'var(--ok-bg)' : undefined,
                }}
              >
                <span
                  style={{
                    width: 34,
                    height: 34,
                    borderRadius: '50%',
                    background: 'var(--ok-bg)',
                    color: 'var(--ok-text)',
                    display: 'grid',
                    placeItems: 'center',
                    fontWeight: 700,
                  }}
                >
                  ✓
                </span>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontWeight: 600, fontSize: 14 }}>
                    {p.pasajero}
                    {p.hasta && <span style={{ fontWeight: 700, color: 'var(--blue-700)' }}> · se baja en {p.hasta.nombre}</span>}
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--text-faint)' }}>
                    {hora(p.hora)}{p.tipoPasaje && ' · Pasaje ' + p.tipoPasaje}{p.medio && (p.medio === 'nfc' ? ' · Tarjeta NFC' : ' · QR')}{p.desde && p.hasta ? ` · ${p.desde.nombre} → ${p.hasta.nombre}` : ''}
                    {p.cantidad != null && p.cantidad > 1 && ` · ${p.cantidad} pasajes`}
                  </div>
                </div>
                <div style={{ fontWeight: 700 }}>{bs(p.montoBs)}</div>
              </div>
            ))}
            {!cobros.pagos.length && (
              <div style={{ padding: 24, textAlign: 'center', color: 'var(--text-soft)', fontSize: 13 }}>
                Aún no hay pagos hoy. Los cobros confirmados con QR o tarjeta aparecerán aquí.
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
