import { Fragment, useState } from 'react';
import { SkeletonFilas } from '../../components/ui/Skeleton';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { getMisFacturas, reportarPagoFactura, type Factura } from '../../lib/api/endpoints';
import { ApiError } from '../../lib/api/client';
import { useModulos } from '../../lib/useModulos';
import { fechaConAnio, fechaCorta } from '../../lib/time';
import { StatusChip } from '../../components/ui/StatusChip';
import ui from '../../components/ui/ui.module.css';
import { EncabezadoPantalla } from '../../components/ui/EncabezadoPantalla';
import styles from '../flota/flota.module.css';
import css from './FinanzasLinea.module.css';
import { EstadoFinanzas } from './EstadoFinanzas';
import { Field } from '../../components/ui/Field';
import { CHIP_ESTADO, nombreDePeriodo } from '../../lib/facturas';
import { useAuth } from '../../stores/auth';

const usd = (n: number) => `$ ${n.toLocaleString('es-VE', { minimumFractionDigits: 2 })}`;
const bs = (n: number) => `Bs ${n.toLocaleString('es-VE', { maximumFractionDigits: 2 })}`;
const dia = (iso: string) => fechaConAnio(`${iso}T12:00:00`);
const NOMBRE_PLAN = { mantenimiento: 'Mantenimiento', venta: 'Solo boletería', completo: 'Full', personalizado: 'Personalizado' } as const;
const NOMBRE_MODULO: Record<string, string> = { flota: 'Flota y personal', mantenimiento: 'Mantenimiento', boleteria: 'Boletería', taquilla: 'Taquilla', equipaje: 'Equipaje', urbano: 'Urbano por QR' };

/** Lo que la empresa tiene contratado: plan, módulos, cómo paga y hasta cuándo. */
function MiContratoCard() {
  const { contrato, vencido } = useModulos();
  if (!contrato) return null;
  const porBus = contrato.modulos.includes('mantenimiento');
  const comision = contrato.modulos.some((m) => m !== 'flota' && m !== 'mantenimiento');
  return (
    <aside className={`${css.caja} ${css.contrato}`} aria-label="Mi contrato" style={{ borderInlineStartColor: vencido ? 'var(--bad-text)' : undefined }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
        <h2 className={css.cabeceraContrato}>Mi contrato</h2>
        <strong>{NOMBRE_PLAN[contrato.plan]}</strong>
        {vencido ? (
          <StatusChip tono="bad" size="sm">Vencido el {contrato.venceEn ? dia(contrato.venceEn) : ''}</StatusChip>
        ) : contrato.estado === 'por_vencer' ? (
          <StatusChip tono="warn" size="sm">Vence en {contrato.diasRestantes} {contrato.diasRestantes === 1 ? 'día' : 'días'}</StatusChip>
        ) : contrato.venceEn ? (
          <StatusChip tono="ok" size="sm">Hasta el {dia(contrato.venceEn)}</StatusChip>
        ) : (
          <StatusChip tono="ok" size="sm">Indefinido</StatusChip>
        )}
      </div>
      {contrato.central && <p style={{ marginTop: 8 }}>Contrato y facturación a cargo de {contrato.central.nombre}.</p>}
      {/* Módulos como chips, y las condiciones de cobro como datos sueltos: antes era una sola línea corrida */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 12 }}>
        {contrato.modulos.map((m) => (
          <span key={m} style={{ fontSize: 12, fontWeight: 600, padding: '4px 10px', borderRadius: 999, background: 'var(--tint-50)', color: 'var(--blue-700, var(--blue-600))' }}>
            {NOMBRE_MODULO[m] ?? m}
          </span>
        ))}
      </div>
      {(comision || porBus) && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px 28px', marginTop: 14 }}>
          {comision && (
            <div>
              <div style={{ fontSize: 12, color: 'var(--text-faint)' }}>Comisión de la plataforma</div>
              <div style={{ fontSize: 15, fontWeight: 700 }}>{contrato.comisionPct} % <span style={{ fontWeight: 500, color: 'var(--text-soft)' }}>por pasaje</span></div>
            </div>
          )}
          {porBus && (
            <>
              <div>
                <div style={{ fontSize: 12, color: 'var(--text-faint)' }}>Tarifa de Mantenimiento</div>
                <div style={{ fontSize: 15, fontWeight: 700 }}>{usd(contrato.montoBusUsd)} <span style={{ fontWeight: 500, color: 'var(--text-soft)' }}>por bus al mes</span></div>
              </div>
              <div>
                <div style={{ fontSize: 12, color: 'var(--text-faint)' }}>Días de gracia</div>
                <div style={{ fontSize: 15, fontWeight: 700 }}>{contrato.diasGracia}</div>
              </div>
            </>
          )}
        </div>
      )}
      {vencido && (
        <div style={{ fontSize: 13, color: 'var(--bad-text)', marginTop: 12, lineHeight: 1.6 }}>
          Para renovar, comuníquese con Butaca En Línea: mientras tanto el acceso a los módulos y la venta de sus salidas están cerrados; sus datos siguen intactos.
        </div>
      )}
    </aside>
  );
}

/**
 * Las facturas de la empresa por los módulos de cobro fijo (Mantenimiento).
 * Paga por su canal y reporta aquí la referencia; la plataforma la verifica.
 * Una factura vencida suspende el módulo hasta que el pago se verifique — los
 * datos siguen ahí, solo se cierra el acceso.
 */
export default function EmpresaFacturas({ titular = 'empresa' }: { titular?: 'empresa' | 'central' }) {
  const queryClient = useQueryClient();
  const usuarioId = useAuth(s => s.usuario?.id);
  const [formulario, setFormulario] = useState<Record<string, { referencia: string; banco: string }>>({});
  const [abierta, setAbierta] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const { data: facturas, isLoading, isError, refetch } = useQuery({ queryKey: ['mis-facturas', titular, usuarioId], queryFn: () => getMisFacturas(titular) });

  const reportar = useMutation({
    mutationFn: ({ id }: { id: string }) =>
      reportarPagoFactura(id, formulario[id]?.referencia ?? '', formulario[id]?.banco || undefined, titular),
    onSuccess: () => {
      setAbierta(null);
      setError(null);
      queryClient.invalidateQueries({ queryKey: ['mis-facturas'] });
      queryClient.invalidateQueries({ queryKey: ['mi-contrato'] });
    },
    onError: (e) =>
      setError(
        e instanceof ApiError && e.code === 'referencia_invalida'
          ? 'La referencia debe tener entre 4 y 100 caracteres.'
          : 'No se pudo reportar el pago. Intente de nuevo.'
      ),
  });

  const vencidas = (facturas ?? []).filter((f) => f.estado === 'vencida');
  const pendientes = (facturas ?? []).filter((f) => f.estado === 'pendiente' || f.estado === 'vencida');
  const totalPendiente = pendientes.reduce((s, f) => s + f.montoUsd, 0);

  return (
    <div className={`${styles.contenido} ${css.superficie}`}>
      <EncabezadoPantalla
        titulo="Facturas"
        chip={totalPendiente > 0 && <StatusChip tono="warn">{usd(totalPendiente)} por pagar</StatusChip>}
        descripcion="Tu contrato con Butaca En Línea y las facturas de los módulos de cobro fijo."
      />

      {vencidas.length > 0 && (
        <div className={`${styles.alerta} ${styles.alertaBad}`} style={{ marginBottom: 16 }}>
          <div className={styles.alertaTitulo}>Mantenimiento suspendido por una factura vencida</div>
          <div className={styles.alertaNota}>
            Sus datos siguen intactos. El acceso se reabre cuando la plataforma verifique el pago: reporte la
            referencia abajo.
          </div>
        </div>
      )}

      <div className={css.facturacion}>
        <section className={css.panel}>
          <div className={css.cabecera}><div>
            <h2>Facturación mensual</h2>
            <p>Reporta la referencia del pago para que Butaca pueda verificarlo.</p>
          </div></div>
          {isError ? <EstadoFinanzas icono="facturas" mensaje="No se pudieron cargar las facturas." reintentar={() => void refetch()} /> :
            isLoading ? <SkeletonFilas mensaje="Cargando facturas" columnas={4} /> :
            !facturas?.length ? <EstadoFinanzas icono="facturas" mensaje="Aún no hay facturas" detalle="Se emiten el primer día de cada mes por las unidades activas de Mantenimiento." /> :
            <table className={`${css.tabla} ${css.fichas}`} aria-label={titular === 'central' ? 'Facturas de la central' : 'Facturas de la línea'}>
              <thead>
                <tr>
                  <th>Mes</th>
                  <th>Buses</th>
                  <th>Monto</th>
                  <th>Vence</th>
                  <th>Estado</th>
                  <th aria-label="Acciones"></th>
                </tr>
              </thead>
              <tbody>
                {facturas.map((f: Factura) => {
                  const chip = CHIP_ESTADO[f.estado];
                  const puedePagar = f.estado === 'pendiente' || f.estado === 'vencida';
                  const campos = formulario[f.documentId] ?? { referencia: '', banco: '' };
                  return (
                    <Fragment key={f.documentId}>
                      <tr>
                        <td data-label="Mes" style={{ textTransform: 'capitalize' }}>{nombreDePeriodo(f.periodo)}</td>
                        <td data-label="Buses">
                          {f.buses} <span style={{ fontSize: 12, color: 'var(--text-faint)' }}>× {usd(f.montoBusUsd)}</span>
                        </td>
                        <td data-label="Monto">
                          {usd(f.montoUsd)}
                          <div style={{ fontWeight: 400, fontSize: 12, color: 'var(--text-faint)' }}>
                            {bs(f.montoBs)} · tasa {f.tasaBs.toLocaleString('es-VE', { maximumFractionDigits: 2 })}
                          </div>
                        </td>
                        <td data-label="Vence" style={{ color: f.estado === 'vencida' ? 'var(--red-600, #DC2626)' : 'var(--text-soft)' }}>
                          {fechaConAnio(`${f.venceEn}T12:00:00`)}
                        </td>
                        <td data-label="Estado">
                          <StatusChip tono={chip.tono} size="sm">{chip.texto}</StatusChip>
                          {f.estado === 'por_verificar' && (
                            <div style={{ fontSize: 12, color: 'var(--text-soft)', marginTop: 2 }}>
                              Ref. {f.referencia}
                              {f.banco ? ` · ${f.banco}` : ''} — en revisión
                            </div>
                          )}
                          {f.estado === 'pagada' && f.verificadaEn && (
                            <div style={{ fontSize: 12, color: 'var(--text-faint)', marginTop: 2 }}>
                              Verificada el {fechaCorta(f.verificadaEn)}
                            </div>
                          )}
                          {f.notaRechazo && puedePagar && (
                            <div style={{ fontSize: 11, color: 'var(--red-600, #DC2626)', marginTop: 2 }}>
                              Devuelta: {f.notaRechazo}
                            </div>
                          )}
                        </td>
                        <td>
                          {titular === 'central' && Boolean(f.detalle?.length) && <details>
                            <summary>Unidades facturadas</summary>
                            <ul>{f.detalle?.map(u => <li key={u.documentId}>{u.linea} · {u.numero}</li>)}</ul>
                          </details>}
                          {puedePagar && <button type="button" className={css.enlace} aria-expanded={abierta === f.documentId}
                            disabled={reportar.isPending}
                            onClick={() => { setAbierta(abierta === f.documentId ? null : f.documentId); setError(null); }}>Reportar pago</button>}
                        </td>
                      </tr>
                      {abierta === f.documentId && puedePagar && (
                        <tr><td colSpan={6} className={css.edicion}>
                          <form className={css.formFactura} onSubmit={(e) => { e.preventDefault(); reportar.mutate({ id: f.documentId }); }}>
                            <Field label="Referencia del pago" required maxLength={100} minLength={4} autoFocus value={campos.referencia}
                              onChange={(e) => setFormulario(x => ({ ...x, [f.documentId]: { ...campos, referencia: e.target.value } }))} />
                            <Field label="Banco (opcional)" value={campos.banco}
                              onChange={(e) => setFormulario(x => ({ ...x, [f.documentId]: { ...campos, banco: e.target.value } }))} />
                            <button type="button" className={ui.btnSecondary} disabled={reportar.isPending} onClick={() => { setAbierta(null); setError(null); }}>Cancelar</button>
                            <button type="submit" className={ui.btnPrimary} disabled={reportar.isPending || campos.referencia.trim().length < 4}>
                              {reportar.isPending ? 'Enviando…' : 'Enviar referencia'}
                            </button>
                          </form>
                          {error && <p role="alert" style={{ color: 'var(--bad-text)' }}>{error}</p>}
                        </td></tr>
                      )}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>}
        </section>
        {titular === 'empresa' && <MiContratoCard />}
      </div>
    </div>
  );
}
