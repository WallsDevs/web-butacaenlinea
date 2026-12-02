import { useState } from 'react';
import { useSearchParams } from 'react-router';
import { useModulos } from '../../lib/useModulos';
import { EncabezadoPantalla } from '../../components/ui/EncabezadoPantalla';
import EmpresaSalidas from './EmpresaSalidas';
import EmpresaRutas from './EmpresaRutas';
import LugaresEmbarque from './LugaresEmbarque';
import ui from '../../components/ui/ui.module.css';
import styles from '../flota/flota.module.css';

type Pestana = 'salidas' | 'rutas' | 'lugares';

/** Salidas y rutas en un solo lugar: se programa y se edita sin cambiar de sección. */
export default function EmpresaProgramacion() {
  const { tiene, integracionActiva } = useModulos();
  const [params, setParams] = useSearchParams();
  const conSalidas = tiene('boleteria') || tiene('urbano');
  const tab = params.get('tab');
  const activa: Pestana = conSalidas && tab === 'lugares' ? 'lugares' : !conSalidas || tab === 'rutas' ? 'rutas' : 'salidas';
  // Cada clic en «Nueva ruta» (cabecera) abre el modal de Rutas; el contador es la señal
  const [nuevaRuta, setNuevaRuta] = useState(0);
  // Lo mismo para «Programar salidas» en la pestaña Salidas
  const [nuevaSalida, setNuevaSalida] = useState(0);

  return (
    <div className={styles.contenido}>
      <EncabezadoPantalla<Pestana>
        titulo={conSalidas ? "Salidas y rutas" : "Rutas de la línea"}
        pestanas={conSalidas ? { items: [{ id: 'salidas', label: 'Salidas' }, { id: 'rutas', label: 'Rutas' }, { id: 'lugares', label: 'Lugares de embarque' }], value: activa, onChange: (id) => setParams(id === 'salidas' ? {} : { tab: id }, { replace: true }) } : undefined}
        acciones={
          activa === 'lugares' ? null : activa === 'rutas' ? (tiene('urbano') || (tiene('boleteria') && !integracionActiva)) && (
            <button type="button" className={ui.btnPrimary} onClick={() => setNuevaRuta((n) => n + 1)}>
              + Nueva ruta
            </button>
          ) : (tiene('urbano') || !integracionActiva) && (
            <button type="button" className={ui.btnPrimary} onClick={() => setNuevaSalida((n) => n + 1)}>
              + Programar salidas
            </button>
          )
        }
      />
      {activa === 'lugares' ? <LugaresEmbarque /> : activa === 'salidas' ? <EmpresaSalidas abrirProgramar={nuevaSalida} /> : <EmpresaRutas abrirNueva={nuevaRuta} />}
    </div>
  );
}
