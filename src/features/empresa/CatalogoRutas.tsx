import { useState } from 'react';
import { SkeletonFilas } from '../../components/ui/Skeleton';
import { useSearchParams } from 'react-router';
import { EncabezadoPantalla } from '../../components/ui/EncabezadoPantalla';
import { useModulos } from '../../lib/useModulos';
import EmpresaRutas from './EmpresaRutas';
import LugaresEmbarque from './LugaresEmbarque';
import ui from '../../components/ui/ui.module.css';
import styles from '../flota/flota.module.css';

export default function CatalogoRutas() {
  const { modulos, tiene, integracionActiva, errorConsulta, reintentar } = useModulos();
  const [params, setParams] = useSearchParams();
  const [nuevaRuta, setNuevaRuta] = useState(0);
  const activa = params.get('tab') === 'lugares' ? 'lugares' : 'rutas';
  const habilitado = modulos !== null && (tiene('boleteria') || tiene('urbano'));
  const puedeCrear = habilitado && (tiene('urbano') || !integracionActiva);

  return (
    <div className={styles.contenido}>
      <EncabezadoPantalla<'rutas' | 'lugares'>
        titulo="Rutas de la línea"
        pestanas={habilitado ? {
          items: [{ id: 'rutas', label: 'Rutas' }, { id: 'lugares', label: 'Lugares de embarque' }],
          value: activa,
          onChange: (tab) => setParams(tab === 'lugares' ? { tab } : {}, { replace: true }),
        } : undefined}
        acciones={puedeCrear && activa === 'rutas' &&
          <button type="button" className={ui.btnPrimary} onClick={() => setNuevaRuta(n => n + 1)}>+ Nueva ruta</button>}
      />
      {modulos === null
        ? errorConsulta
          ? <p role="alert">No se pudo cargar el catálogo. <button type="button" className={ui.btnGhost} onClick={reintentar}>Reintentar</button></p>
          : <SkeletonFilas mensaje="Cargando el catálogo de rutas" columnas={4} />
        : !habilitado ? <p>El catálogo requiere el módulo de boletería o de transporte urbano.</p>
        : activa === 'lugares' ? <LugaresEmbarque /> : <EmpresaRutas abrirNueva={nuevaRuta} />}
    </div>
  );
}
