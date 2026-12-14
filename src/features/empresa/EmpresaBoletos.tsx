import { useState } from 'react';
import { SkeletonFilas } from '../../components/ui/Skeleton';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { anularBoleto, buscarBoletos } from '../../lib/api/endpoints';
import { hora, fechaCorta, hoyISO } from '../../lib/time';
import { Field } from '../../components/ui/Field';
import { EncabezadoPantalla } from '../../components/ui/EncabezadoPantalla';

import { StatusChip } from '../../components/ui/StatusChip';
import ui from '../../components/ui/ui.module.css';
import styles from '../flota/flota.module.css';
import css from './FinanzasLinea.module.css';
import { EstadoFinanzas } from './EstadoFinanzas';
import { DialogoGestion } from './DialogoGestion';

const fmt = (monto: number, moneda: string) =>
  moneda === 'USD'
    ? `$ ${monto.toLocaleString('es-VE', { minimumFractionDigits: 2 })}`
    : moneda === 'COP'
      ? `$ ${Math.round(monto).toLocaleString('es-CO')} COP`
      : `Bs ${monto.toLocaleString('es-VE', { minimumFractionDigits: 2 })}`;

/**
 * Boletos de la empresa: búsqueda y anulación. La anulación queda auditada y
 * el registro original jamás se borra — solo se libera el puesto.
 */
export default function EmpresaBoletos() {
  const queryClient = useQueryClient();
  const [folio, setFolio] = useState('');
  const [fecha, setFecha] = useState(hoyISO());
  const [anulando, setAnulando] = useState<string | null>(null);
  const [motivo, setMotivo] = useState('');
  const [aviso, setAviso] = useState<string | null>(null);

  const { data: boletos, isLoading, isError, refetch } = useQuery({
    queryKey: ['empresa-boletos', folio, fecha],
    queryFn: () => buscarBoletos({ folio: folio || undefined, fecha: folio ? undefined : fecha }),
  });

  const anular = useMutation({
    mutationFn: (id: string) => anularBoleto(id, motivo),
    onSuccess: (r) => {
      queryClient.invalidateQueries({ queryKey: ['empresa-boletos'] });
      queryClient.invalidateQueries({ queryKey: ['wallet-linea'] });
      setAnulando(null);
      setMotivo('');
      setAviso(
        r.estadoPago === 'reembolsado'
          ? `Boleto ${r.folio} anulado. Se devolvieron Bs ${(r.devueltoBs ?? 0).toLocaleString('es-VE', { minimumFractionDigits: 2 })} al saldo del pasajero con cargo al saldo de la línea.`
          : r.estadoPago === 'reembolso_pendiente'
            ? `Boleto ${r.folio} anulado. Se pagó por Pago Móvil o Zelle: queda en «Reembolsos pendientes» para devolverlo por el mismo medio.`
            : `Boleto ${r.folio} anulado. Si se cobró en taquilla, devuelve el dinero en la caja.`
      );
    },
  });

  return (
    <div className={`${styles.contenido} ${css.superficie}`}>
      <EncabezadoPantalla
        titulo="Boletos"
        descripcion="Consulta los boletos por folio o fecha y gestiona las anulaciones."
      />

      <section className={css.panel} aria-label="Consulta de boletos">
        <div className={css.filtros}>
          <Field label="Buscar por folio" value={folio} onChange={(e) => setFolio(e.target.value)} placeholder="Ej. C02-000410" />
          <Field label="Fecha de venta" type="date" value={fecha} onChange={(e) => setFecha(e.target.value)} disabled={Boolean(folio)} />
          {folio && <button className={css.enlace} onClick={() => setFolio('')}>Limpiar búsqueda</button>}
        </div>
        {isError ? <EstadoFinanzas icono="boletos" mensaje="No se pudieron cargar los boletos." reintentar={() => void refetch()} /> :
          isLoading ? <SkeletonFilas mensaje="Cargando boletos" columnas={5} /> :
          !boletos?.length ? <EstadoFinanzas icono="boletos" mensaje={folio ? 'Sin coincidencias para ese folio' : 'Sin boletos para esta fecha'} detalle="Prueba con otro folio o cambia la fecha." /> :
        <table className={`${css.tabla} ${css.fichas}`} aria-label="Boletos encontrados">
          <thead>
            <tr>
              <th>Folio</th>
              <th>Pasajero</th>
              <th>Salida</th>
              <th>Canal</th>
              <th style={{ textAlign: 'right' }}>Cobrado</th>
              <th>Estado</th>
              <th aria-label="Acciones"></th>
            </tr>
          </thead>
          <tbody>
            {(boletos ?? []).map((b) => (
              <tr key={b.documentId}>
                <td data-label="Folio">{b.folio}</td>
                <td data-label="Pasajero">
                  {b.pasajeroNombre}
                  <small>Puesto {b.asientoId}</small>
                </td>
                <td data-label="Salida">
                  {b.salida ? `${fechaCorta(b.salida.fechaHoraSalida)} ${hora(b.salida.fechaHoraSalida)} · ${b.salida.ruta?.destino ?? ''}` : '—'}
                </td>
                <td data-label="Canal">{b.canal === 'web' ? 'Web' : 'Taquilla'}</td>
                <td data-label="Cobrado" className={css.importe}><strong>{fmt(b.montoCobrado, b.monedaPago)}</strong></td>
                <td data-label="Estado">
                  {b.estado === 'anulado' ? (
                    <StatusChip tono="bad" size="sm">Anulado</StatusChip>
                  ) : b.estado === 'abordado' ? (
                    <StatusChip tono="ok" size="sm">Abordado</StatusChip>
                  ) : b.estado === 'no_show' ? (
                    <StatusChip tono="neutral" size="sm">No se presentó</StatusChip>
                  ) : b.estadoPago === 'por_verificar' ? (
                    <StatusChip tono="warn" size="sm">Pago por verificar</StatusChip>
                  ) : (
                    <StatusChip tono="neutral" size="sm">Emitido</StatusChip>
                  )}
                </td>
                <td>
                  {b.estado === 'emitido' && (
                    <button
                      className={css.anular}
                      aria-label={`Anular boleto ${b.folio}`}
                      onClick={() => { setMotivo(''); anular.reset(); setAnulando(b.documentId); }}
                    >
                      Anular
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>}
      </section>

      {aviso && (
        <div role="status" className={ui.card} style={{ marginTop: 14, padding: '12px 16px', fontSize: 14, display: 'flex', gap: 12, alignItems: 'center' }}>
          <span style={{ flex: 1 }}>{aviso}</span>
          <button className={ui.btnSecondary} onClick={() => setAviso(null)}>Entendido</button>
        </div>
      )}

      {anulando && (
        <DialogoGestion titulo="anular-titulo" cerrar={() => { if (!anular.isPending) setAnulando(null); }}>
          <h2 id="anular-titulo">Anular boleto {boletos?.find((b) => b.documentId === anulando)?.folio}</h2>
          <p style={{ fontSize: 13, color: 'var(--text-soft)', marginTop: 4 }}>
            Se liberará el puesto y se registrará la anulación con tu usuario. Si el pasajero pagó con su saldo, recibirá allí la devolución.
          </p>
          <div style={{ marginTop: 14 }}>
            <Field label="Motivo de la anulación" value={motivo} onChange={(e) => setMotivo(e.target.value)} autoFocus />
          </div>
          <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', marginTop: 16 }}>
            <button className={ui.btnSecondary} disabled={anular.isPending} onClick={() => setAnulando(null)}>
              Cancelar
            </button>
            <button
              className={ui.btnPrimary}
              style={{ background: 'var(--bad-text)' }}
              disabled={motivo.trim().length < 4 || anular.isPending}
              onClick={() => anular.mutate(anulando)}
            >
              {anular.isPending ? 'Anulando…' : 'Anular boleto'}
            </button>
          </div>
          {anular.isError && <p role="alert" style={{ color: 'var(--bad-text)', marginTop: 12 }}>No se pudo anular el boleto. Revisa su estado e intenta de nuevo.</p>}
        </DialogoGestion>
      )}
    </div>
  );
}
