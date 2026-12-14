import { useAuth } from '../../stores/auth';
import { SkeletonFilas } from './Skeleton';
import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { claveLugar, crearRampa, editarRampa, errorCatalogo, useActualizarCatalogo, useLugares, type LugarEmbarque, type RampaEmbarque } from '../../lib/api/lugares';
import { DialogoCatalogo } from './DialogoCatalogo';
import s from './CatalogoEmbarque.module.css';
import ui from './ui.module.css';

export function EditorRampa({ terminal, rampa, inicial = '', cerrar, guardado, usar }: {
  terminal: LugarEmbarque; rampa?: RampaEmbarque; inicial?: string; cerrar: () => void;
  guardado: (rampa: RampaEmbarque) => void; usar?: (rampa: RampaEmbarque) => void;
}) {
  const [nombre, cambiar] = useState(rampa?.nombre ?? inicial);
  const duplicada = terminal.rampas.find(r => r.id !== rampa?.id && claveLugar(r.nombre) === claveLugar(nombre));
  const actualizar = useActualizarCatalogo();
  const guardar = useMutation({
    mutationFn: () => rampa ? editarRampa(terminal.id, rampa.id, { nombre: nombre.trim() }) : crearRampa(terminal.id, nombre.trim()),
    onSuccess: async r => { await actualizar(); guardado(r); },
  });
  return <DialogoCatalogo titulo={rampa ? 'Editar rampa' : 'Nueva rampa'} cerrar={() => { if (!guardar.isPending) cerrar(); }}>
    <div className={s.campos}><p className={s.contexto}>{terminal.nombre} · {terminal.ciudad}</p>
      <label className={ui.field}><span>Nombre de la rampa</span><input autoFocus className={ui.fieldInput} value={nombre}
        onChange={e => cambiar(e.target.value)} maxLength={50}/></label>
      {duplicada && <div className={s.sugerencia}>Esta rampa ya está {duplicada.activo ? 'registrada' : 'archivada'}.
        {duplicada.activo && usar && <button type="button" className={s.enlace} onClick={() => usar(duplicada)}>Usar esta rampa</button>}</div>}
      {guardar.isError && <p role="alert" className={s.error}>{errorCatalogo(guardar.error)}</p>}
    </div>
    <footer className={s.pie}><button type="button" className={ui.btnGhost} onClick={cerrar} disabled={guardar.isPending}>Cancelar</button>
      <button type="button" className={ui.btnPrimary} disabled={!nombre.trim() || !!duplicada || guardar.isPending} onClick={() => guardar.mutate()}>Guardar rampa</button></footer>
  </DialogoCatalogo>;
}

export function SelectorRampa({ terminalId, rampaId, onCambio, nombreActual }: {
  terminalId: number; rampaId: number | null; onCambio: (rampa: RampaEmbarque | null) => void; nombreActual?: string | null;
}) {
  const permiteCrear = useAuth(s => s.usuario?.role?.type === 'empresa');
  const catalogo = useLugares();
  const terminal = catalogo.data?.find(l => l.id === terminalId);
  const [abierto, abrir] = useState(false);
  const [creando, crear] = useState(false);
  const [busqueda, buscar] = useState('');
  const actual = terminal?.rampas.find(r => r.id === rampaId);
  const opciones = (terminal?.rampas ?? []).filter(r => r.activo && claveLugar(r.nombre).includes(claveLugar(busqueda)));
  function elegir(r: RampaEmbarque | null) { onCambio(r); abrir(false); crear(false); }
  return <div className={ui.field}><span className={ui.fieldLabel}>Rampa (opcional)</span>
    <button type="button" className={s.selector} aria-label="Rampa" aria-haspopup="dialog" aria-expanded={abierto}
      onClick={() => { buscar(''); abrir(true); }}><span>{actual?.nombre || nombreActual || 'Sin rampa asignada'}</span><span aria-hidden="true">⌄</span></button>
    {abierto && <DialogoCatalogo titulo="Elegir rampa" cerrar={() => abrir(false)}>
      <div className={s.campos}><p className={s.contexto}>{terminal?.nombre}</p>
        <input type="search" autoFocus className={ui.fieldInput} aria-label="Buscar rampa" placeholder="Buscar rampa" value={busqueda} onChange={e => buscar(e.target.value)}/>
        {catalogo.isError ? <p role="alert">No se pudieron cargar las rampas. <button type="button" className={s.enlace} onClick={() => void catalogo.refetch()}>Reintentar</button></p> :
          catalogo.isPending ? <SkeletonFilas mensaje="Cargando rampas" filas={2} /> : <div className={s.lista}>
          <button type="button" onClick={() => elegir(null)}>Sin rampa asignada</button>
          {opciones.map(r => <button type="button" aria-pressed={r.id === rampaId} key={r.id} onClick={() => elegir(r)}>{r.nombre}</button>)}
          {!opciones.length && <p>{busqueda ? 'Ninguna rampa coincide.' : 'Este terminal aún no tiene rampas disponibles.'}</p>}
        </div>}</div>
      {permiteCrear && terminal?.activo && <footer className={s.pie}><button type="button" className={ui.btnPrimary} onClick={() => crear(true)}>Crear rampa</button></footer>}
      {creando && terminal && <EditorRampa terminal={terminal} inicial={busqueda} cerrar={() => crear(false)} guardado={elegir} usar={elegir}/>}
    </DialogoCatalogo>}
  </div>;
}
