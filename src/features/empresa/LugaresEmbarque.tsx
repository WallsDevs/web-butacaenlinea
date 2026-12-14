import { useState } from 'react';
import { SkeletonFilas } from '../../components/ui/Skeleton';
import { useMutation } from '@tanstack/react-query';
import { DialogoCatalogo } from '../../components/ui/DialogoCatalogo';
import { EditorLugar } from '../../components/ui/EditorLugar';
import { EditorRampa } from '../../components/ui/SelectorRampa';
import { claveLugar, editarLugar, editarRampa, errorCatalogo, useActualizarCatalogo, useLugares, type LugarEmbarque, type RampaEmbarque } from '../../lib/api/lugares';
import css from './GestionLinea.module.css';
import ui from '../../components/ui/ui.module.css';
import s from '../../components/ui/CatalogoEmbarque.module.css';

function RampasTerminal({ terminal, cerrar }: { terminal: LugarEmbarque; cerrar: () => void }) {
  const [editor, editar] = useState<'nueva' | RampaEmbarque | null>(null);
  const actualizar = useActualizarCatalogo();
  const estado = useMutation({
    mutationFn: (r: RampaEmbarque) => editarRampa(terminal.id, r.id, { activo: !r.activo }),
    onSuccess: actualizar,
  });
  return <DialogoCatalogo titulo={'Rampas de ' + terminal.nombre} cerrar={cerrar}>
    <p className={css.nota}>{terminal.ciudad}</p>
    <ul className={s.rampas}>{terminal.rampas.map(r => <li key={r.id}>
      <strong>{r.nombre}{!r.activo && ' · Archivada'}</strong>
      {terminal.activo && <div><button type="button" className={s.enlace} onClick={() => editar(r)}>Editar</button>
        <button type="button" className={s.enlace} disabled={estado.isPending} onClick={() => estado.mutate(r)}>{r.activo ? 'Archivar' : 'Reactivar'}</button></div>}
    </li>)}</ul>
    {!terminal.rampas.length && <p className={css.nota}>Todavía no hay rampas en este terminal.</p>}
    {estado.isError && <p role="alert" className={s.error}>{errorCatalogo(estado.error)}</p>}
    {terminal.activo && <footer className={s.pie}><button type="button" className={ui.btnPrimary} onClick={() => editar('nueva')}>Nueva rampa</button></footer>}
    {editor && <EditorRampa terminal={terminal} rampa={editor === 'nueva' ? undefined : editor} cerrar={() => editar(null)} guardado={() => editar(null)}/>}
  </DialogoCatalogo>;
}

export default function LugaresEmbarque() {
  const catalogo = useLugares();
  const actualizar = useActualizarCatalogo();
  const [busqueda, buscar] = useState('');
  const [tipo, filtrar] = useState('');
  const [archivados, verArchivados] = useState(false);
  const [editor, editar] = useState<'nuevo' | LugarEmbarque | null>(null);
  const [terminalId, verRampas] = useState<number | null>(null);
  const terminal = catalogo.data?.find(l => l.id === terminalId);
  const estado = useMutation({
    mutationFn: (l: LugarEmbarque) => editarLugar(l.id, { activo: !l.activo }),
    onSuccess: actualizar,
  });
  const filas = (catalogo.data ?? []).filter(l => (archivados || l.activo) && (!tipo || l.tipo === tipo) &&
    claveLugar(l.nombre + ' ' + (l.ciudad ?? '')).includes(claveLugar(busqueda)));
  return <section className={css.directorio} aria-labelledby="titulo-catalogo-embarque">
    <header className={css.cabecera}>
      <div className={css.grupoTitulo}><h2 id="titulo-catalogo-embarque">Paradas y terminales</h2>
        {catalogo.isSuccess && <span className={css.cantidad}>{filas.length}</span>}</div>
      <button type="button" className={ui.btnPrimary} onClick={() => editar('nuevo')}>Nuevo lugar</button>
    </header>
    <div className={s.filtros}><label className={ui.field}><span className={ui.fieldLabel}>Buscar lugar</span>
      <input type="search" className={ui.fieldInput} placeholder="Nombre o ciudad" value={busqueda} onChange={e => buscar(e.target.value)}/></label>
      <label className={ui.field}><span className={ui.fieldLabel}>Tipo de lugar</span>
        <select className={ui.fieldInput} value={tipo} onChange={e => filtrar(e.target.value)}><option value="">Todos</option><option value="parada">Paradas</option><option value="terminal">Terminales</option></select></label>
      <label className={s.archivados}><input type="checkbox" checked={archivados} onChange={e => verArchivados(e.target.checked)}/>Incluir archivados</label>
    </div>
    {estado.isError && <p role="alert" className={s.error}>{errorCatalogo(estado.error)}</p>}
    {catalogo.isPending ? <SkeletonFilas mensaje="Cargando lugares de embarque" columnas={4} /> :
      catalogo.isError ? <p role="alert" className={css.estado}>No se pudieron cargar los lugares. <button type="button" onClick={() => void catalogo.refetch()}>Reintentar</button></p> :
      !filas.length ? <p className={css.estado}>{busqueda || tipo ? 'Ningún lugar coincide con los filtros.' : 'Crea el primer lugar para usarlo en las rutas de tu línea.'}</p> :
        <table><thead><tr><th scope="col">Lugar</th><th scope="col">Ciudad</th><th scope="col">Tipo</th><th scope="col">Acciones</th></tr></thead>
          <tbody>{filas.map(l => <tr key={l.id}>
            <td><div className={css.persona}><strong>{l.nombre}</strong>
              {!l.activo ? <small>Archivado</small> : l.bibliotecaId ? <small>Biblioteca compartida</small> : l.revisionBiblioteca === 'pendiente' ? <small>En revisión para la biblioteca</small> : null}
            </div></td>
            <td data-label="Ciudad">{l.ciudad || 'Por identificar'}</td><td data-label="Tipo">{l.tipo === 'parada' ? 'Parada' : 'Terminal'}</td>
            <td><div className={css.accionesFila}>
              {l.tipo === 'terminal' && <button type="button" className={s.enlace} onClick={() => verRampas(l.id)}>Rampas ({l.rampas.filter(r => r.activo).length})</button>}
              {!l.bibliotecaId && <button type="button" className={s.enlace} onClick={() => editar(l)}>Editar</button>}
              <button type="button" disabled={estado.isPending} className={s.enlace} onClick={() => estado.mutate(l)}>{l.activo ? 'Archivar' : 'Reactivar'}</button>
            </div></td></tr>)}</tbody></table>}
    {editor && <EditorLugar lugar={editor === 'nuevo' ? undefined : editor} requiereCoordenadas={editor === 'nuevo'} cerrar={() => editar(null)} guardado={() => editar(null)}/>}
    {terminal && <RampasTerminal terminal={terminal} cerrar={() => verRampas(null)}/>}
  </section>;
}
