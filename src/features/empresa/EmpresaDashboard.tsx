import { Link } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { IconoNav } from '../../app/iconos';
import { EncabezadoPantalla } from '../../components/ui/EncabezadoPantalla';
import { Cargando } from '../../components/ui/PantallaCarga';
import { StatusChip, type TonoChip } from '../../components/ui/StatusChip';
import { getDashboardEmpresa } from '../../lib/api/endpoints';
import { ApiError } from '../../lib/api/client';
import { fechaConAnio, fechaCorta, fechaLarga, hora } from '../../lib/time';
import { useModulos } from '../../lib/useModulos';
import { useAuth } from '../../stores/auth';
import ui from '../../components/ui/ui.module.css';
import marco from '../flota/flota.module.css';
import styles from './EmpresaDashboard.module.css';
import { TIPOS_SALIDA } from './tiposSalida';

const dolares = new Intl.NumberFormat('es-VE', { style: 'currency', currency: 'USD', currencyDisplay: 'narrowSymbol' });
const estados: Record<string, [string, TonoChip]> = {
  programada: ['Programada', 'neutral'],
  abordando: ['Abordando', 'info'],
  en_ruta: ['En ruta', 'ok'],
};

export default function EmpresaDashboard() {
  const linea = useAuth(s => s.usuario?.linea);
  const { tiene } = useModulos();
  const conBoleteria = tiene('boleteria');
  const conUrbanas = tiene('urbano');
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['empresa-dashboard', linea?.documentId],
    queryFn: getDashboardEmpresa,
    refetchInterval: 30_000,
    retry: 1,
  });

  if (isLoading) return <Cargando mensaje="Preparando el inicio…" />;
  const cabecera = <EncabezadoPantalla titulo="Resumen de la línea" seccion={linea?.nombre} descripcion={fechaLarga(new Date().toISOString())} />;

  if (!data) return (
    <main className={marco.contenido}>
      {cabecera}
      <div className={styles.estado} role="alert">
        <strong>No se pudo cargar el resumen</strong>
        <p>{error instanceof ApiError && error.status === 401 ? 'Vuelve a ingresar para consultar tu línea.' : 'Revisa la conexión y vuelve a intentarlo.'}</p>
        <button type="button" className={ui.btnSecondary} onClick={() => refetch()}>Reintentar</button>
      </div>
    </main>
  );

  const indicadores = [
    { nombre: 'Ventas de hoy', valor: dolares.format(data.hoy.totalUsd), icono: 'ventas' },
    { nombre: 'Boletos vendidos hoy', valor: data.hoy.boletos.toLocaleString('es-VE'), icono: 'boletos' },
    { nombre: 'Comisión de plataforma hoy', valor: dolares.format(data.hoy.comisionUsd), icono: 'liquidaciones' },
    { nombre: 'Pagos en revisión', valor: data.porVerificar.toLocaleString('es-VE'), icono: 'pagos', pendiente: data.porVerificar > 0, ruta: conBoleteria ? '/empresa/pagos' : undefined },
  ];
  const proximas = data.proximasSalidas.filter(salida => salida.tipoViaje === 'urbano' ? conUrbanas : conBoleteria);

  return (
    <main className={marco.contenido}>
      {cabecera}
      <div className={styles.inicio}>
        {error && <p className={styles.actualizacion} role="status">Se muestra la última consulta. <button type="button" onClick={() => refetch()}>Actualizar</button></p>}
        <dl className={styles.indicadores} aria-label="Indicadores de la línea">
          {indicadores.map(indicador => (
            <div key={indicador.nombre} className={styles.indicador} data-pendiente={indicador.pendiente || undefined}>
              <dt><IconoNav id={indicador.icono} size={18} />{indicador.nombre}</dt>
              <dd>{indicador.ruta
                ? <Link to={indicador.ruta} aria-label={indicador.valor + ' pagos en revisión. Ver pagos'}>{indicador.valor}<span aria-hidden="true">→</span></Link>
                : indicador.valor}</dd>
            </div>
          ))}
        </dl>

        <div className={styles.paneles}>
          {(conBoleteria || conUrbanas) && <section className={styles.panel} aria-labelledby="proximas-salidas">
            <header className={styles.cabeceraPanel}>
              <h2 id="proximas-salidas">Próximas salidas</h2>
              <Link to="/empresa/salidas">Ver agenda <span aria-hidden="true">→</span></Link>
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

          <section className={styles.panel} aria-labelledby="comisiones-pendientes">
            <header className={styles.cabeceraPanel}><h2 id="comisiones-pendientes">Comisiones pendientes</h2></header>
            {data.liquidacionesPendientes.length ? <ul className={styles.liquidaciones}>
              {data.liquidacionesPendientes.map(liquidacion => <li key={liquidacion.documentId}>
                <div><strong>{fechaConAnio(liquidacion.fecha.slice(0, 10) + 'T12:00:00')}</strong>
                  <small>{liquidacion.boletos} {liquidacion.boletos === 1 ? 'boleto' : 'boletos'}</small></div>
                <b>{dolares.format(liquidacion.comisionUsd)}</b>
              </li>)}
            </ul> : <p className={styles.vacio}><span className={styles.alDia}><IconoNav id="cierre" size={22} /></span>Al día con la plataforma.</p>}
          </section>
        </div>
      </div>
    </main>
  );
}
