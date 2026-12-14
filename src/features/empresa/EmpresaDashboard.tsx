import { useState } from 'react';
import { Link } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { IconoNav } from '../../app/iconos';
import { EncabezadoPantalla } from '../../components/ui/EncabezadoPantalla';
import { Skeleton, SkeletonFilas } from '../../components/ui/Skeleton';
import { StatusChip, type TonoChip } from '../../components/ui/StatusChip';
import { getDashboardEmpresa, type DashboardEmpresa } from '../../lib/api/endpoints';
import { ApiError } from '../../lib/api/client';
import { fechaConAnio, fechaCorta, hora, periodoVenezuela } from '../../lib/time';
import { bolivares } from '../../lib/urbano';
import { useModulos } from '../../lib/useModulos';
import { useAuth } from '../../stores/auth';
import ui from '../../components/ui/ui.module.css';
import marco from '../flota/flota.module.css';
import styles from './EmpresaDashboard.module.css';
import { TIPOS_SALIDA } from './tiposSalida';

const dolares = new Intl.NumberFormat('es-VE', { style: 'currency', currency: 'USD', currencyDisplay: 'narrowSymbol' });
const numero = (valor: number) => valor.toLocaleString('es-VE');
const estados: Record<string, [string, TonoChip]> = {
  programada: ['Programada', 'neutral'],
  abordando: ['Abordando', 'info'],
  en_ruta: ['En ruta', 'ok'],
};

function ActividadDiaria({ dias, aBordo, boleteria, conReportes }: {
  dias: DashboardEmpresa['periodo']['porDia'];
  aBordo: boolean;
  boleteria: boolean;
  conReportes: boolean;
}) {
  return <section className={styles.panel} aria-labelledby="actividad-diaria">
    <header className={styles.cabeceraPanel}>
      <h2 id="actividad-diaria">Actividad por día</h2>
      {conReportes && <Link to="/empresa/reportes">Ver reportes <span aria-hidden="true">→</span></Link>}
    </header>
    {dias.length ? <table className={styles.diaria} aria-labelledby="actividad-diaria">
      <thead><tr><th scope="col">Día</th>{aBordo && <th scope="col">A bordo</th>}{boleteria && <th scope="col">Boletería</th>}</tr></thead>
      <tbody>{dias.map(dia => <tr key={dia.fecha}>
        <th scope="row"><time dateTime={dia.fecha}>{fechaCorta(dia.fecha + 'T12:00:00')}</time></th>
        {aBordo && <td><strong>{bolivares(dia.cobradoBs)}</strong><small>{numero(dia.pasajesAbordo)} {dia.pasajesAbordo === 1 ? 'pasaje' : 'pasajes'}</small></td>}
        {boleteria && <td><strong>{dolares.format(dia.ventasUsd)}</strong><small>{numero(dia.boletos)} {dia.boletos === 1 ? 'boleto' : 'boletos'}</small></td>}
      </tr>)}</tbody>
    </table> : <p className={styles.vacio}><IconoNav id="reportes" size={22} />Sin ventas en este período.</p>}
  </section>;
}

export default function EmpresaDashboard() {
  const linea = useAuth(s => s.usuario?.linea);
  const [dias, setDias] = useState<7 | 30>(7);
  const { tiene } = useModulos();
  const conBoleteria = tiene('boleteria');
  const conUrbanas = tiene('urbano');
  const { data, isPending, error, refetch, isFetching } = useQuery({
    queryKey: ['empresa-dashboard', linea?.documentId, dias],
    queryFn: () => getDashboardEmpresa(dias),
    staleTime: 60_000,
    refetchInterval: 60_000,
    retry: 1,
  });
  const periodo = data?.periodo;
  const cabecera = <EncabezadoPantalla titulo="Resumen de la línea" seccion={linea?.nombre}
    descripcion={periodo ? periodoVenezuela(periodo.desde, periodo.hasta) : `Últimos ${dias} días completos`}
    acciones={<div className={styles.periodo}><label htmlFor="periodo-inicio-linea">Período</label>
      <select id="periodo-inicio-linea" className={ui.fieldInput} value={dias} onChange={e => setDias(e.target.value === '30' ? 30 : 7)}>
        <option value={7}>Últimos 7 días</option>
        <option value={30}>Últimos 30 días</option>
      </select>
    </div>} />;

  if (isPending) return <main className={marco.contenido}>
    {cabecera}
    <div className={styles.inicio} role="status" aria-label="Cargando resumen de la línea" aria-busy="true">
      <div className={styles.indicadores} aria-hidden="true">
        {Array.from({ length: conUrbanas && conBoleteria ? 4 : 2 }, (_, i) => <div key={i} className={styles.indicador}>
          <Skeleton ancho="80%" alto={16} />
          <div className={styles.cifraCarga}><Skeleton ancho="55%" alto={28} /></div>
        </div>)}
      </div>
      <div className={styles.paneles}>
        <section className={styles.panel}><header className={styles.cabeceraPanel}><h2>Actividad por día</h2></header>
          <SkeletonFilas mensaje="Cargando actividad por día" columnas={3} /></section>
        <section className={styles.panel}><header className={styles.cabeceraPanel}><h2>Pendientes</h2></header>
          <SkeletonFilas mensaje="Cargando pendientes" filas={2} /></section>
      </div>
    </div>
  </main>;

  if (!data || !periodo) return (
    <main className={marco.contenido}>
      {cabecera}
      <div className={styles.estado} role="alert">
        <strong>No se pudo cargar el resumen</strong>
        <p>{error instanceof ApiError && error.status === 401 ? 'Vuelve a ingresar para consultar tu línea.' : 'Revisa la conexión y vuelve a intentarlo.'}</p>
        <button type="button" className={ui.btnSecondary} disabled={isFetching} onClick={() => refetch()}>Reintentar</button>
      </div>
    </main>
  );

  const mostrarAbordo = conUrbanas || periodo.pasajesAbordo > 0;
  const mostrarBoleteria = conBoleteria || periodo.boletos > 0 || !mostrarAbordo;
  const indicadores = [
    ...(mostrarAbordo ? [
      { nombre: 'Pasajes a bordo', valor: numero(periodo.pasajesAbordo), icono: 'boletos' },
      { nombre: 'Cobrado a bordo', valor: bolivares(periodo.cobradoBs), icono: 'cobros', comision: bolivares(periodo.comisionBs) },
    ] : []),
    ...(mostrarBoleteria ? [
      { nombre: 'Boletos vendidos', valor: numero(periodo.boletos), icono: 'boletos' },
      { nombre: 'Ventas de boletos', valor: dolares.format(periodo.ventasUsd), icono: 'ventas', comision: dolares.format(periodo.comisionUsd) },
    ] : []),
  ];
  const proximas = data.proximasSalidas.filter(salida => salida.tipoViaje === 'urbano' ? conUrbanas : conBoleteria);

  return (
    <main className={marco.contenido}>
      {cabecera}
      <div className={styles.inicio}>
        {error && <p className={styles.actualizacion} role="status">Se muestra la última consulta. <button type="button" disabled={isFetching} onClick={() => refetch()}>Actualizar</button></p>}
        <dl className={styles.indicadores} aria-label="Totales del período">
          {indicadores.map(indicador => (
            <div key={indicador.nombre} className={styles.indicador}>
              <dt><IconoNav id={indicador.icono} size={18} />{indicador.nombre}</dt>
              <dd>{indicador.valor}{indicador.comision && <small>Comisión de plataforma · {indicador.comision}</small>}</dd>
            </div>
          ))}
        </dl>

        <div className={styles.paneles}>
          <ActividadDiaria dias={periodo.porDia} aBordo={mostrarAbordo} boleteria={mostrarBoleteria} conReportes={conBoleteria || conUrbanas} />
          <section className={styles.panel} aria-labelledby="pendientes">
            <header className={styles.cabeceraPanel}><h2 id="pendientes">Pendientes</h2></header>
            {(conBoleteria || data.porVerificar > 0) && <div className={styles.pagosRevision}>
              <span><IconoNav id="pagos" size={18} />Pagos en revisión</span>
              {conBoleteria ? <Link to="/empresa/pagos" aria-label={`${numero(data.porVerificar)} ${data.porVerificar === 1 ? 'pago' : 'pagos'} en revisión. Ver pagos`}>
                {numero(data.porVerificar)} <span aria-hidden="true">→</span>
              </Link> : <strong>{numero(data.porVerificar)}</strong>}
            </div>}
            <h3 className={styles.rotuloPendientes}>Comisiones pendientes</h3>
            {data.liquidacionesPendientes.length ? <ul className={styles.liquidaciones}>
              {data.liquidacionesPendientes.map(liquidacion => <li key={liquidacion.documentId}>
                <div><strong>{fechaConAnio(liquidacion.fecha.slice(0, 10) + 'T12:00:00')}</strong>
                  <small>{liquidacion.boletos} {liquidacion.boletos === 1 ? 'boleto' : 'boletos'}</small></div>
                <b>{dolares.format(liquidacion.comisionUsd)}</b>
              </li>)}
            </ul> : <p className={styles.vacio}><span className={styles.alDia}><IconoNav id="cierre" size={20} /></span>Al día con la plataforma.</p>}
          </section>
        </div>

        {(conBoleteria || conUrbanas) && <section className={`${styles.panel} ${styles.salidas}`} aria-labelledby="proximas-salidas">
            <header className={styles.cabeceraPanel}>
              <h2 id="proximas-salidas">Próximas salidas</h2>
              <Link to="/despacho">Ver agenda <span aria-hidden="true">→</span></Link>
            </header>
            {proximas.length ? (
              <table className={styles.tabla} aria-labelledby="proximas-salidas">
                <thead><tr><th>Salida</th><th>Ruta o destino</th><th>Unidad</th><th>Pasajeros</th><th>Estado</th></tr></thead>
                <tbody>{proximas.map(salida => {
                  const [estado, tono] = estados[salida.estado] ?? [salida.estado, 'neutral'];
                  const { vendidos, total } = salida.ocupacion;
                  const urbana = salida.tipoViaje === 'urbano';
                  return (
                    <tr key={salida.documentId}>
                      <td className={styles.fecha}><time dateTime={salida.fechaHoraSalida}>{hora(salida.fechaHoraSalida)}</time><small>{fechaCorta(salida.fechaHoraSalida)}</small></td>
                      <td className={styles.destino}>
                        {salida.nombreRuta || salida.destino || (urbana ? 'Ruta urbana' : 'Sin destino indicado')}
                        {salida.tipoViaje && <small>{TIPOS_SALIDA[salida.tipoViaje].nombre}</small>}
                      </td>
                      <td className={styles.unidad} data-etiqueta="Unidad">{salida.unidad || 'Sin asignar'}</td>
                      <td className={styles.ocupacion} data-etiqueta="Pasajeros">
                        {salida.sinPasajeros ? 'Sin pasajeros' : (salida.cobroABordo || urbana) ? 'Cobro a bordo · NFC o QR' : total > 0
                          ? <><span>{vendidos} de {total}</span><progress max={total} value={vendidos} aria-label="Puestos ocupados" /></>
                          : vendidos > 0 ? `${vendidos} ocupados` : 'Sin capacidad indicada'}
                      </td>
                      <td className={styles.estadoSalida}><StatusChip tono={tono} size="sm">{estado}</StatusChip></td>
                    </tr>
                  );
                })}</tbody>
              </table>
            ) : <p className={styles.vacio}><IconoNav id="flota" size={22} />No hay salidas próximas.</p>}
        </section>}
      </div>
    </main>
  );
}
