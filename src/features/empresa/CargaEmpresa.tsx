import { EncabezadoPantalla } from '../../components/ui/EncabezadoPantalla';
import { Skeleton, SkeletonFilas } from '../../components/ui/Skeleton';
import marco from '../flota/flota.module.css';
import panel from './GestionLinea.module.css';
import styles from './CargaEmpresa.module.css';

export function esRutaDeEmpresa(pathname: string) {
  return pathname === '/despacho' || pathname === '/empresa' || pathname.startsWith('/empresa/');
}

export function CargaEmpresa({ pathname }: { pathname: string }) {
  const inicio = pathname === '/empresa' || pathname === '/empresa/';
  const turnos = pathname === '/empresa/turnos';
  return <div data-panel-empresa>
    <main className={marco.contenido} aria-busy="true">
      <EncabezadoPantalla
        titulo={inicio ? 'Resumen de la línea' : turnos ? 'Turnos de la línea' : <span className={styles.titulo}><Skeleton ancho={210} alto={30} /></span>}
        descripcion={<span className={styles.titulo}><Skeleton ancho={150} alto={14} /></span>}
      />
      {(inicio || turnos) && <div className={styles.indicadores} aria-hidden="true">
        {Array.from({ length: turnos ? 5 : 4 }, (_, i) => <div key={i}>
          <Skeleton ancho="75%" />
          <Skeleton ancho="55%" alto={24} />
        </div>)}
      </div>}
      <div className={panel.directorio}>
        <div className={panel.cabecera}><Skeleton ancho={160} alto={20} /></div>
        <SkeletonFilas mensaje="Cargando el panel de la línea" columnas={4} />
      </div>
    </main>
  </div>;
}
