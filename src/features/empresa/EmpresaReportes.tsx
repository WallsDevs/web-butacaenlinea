import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { getReportesEmpresa, type ReportesEmpresa } from '../../lib/api/endpoints';
import { ApiError } from '../../lib/api/client';
import { bolivares } from '../../lib/urbano';
import { useAuth } from '../../stores/auth';
import { SkeletonFilas } from '../../components/ui/Skeleton';
import { Field } from '../../components/ui/Field';
import { EncabezadoPantalla } from '../../components/ui/EncabezadoPantalla';
import { StatusChip } from '../../components/ui/StatusChip';
import { EstadoFinanzas } from './EstadoFinanzas';
import styles from '../flota/flota.module.css';
import css from './FinanzasLinea.module.css';

const NOMBRE_CLAVE: Record<string, string> = {
  web: 'Venta web',
  wallet: 'Saldo Butaca',
  pos: 'Taquilla',
  efectivo_bs: 'Efectivo Bs',
  efectivo_usd: 'Efectivo USD',
  pago_movil: 'Pago Móvil',
  transferencia: 'Transferencia',
  punto_venta: 'Punto de venta',
  tarjeta_cop: 'Pesos COP',
  zelle: 'Zelle',
  qr: 'Código QR',
  nfc: 'Tarjeta NFC',
};

const diaCaracas = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Caracas' });
const decimales = new Intl.NumberFormat('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const dolares = (monto: number) => '$ ' + decimales.format(monto);
const etiqueta = (clave: string) => NOMBRE_CLAVE[clave] ?? clave;

type Abordo = NonNullable<ReportesEmpresa['aBordo']>;
type Fila = ReportesEmpresa['porDia'][number] | Abordo['porDia'][number] | Abordo['porConductor'][number];

function Tabla({ titulo, filas, nombre }: {
  titulo: string;
  filas: Fila[];
  nombre?: (clave: string) => string;
}) {
  return (
    <div className={css.panel}>
      <div className={css.cabecera}><h3 className={css.titulo}>{titulo}</h3></div>
      <table aria-label={titulo} className={css.tabla}>
        <tbody>
          {filas.map((f) => (
            <tr key={'conductorId' in f ? f.conductorId ?? 'sin-identificar' : f.clave}>
              <td>{nombre ? nombre(f.clave) : f.clave}</td>
              <td>{'pasajes' in f ? `${f.pasajes} ${f.pasajes === 1 ? 'pasaje' : 'pasajes'}` : `${f.boletos} ${f.boletos === 1 ? 'boleto' : 'boletos'}`}</td>
              <td className={css.importe}><strong>{'cobradoBs' in f ? bolivares(f.cobradoBs) : dolares(f.totalUsd)}</strong></td>
            </tr>
          ))}
          {!filas.length && <tr><td colSpan={3}>Sin ventas en el período.</td></tr>}
        </tbody>
      </table>
    </div>
  );
}

function ReporteAbordo({ datos, reintentar }: { datos?: Abordo; reintentar: () => void }) {
  return (
    <section aria-labelledby="titulo-pasajes-abordo" className={css.grupoReporte}>
      <div className={css.panel}>
        <header className={css.cabecera}><h2 id="titulo-pasajes-abordo">Pasajes a bordo</h2></header>
        {!datos ? <EstadoFinanzas icono="reportes" mensaje="El detalle de cobros a bordo aún no está disponible." reintentar={reintentar} /> :
          datos.pasajes === 0 ? <EstadoFinanzas icono="flota" mensaje="Sin pasajes a bordo en el período." /> : (
            <>
              <dl className={css.cifrasReporte}>
                <div>
                  <dt>Pasajes cobrados</dt><dd>{datos.pasajes}</dd>
                  <dd className={css.detalleCantidad}>
                    {`${datos.urbanos} ${datos.urbanos === 1 ? 'urbano' : 'urbanos'} · ${datos.extraurbanos} ${datos.extraurbanos === 1 ? 'extraurbano' : 'extraurbanos'}`}
                  </dd>
                </div>
                <div><dt>Total cobrado</dt><dd>{bolivares(datos.cobradoBs)}</dd></div>
                <div><dt>Acreditado a la línea</dt><dd>{bolivares(datos.lineaBs)}</dd></div>
              </dl>
              <dl className={css.repartoReporte}>
                <div><dt>Al conductor</dt><dd>{bolivares(datos.conductorBs)}</dd></div>
                <div><dt>Al propietario</dt><dd>{bolivares(datos.propietarioBs)}</dd></div>
                <div><dt>Comisión Butaca</dt><dd>{bolivares(datos.comisionBs)}</dd></div>
              </dl>
            </>
          )}
      </div>
      {datos && datos.pasajes > 0 && (
        <div className={css.desglosesAbordo}>
          <Tabla titulo="Por día" filas={datos.porDia} />
          <Tabla titulo="Por método de pago" filas={datos.porMetodo} nombre={etiqueta} />
          <Tabla titulo="Por conductor" filas={datos.porConductor} />
        </div>
      )}
    </section>
  );
}

function ReporteBoletos({ datos }: { datos: ReportesEmpresa }) {
  const { totales, liquidaciones } = datos;
  return (
    <section aria-labelledby="titulo-boletos-viaje" className={css.grupoReporte}>
      <div className={css.panel}>
        <header className={css.cabecera}><h2 id="titulo-boletos-viaje">Boletos de viaje</h2></header>
        {totales.boletos || totales.anulados ? (
          <dl className={css.cifrasReporte}>
            <div><dt>Boletos vendidos</dt><dd>{totales.boletos}</dd></div>
            <div><dt>Ventas de boletos</dt><dd>{dolares(totales.totalUsd)}</dd></div>
            <div><dt>Anulaciones</dt><dd>{totales.anulados}</dd></div>
            <div><dt>Comisión Butaca</dt><dd>{dolares(totales.comisionUsd)}</dd></div>
          </dl>
        ) : <EstadoFinanzas icono="boletos" mensaje="Sin boletos de viaje vendidos en el período." />}
      </div>

      {totales.boletos > 0 && (
        <div className={css.informes}>
          <Tabla titulo="Por día" filas={datos.porDia} />
          <Tabla titulo="Por canal" filas={datos.porCanal} nombre={etiqueta} />
          <Tabla titulo="Por método de pago" filas={datos.porMetodo} nombre={etiqueta} />
          <Tabla titulo="Por cajero" filas={datos.porCajero} />
        </div>
      )}

      {(totales.boletos > 0 || liquidaciones.length > 0) && (
        <section className={css.panel}>
          <div className={css.cabecera}><h3 className={css.titulo}>Liquidaciones de comisión de boletos</h3></div>
          <table className={`${css.tabla} ${css.fichas}`} aria-label="Liquidaciones de comisión de boletos">
            <thead>
              <tr><th>Fecha</th><th>Boletos</th><th>Ventas</th><th>Comisión</th><th>Estado</th></tr>
            </thead>
            <tbody>
              {liquidaciones.map((l) => (
                <tr key={l.documentId}>
                  <td data-label="Fecha">{l.fecha}</td>
                  <td data-label="Boletos">{l.boletos}</td>
                  <td data-label="Ventas">{dolares(l.ventasUsd)}</td>
                  <td data-label="Comisión">{dolares(l.comisionUsd)}</td>
                  <td data-label="Estado">
                    {l.estado === 'cobrada' ? (
                      <StatusChip tono="ok" size="sm">Cobrada</StatusChip>
                    ) : l.estado === 'retenida' ? (
                      <StatusChip tono="ok" size="sm">Retenida por Butaca</StatusChip>
                    ) : (
                      <StatusChip tono="warn" size="sm">Pendiente</StatusChip>
                    )}
                  </td>
                </tr>
              ))}
              {!liquidaciones.length && <tr><td colSpan={5}>Sin liquidaciones en el período.</td></tr>}
            </tbody>
          </table>
        </section>
      )}
    </section>
  );
}

export default function EmpresaReportes() {
  const usuario = useAuth(s => s.usuario);
  const [desde, setDesde] = useState(() => diaCaracas.format(Date.now() - 6 * 24 * 3600 * 1000));
  const [hasta, setHasta] = useState(() => diaCaracas.format(Date.now()));
  const periodoValido = Boolean(desde && hasta && desde <= hasta);
  const { data, isPending, isPaused, error, refetch } = useQuery({
    queryKey: ['empresa-reportes', usuario?.id, usuario?.linea?.documentId, desde, hasta],
    queryFn: () => getReportesEmpresa(desde, hasta),
    retry: 1,
    enabled: periodoValido,
  });

  return (
    <div className={`${styles.contenido} ${css.superficie}`}>
      <EncabezadoPantalla titulo="Reportes" descripcion="Consulta los pasajes a bordo y los boletos de viaje vendidos en el período que elijas." />
      <section className={css.panel} aria-label="Período del reporte">
        <div className={css.filtros}>
          <Field label="Desde" type="date" max={hasta || undefined} value={desde} onChange={(e) => setDesde(e.target.value)} />
          <Field label="Hasta" type="date" min={desde || undefined} value={hasta} onChange={(e) => setHasta(e.target.value)} />
        </div>
        {!periodoValido && <EstadoFinanzas icono="reportes" mensaje="Elige un período válido." detalle="La fecha final debe ser igual o posterior a la inicial." />}
      </section>
      {!periodoValido ? null : error || isPaused ? (
        <EstadoFinanzas icono="reportes" mensaje="No se pudo calcular el reporte."
          detalle={error instanceof ApiError && error.status === 401 ? 'Tu sesión venció. Vuelve a ingresar.'
            : error instanceof ApiError && error.code === 'modulo_no_contratado' ? 'Tu contrato no incluye reportes de venta.'
            : isPaused || error instanceof ApiError && error.status === 0 ? 'Revisa tu conexión e inténtalo de nuevo.'
            : `Error del servidor (${error instanceof ApiError ? error.code : String(error)}).`}
          reintentar={() => void refetch()} />
      ) : isPending || !data ? (
        <>
          <section className={css.panel}><div className={css.cabecera}><h2>Pasajes a bordo</h2></div>
            <SkeletonFilas mensaje="Cargando reporte de pasajes a bordo" columnas={4} /></section>
          <section className={css.panel}><div className={css.cabecera}><h2>Boletos de viaje</h2></div>
            <SkeletonFilas mensaje="Cargando reporte de boletos" columnas={4} /></section>
        </>
      ) : (
        <>
          <ReporteAbordo datos={data.aBordo} reintentar={() => void refetch()} />
          <ReporteBoletos datos={data} />
        </>
      )}
    </div>
  );
}
