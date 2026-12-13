import { useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '../../stores/auth';
import { getMetodosPago, getPagoMovilPlataforma, getWallet, reportarRecarga } from '../../lib/api/endpoints';
import { ApiError } from '../../lib/api/client';
import { fechaCorta, hora } from '../../lib/time';
import { Field } from '../../components/ui/Field';
import { StatusChip } from '../../components/ui/StatusChip';
import { useSeo } from '../../lib/seo';
import ui from '../../components/ui/ui.module.css';
import css from './FinanzasPasajero.module.css';
import { PaginaPasajero } from './CuentaLayout';
import { useGuia } from '../guia/useGuia';
import MetodosPago from './MetodosPago';

const NOMBRE_MOV: Record<string, string> = {
  recarga: 'Recarga',
  pasaje: 'Pasaje',
  retiro: 'Retiro',
  ajuste: 'Ajuste',
  comision: 'Comisión',
  reparto: 'Reparto',
  reembolso: 'Devolución',
};
/** El pasaje urbano lleva unidad; el boleto de viaje, su folio. */
const nombreMov = (m: { tipo: string; unidad?: string | null }) =>
  m.tipo === 'pasaje' ? (m.unidad ? 'Pasaje urbano' : 'Boleto de viaje') : (NOMBRE_MOV[m.tipo] ?? m.tipo);

const bs = (n: number) => `Bs ${n.toLocaleString('es-VE', { minimumFractionDigits: 2 })}`;
function mostrarMetodos() {
  const panel = document.getElementById('metodos-de-pago');
  panel?.focus({ preventScroll: true });
  panel?.scrollIntoView({ block: 'start' });
}
/** «100,50» y «1.250,00» (como se escribe aquí) valen igual que «100.50». */
const montoDe = (texto: string): number => {
  const limpio = texto.trim().replace(/\s/g, '');
  const normal = /,\d{1,2}$/.test(limpio) ? limpio.replace(/\./g, '').replace(',', '.') : limpio.replace(/,/g, '');
  const n = Number(normal);
  return Number.isFinite(n) ? n : 0;
};

/**
 * Wallet del pasajero (PWA): recarga por pago móvil reportada con referencia
 * y verificada por la plataforma; el saldo paga pasajes urbanos por QR.
 */
export default function MiWallet() {
  const usuarioId = useAuth(s => s.usuario?.id);
  useSeo('Mi saldo — Butaca En Línea', undefined, { noindex: true });
  const { hash } = useLocation();
  useEffect(() => {
    if (hash === '#metodos-de-pago') mostrarMetodos();
  }, [hash]);
  const queryClient = useQueryClient();
  const [recargando, setRecargando] = useState(false);
  const dialogo = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (recargando) dialogo.current?.showModal();
  }, [recargando]);
  // `desde` es el método de pago guardado con el que pagó; `comprobante`, la captura del pago
  const [form, setForm] = useState<{ montoBs: string; referencia: string; desde: string; comprobante: File | null }>({ montoBs: '', referencia: '', desde: '', comprobante: null });
  const [error, setError] = useState<string | null>(null);
  const iniciarGuia = useGuia((s) => s.iniciar);
  // Los movimientos se muestran de a 15: la lista completa era interminable
  const [verTodos, setVerTodos] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);

  const { data: wallet, isLoading, isError, refetch } = useQuery({
    queryKey: ['wallet', usuarioId],
    queryFn: getWallet,
    refetchInterval: 20_000,
  });
  const { data: pagoMovil, isLoading: cargandoPagoMovil } = useQuery({ queryKey: ['pago-movil-plataforma'], queryFn: getPagoMovilPlataforma, staleTime: 300_000 });
  // Sus métodos guardados en bolívares: desde cuál pagó, para que la plataforma ubique el pago
  const claveMetodos = ['metodos-pago', usuarioId];
  const metodos = useQuery({ queryKey: claveMetodos, queryFn: getMetodosPago, staleTime: 300_000 });
  const metodosBs = (metodos.data ?? []).filter((m) => m.tipo === 'pago_movil' || m.tipo === 'transferencia');
  const metodoDesde = metodosBs.find((m) => m.documentId === form.desde) ?? metodosBs.find((m) => m.predeterminado) ?? metodosBs[0];
  const bancoReportado = metodoDesde ? [metodoDesde.banco, metodoDesde.telefonoPago].filter(Boolean).join(' · ') : '';
  // Solo se puede reportar con una cuenta de la plataforma publicada y un método propio guardado
  const puedeReportar = Boolean(pagoMovil && metodoDesde);
  const formListo = puedeReportar && montoDe(form.montoBs) > 0 && form.referencia.trim().length > 0;
  const limpiar = () => setForm({ montoBs: '', referencia: '', desde: '', comprobante: null });
  const WHATSAPP = (import.meta.env.VITE_WHATSAPP as string | undefined)?.replace(/\D/g, '') || '584129647161';
  const recargasPendientes = (wallet?.movimientos ?? []).filter((m) => m.tipo === 'recarga' && m.estado === 'pendiente');
  const copiar = (t: string) => void navigator.clipboard?.writeText(t).catch(() => {});


  const reportar = useMutation({
    mutationFn: () => reportarRecarga(montoDe(form.montoBs), form.referencia.trim(), bancoReportado || undefined, form.comprobante),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['wallet'] });
      setRecargando(false);
      limpiar();
      setError(null);
      setAviso('Recarga reportada. Se acredita cuando la plataforma confirme tu pago (normalmente en minutos).');
    },
    onError: (e) => {
      const code = e instanceof ApiError ? e.code : null;
      setError(
        code === 'referencia_duplicada'
          ? 'Esa referencia ya fue reportada.'
          : code === 'monto_invalido'
            ? 'Revisa el monto: debe ser mayor que cero.'
            : code === 'referencia_requerida'
              ? 'Escribe la referencia del pago móvil.'
              : code === 'solo_pasajero'
                ? 'Entra con tu cuenta de pasajero para recargar saldo.'
                : 'No se pudo reportar la recarga. Revisa tu conexión e inténtalo de nuevo.'
      );
    },
  });

  return (
    <PaginaPasajero titulo="Mi saldo">
      <div className={css.contenido}>
        <section className={css.resumen} aria-label="Saldo disponible">
          <div className={css.cifra}>
            <span>Saldo disponible</span>
            <strong data-guia="wallet-saldo">{wallet ? bs(wallet.saldoBs) : isLoading ? '…' : '—'}</strong>
            {recargasPendientes.length > 0 && (
              <StatusChip tono="warn" size="sm">
                {recargasPendientes.length === 1 ? 'Recarga' : `${recargasPendientes.length} recargas`} de {bs(recargasPendientes.reduce((s, m) => s + m.montoBs, 0))} por confirmar
              </StatusChip>
            )}
          </div>
          <div className={css.accionesSaldo}>
            <button data-guia="wallet-recargar" className={css.recargar} onClick={() => {
              setRecargando(true);
              setAviso(null);
              setError(null);
            }}>Recargar saldo</button>
          </div>
        </section>

        {aviso && <p className={css.aviso} role="status">{aviso}</p>}

        <nav aria-label="Opciones de saldo" className={css.enlaces}>
          <button type="button" onClick={() => iniciarGuia('recargar')}>¿Cómo recargo?</button>
          <button type="button" onClick={() => iniciarGuia('pagar-buseta')}>¿Cómo pago la buseta?</button>
        </nav>

        <MetodosPago key={usuarioId} consulta={metodos} onCambio={() => queryClient.invalidateQueries({ queryKey: claveMetodos })} />

        <section data-guia="wallet-movimientos" className={css.panel} aria-labelledby="titulo-movimientos">
          <h2 className={css.titulo} id="titulo-movimientos">Movimientos</h2>
          {isError && <div className={css.estado} role="status">
            <span>No pudimos actualizar tu saldo.</span>
            <button className={ui.btnGhost} onClick={() => void refetch()}>Reintentar</button>
          </div>}
          {isLoading && <p className={css.estado} role="status">Cargando movimientos…</p>}
          {wallet && !wallet.movimientos.length && <p className={css.estado}>Aún no tienes movimientos.</p>}
          {wallet && wallet.movimientos.length > 0 && (
            <table className={`${css.tabla} ${css.movimientos}`} aria-label="Historial de movimientos">
              <thead><tr><th scope="col">Concepto</th><th scope="col">Fecha</th><th scope="col">Estado</th><th scope="col">Monto</th></tr></thead>
              <tbody>
                {wallet.movimientos.slice(0, verTodos ? undefined : 15).map(m => (
                  <tr key={m.documentId}>
                    <th scope="row" className={css.concepto}>
                      {nombreMov(m)}{m.unidad && ` · unidad ${m.unidad}`}
                      {m.referencia && <small>{m.tipo === 'pasaje' || m.tipo === 'reembolso' ? 'Boleto' : 'Ref.'} {m.referencia}</small>}
                    </th>
                    <td className={css.fecha}><time dateTime={m.fecha}>{fechaCorta(m.fecha)} · {hora(m.fecha)}</time></td>
                    <td className={css.estadoMov}>
                      {m.estado === 'pendiente' ? <StatusChip tono="warn" size="sm">Por confirmar</StatusChip>
                        : m.estado === 'rechazado' ? <StatusChip tono="bad" size="sm">Rechazada</StatusChip>
                        : 'Confirmado'}
                    </td>
                    <td className={css.monto} data-entrada={m.estado === 'confirmado' && m.direccion === 'entrada'}>
                      {m.direccion === 'entrada' ? '+' : '−'}{bs(m.montoBs)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {!verTodos && wallet && wallet.movimientos.length > 15 && (
            <button type="button" className={css.verMas} onClick={() => setVerTodos(true)}>
              Ver los {wallet.movimientos.length - 15} anteriores
            </button>
          )}
        </section>
      </div>

      {recargando && (
        <dialog ref={dialogo} className={css.dialogo} data-formulario={puedeReportar} aria-labelledby="titulo-recarga"
          onCancel={evento => {
            if (reportar.isPending) evento.preventDefault();
            else { setRecargando(false); limpiar(); }
          }}>
          <h2 id="titulo-recarga">Recargar saldo</h2>
          <p className={css.instruccion}>Envía el pago móvil a la cuenta de Butaca y reporta la referencia para confirmar tu recarga.</p>
          <div className={css.cuerpoRecarga}>
            <div className={css.destinatario}>
              {cargandoPagoMovil ? (
                <div style={{ fontSize: 13, color: 'var(--text-faint)', marginBottom: 12 }}>Cargando los datos de pago…</div>
              ) : pagoMovil ? (
                <div style={{ background: 'var(--tint-50)', borderRadius: 'var(--r-14)', padding: '12px 14px', marginBottom: 14, display: 'grid', gridTemplateColumns: 'auto 1fr auto', gap: '6px 12px', alignItems: 'center', fontSize: 14 }}>
                  <span style={{ color: 'var(--text-faint)' }}>Banco</span><strong>{pagoMovil.banco}</strong><span />
                  <span style={{ color: 'var(--text-faint)' }}>Teléfono</span><strong>{pagoMovil.telefono}</strong>
                  <button className={ui.btnGhost} style={{ fontSize: 12 }} onClick={() => copiar(pagoMovil.telefono)}>Copiar</button>
                  <span style={{ color: 'var(--text-faint)' }}>Cédula/RIF</span><strong>{pagoMovil.documento}</strong>
                  <button className={ui.btnGhost} style={{ fontSize: 12 }} onClick={() => copiar(pagoMovil.documento)}>Copiar</button>
                  {pagoMovil.titular && (<><span style={{ color: 'var(--text-faint)' }}>Titular</span><span>{pagoMovil.titular}</span><span /></>)}
                  {pagoMovil.nota && <div style={{ gridColumn: '1 / -1', fontSize: 12, color: 'var(--text-soft)' }}>{pagoMovil.nota}</div>}
                </div>
              ) : (
                // Sin cuenta publicada no hay a dónde pagar: nada que reportar
                <div style={{ background: 'var(--warn-bg)', color: 'var(--warn-text-alert)', borderRadius: 'var(--r-14)', padding: '12px 14px', marginBottom: 14, fontSize: 13 }}>
                  La plataforma todavía no publicó sus datos de pago móvil, así que por ahora no se puede recargar.{' '}
                  <a href={`https://wa.me/${WHATSAPP}?text=${encodeURIComponent('Hola, quiero recargar mi saldo de Butaca En Línea')}`} target="_blank" rel="noreferrer" style={{ fontWeight: 700, color: 'inherit' }}>
                    Escríbenos por WhatsApp
                  </a>
                  .
                </div>
              )}
              {pagoMovil && !cargandoPagoMovil && !metodoDesde && (
                // El banco desde el que paga sale de sus métodos guardados; sin uno, primero lo guarda
                <div style={{ background: 'var(--tint-50)', borderRadius: 'var(--r-14)', padding: '12px 14px', marginBottom: 14, fontSize: 13, color: 'var(--text-soft)' }}>
                  Para reportar la recarga necesitamos saber desde qué Pago Móvil o cuenta pagas. Guárdalo una vez en
                  <strong> Métodos de pago</strong> y no lo escribes más.
                </div>
              )}
            </div>
            {puedeReportar && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                <Field
                  label="Monto (Bs)"
                  inputMode="decimal"
                  placeholder="100,00"
                  value={form.montoBs}
                  onChange={(e) => setForm({ ...form, montoBs: e.target.value })}
                  autoFocus
                />
                <div className={css.camposRecarga}>
                  <Field
                    label="Referencia del pago"
                    value={form.referencia}
                    onChange={(e) => setForm({ ...form, referencia: e.target.value })}
                  />
                  <label className={ui.field}>
                    <span className={ui.fieldLabel}>Pagaste desde</span>
                    <select
                      className={ui.fieldInput}
                      value={metodoDesde?.documentId ?? ''}
                      onChange={(e) => setForm({ ...form, desde: e.target.value })}
                    >
                      {metodosBs.map((m) => (
                        <option key={m.documentId} value={m.documentId}>
                          {m.alias || (m.tipo === 'pago_movil' ? 'Pago Móvil' : 'Transferencia')}{m.banco ? ` · ${m.banco}` : ''}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
                <label className={ui.field}>
                  <span className={ui.fieldLabel}>Captura del pago (opcional, ayuda a verificar más rápido)</span>
                  <input
                    type="file"
                    accept="image/*,application/pdf"
                    className={ui.fieldInput}
                    style={{ padding: '9px 12px', fontSize: 13 }}
                    onChange={(e) => setForm({ ...form, comprobante: e.target.files?.[0] ?? null })}
                  />
                </label>
                {form.comprobante && form.comprobante.type.startsWith('image/') && (
                  <img
                    src={URL.createObjectURL(form.comprobante)}
                    alt="Captura del pago"
                    style={{ maxHeight: 140, maxWidth: '100%', objectFit: 'contain', borderRadius: 'var(--r-10)', border: '1px solid var(--border)', alignSelf: 'flex-start' }}
                  />
                )}
                {error && <div style={{ fontSize: 13, color: 'var(--bad-text)' }}>{error}</div>}
                {!error && !formListo && (
                  <div style={{ fontSize: 12, color: 'var(--text-faint)' }}>
                    {!(montoDe(form.montoBs) > 0) ? 'Escribe el monto que pagaste (en bolívares).' : 'Falta la referencia del pago móvil.'}
                  </div>
                )}
              </div>
            )}
          </div>
          <div className={css.botones}>
            <button className={ui.btnSecondary} disabled={reportar.isPending} onClick={() => { setRecargando(false); limpiar(); }}>
              {puedeReportar ? 'Cancelar' : 'Cerrar'}
            </button>
            {puedeReportar ? (
              <button className={ui.btnPrimary} disabled={!formListo || reportar.isPending} onClick={() => reportar.mutate()}>
                {reportar.isPending ? 'Reportando…' : 'Reportar recarga'}
              </button>
            ) : pagoMovil && !cargandoPagoMovil ? (
              <button type="button" className={ui.btnPrimary} onClick={() => {
                dialogo.current?.close();
                setRecargando(false);
                limpiar();
                mostrarMetodos();
              }}>
                Ir a métodos de pago
              </button>
            ) : null}
          </div>
        </dialog>
      )}
    </PaginaPasajero>
  );
}
