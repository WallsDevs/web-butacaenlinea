import { urlMedia } from '../../lib/api/client';
import { SkeletonFilas } from '../../components/ui/Skeleton';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { getBoletosPorVerificar, getReembolsos, marcarReembolsado } from '../../lib/api/endpoints';
import { useAuth } from '../../stores/auth';
import { hora, fechaCorta } from '../../lib/time';
import { StatusChip } from '../../components/ui/StatusChip';
import { EncabezadoPantalla } from '../../components/ui/EncabezadoPantalla';

import ui from '../../components/ui/ui.module.css';
import marco from '../flota/flota.module.css';
import css from '../empresa/FinanzasLinea.module.css';
import { EstadoFinanzas } from '../empresa/EstadoFinanzas';
import type { BoletoPorVerificar, BoletoReembolso } from '../../lib/api/types';

const NOMBRE_METODO: Record<string, string> = {
  pago_movil: 'Pago Móvil',
  transferencia: 'Transferencia',
  zelle: 'Zelle',
  wallet: 'Saldo Butaca',
  tarjeta_cop: 'Tarjeta COP',
};

const fmt = (monto: number, moneda: string) =>
  moneda === 'USD'
    ? `$ ${monto.toLocaleString('es-VE', { minimumFractionDigits: 2 })}`
    : moneda === 'COP'
      ? `$ ${Math.round(monto).toLocaleString('es-CO')} COP`
      : `Bs ${monto.toLocaleString('es-VE', { minimumFractionDigits: 2 })}`;

function DatosPago({ boleto }: { boleto: BoletoPorVerificar | BoletoReembolso }) {
  return <>
    <td data-label="Pasajero">{boleto.pasajeroNombre}
      <small>{boleto.folio}{'asientoId' in boleto && boleto.asientoId && ` · Puesto ${boleto.asientoId}`}</small>
      {'anuladoEn' in boleto && <small>{boleto.pasajeroTelefono || 'Sin teléfono registrado'}</small>}
    </td>
    <td data-label="Salida">{boleto.salida?.destino || '—'}
      {boleto.salida && <small>{fechaCorta(boleto.salida.fechaHoraSalida)} · {hora(boleto.salida.fechaHoraSalida)}</small>}
    </td>
    <td data-label="Pago"><strong>{fmt(boleto.montoCobrado, boleto.monedaPago)}</strong><small>{NOMBRE_METODO[boleto.metodoPago] ?? boleto.metodoPago}</small></td>
    <td data-label="Referencia">{boleto.referenciaPago || '—'}
      {'comprobanteUrl' in boleto && boleto.comprobanteUrl && <small><a href={urlMedia(boleto.comprobanteUrl) ?? undefined} target="_blank" rel="noreferrer">Ver comprobante</a></small>}
    </td>
  </>;
}

/**
 * Pagos de la línea. Toda la plata de lo vendido en línea entra a Butaca, que
 * verifica los pagos contra su banco: aquí la línea solo ve qué boletos están
 * en revisión. Al confirmarse, el neto le llega a su wallet. Lo que sí hace la
 * línea: devolver en su caja lo cobrado en taquilla de una salida cancelada.
 */
export default function VerificacionPagos() {
  const queryClient = useQueryClient();

  const { data: pendientes, isLoading, isError, refetch } = useQuery({
    queryKey: ['por-verificar'],
    queryFn: getBoletosPorVerificar,
    refetchInterval: 30000,
  });

  const esEmpresa = useAuth((s) => s.usuario)?.role?.type === 'empresa';
  const { data: reembolsos, isError: errorReembolsos, refetch: recargarReembolsos } = useQuery({
    queryKey: ['reembolsos'],
    queryFn: getReembolsos,
    enabled: esEmpresa,
  });
  const reembolsar = useMutation({
    mutationFn: (id: string) => marcarReembolsado(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['reembolsos'] }),
  });

  return (
    <div className={`${marco.contenido} ${css.superficie}`}>
      <EncabezadoPantalla titulo="Pagos" descripcion="Consulta la verificación de las ventas en línea y registra las devoluciones de tu taquilla." />

      {esEmpresa && errorReembolsos && <section className={css.panel}><EstadoFinanzas icono="pagos" mensaje="No se pudieron cargar los reembolsos." reintentar={() => void recargarReembolsos()} /></section>}
      {esEmpresa && Boolean(reembolsos?.length) && (
        <section className={css.panel}>
          <div className={css.cabecera}>
            <div>
              <h2>Reembolsos pendientes</h2>
              <p>Contacta al pasajero y devuelve el importe por el medio de pago original antes de registrarlo aquí.</p>
            </div>
            <StatusChip tono="warn">{reembolsos!.length} por devolver</StatusChip>
          </div>
          <table className={`${css.tabla} ${css.fichas}`} aria-label="Reembolsos pendientes">
            <thead><tr><th>Pasajero</th><th>Salida</th><th>Pago</th><th>Referencia</th><th aria-label="Acciones" /></tr></thead>
            <tbody>{reembolsos!.map(b => (
              <tr key={b.documentId}>
                <DatosPago boleto={b}/>
                <td>
                  <button className={ui.btnSecondary} disabled={reembolsar.isPending} onClick={() => {
                    if (confirm(`¿Confirmas que ya devolviste ${fmt(b.montoCobrado, b.monedaPago)} a ${b.pasajeroNombre}?`)) reembolsar.mutate(b.documentId);
                  }}>Marcar reembolsado</button>
                </td>
              </tr>
            ))}</tbody>
          </table>
          {reembolsar.isError && <p className={css.cabecera} role="alert">No se pudo registrar la devolución. Inténtalo de nuevo.</p>}
        </section>
      )}

      <section className={css.panel}>
        <div className={css.cabecera}>
          <div><h2>Pagos en revisión</h2><p>Butaca verifica el comprobante y acredita el neto en el saldo de la línea.</p></div>
          {!!pendientes?.length && <StatusChip tono="warn">{pendientes.length} en revisión</StatusChip>}
        </div>
        {isError ? <EstadoFinanzas icono="pagos" mensaje="No se pudieron cargar los pagos." reintentar={() => void refetch()} /> :
          isLoading ? <SkeletonFilas mensaje="Cargando pagos en revisión" columnas={4} /> :
          !pendientes?.length ? <EstadoFinanzas icono="cierre" mensaje="No hay pagos en revisión." /> :
          <table className={`${css.tabla} ${css.fichas}`} aria-label="Pagos en revisión">
            <thead><tr><th>Pasajero</th><th>Salida</th><th>Pago</th><th>Referencia</th></tr></thead>
            <tbody>{pendientes.map(b => <tr key={b.documentId}><DatosPago boleto={b}/></tr>)}</tbody>
          </table>}
      </section>
    </div>
  );
}
