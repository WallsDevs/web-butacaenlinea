import { useDeferredValue, useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ApiError } from '../../lib/api/client';
import { getCiudades } from '../../lib/api/endpoints';
import { fusionarLugares, getLugaresBiblioteca, getPropuestas, getRutasBiblioteca, guardarLugarBiblioteca, guardarRutaBiblioteca, resolverPropuesta,
  type LugarBiblioteca, type PropuestaLugar, type RutaBiblioteca } from '../../lib/api/biblioteca';
import { errorCatalogo, type TipoLugar } from '../../lib/api/lugares';
import type { TipoSalida } from '../../lib/api/types';
import { Field } from '../../components/ui/Field';
import { SelectorCiudad } from '../../components/ui/SelectorCiudad';
import { DialogoCatalogo } from '../../components/ui/DialogoCatalogo';
import { BuscadorSitios } from '../../components/ui/BuscadorSitios';
import { MapaGoogle, type Coordenadas } from '../../components/ui/MapaGoogle';
import { seleccionLugarEnMapa } from '../../components/ui/ubicacionLugar';
import ui from '../../components/ui/ui.module.css';
import s from '../organizacion/Organizacion.module.css';

type Editor = { lugar?: LugarBiblioteca; propuesta?: PropuestaLugar };
const TIPOS: Record<TipoSalida, string> = { urbano: 'Urbana', extraurbano: 'Extraurbana', nacional: 'Nacional', tours: 'Tours' };
const titulo = (l: LugarBiblioteca) => [l.nombre, l.sentido, l.sector, l.ciudad].filter(Boolean).join(' · ');

export default function AdminBiblioteca() {
  const cache = useQueryClient();
  const [buscar, setBuscar] = useState('');
  const [tab, setTab] = useState<'lugares' | 'rutas' | 'propuestas'>('lugares');
  const [editor, setEditor] = useState<Editor | null>(null);
  const [fusion, setFusion] = useState<LugarBiblioteca | null>(null);
  const [ruta, setRuta] = useState<RutaBiblioteca | 'nueva' | null>(null);
  const consulta = useDeferredValue(buscar.trim());
  const lugares = useQuery({ queryKey: ['admin-biblioteca-lugares', consulta], queryFn: () => getLugaresBiblioteca({ q: consulta }, true), enabled: tab === 'lugares' });
  const rutas = useQuery({ queryKey: ['admin-biblioteca-rutas'], queryFn: () => getRutasBiblioteca(true), enabled: tab === 'rutas' });
  const propuestas = useQuery({ queryKey: ['admin-biblioteca-propuestas'], queryFn: getPropuestas, enabled: tab === 'propuestas' });
  const datos = tab === 'lugares' ? lugares : tab === 'rutas' ? rutas : propuestas;
  const actualizar = () => Promise.all(['admin-biblioteca-lugares', 'admin-biblioteca-rutas', 'admin-biblioteca-propuestas', 'biblioteca-lugares', 'biblioteca-rutas']
    .map(k => cache.invalidateQueries({ queryKey: [k] })));
  const descartar = useMutation({ mutationFn: (id: number) => resolverPropuesta(id), onSuccess: actualizar });

  return <main className={s.pagina}>
    <header className={s.cabecera}><h1>Biblioteca de rutas</h1><div className={s.acciones}>
      <button className={ui.btnSecondary} onClick={() => setEditor({})}>Nuevo lugar</button>
      <button className={ui.btnPrimary} onClick={() => setRuta('nueva')}>Nueva ruta de biblioteca</button>
    </div></header>
    <div className={s.acciones} role="group" aria-label="Contenido de la biblioteca">
      {([['lugares', 'Paradas y terminales'], ['rutas', 'Rutas'], ['propuestas', 'Propuestas de líneas']] as const).map(([id, nombre]) =>
        <button key={id} className={`${ui.pill} ${tab === id ? ui.pillActive : ''}`} aria-pressed={tab === id} onClick={() => setTab(id)}>{nombre}</button>)}
    </div>
    <section className={`${ui.card} ${s.seccion}`}>
      {tab === 'lugares' && <Field className={s.campo} type="search" label="Buscar lugares" placeholder="Nombre, ciudad, sector o alias"
        value={buscar} onChange={e => setBuscar(e.target.value)} />}
      {datos.isPending && <p role="status">Cargando biblioteca…</p>}
      {datos.isError && <p role="alert" className={s.error}>No se pudo cargar la lista. <button className={ui.btnGhost} onClick={() => void datos.refetch()}>Reintentar</button></p>}
      {datos.data?.length === 0 && <p>{tab === 'propuestas' ? 'No hay propuestas pendientes.' : 'No hay resultados.'}</p>}
      <ul className={s.lista}>
        {tab === 'lugares' && lugares.data?.map(l => <li key={l.id} className={s.fila}>
          <div><strong>{l.nombre}{l.sentido && ` · ${l.sentido}`}</strong><p>{[l.tipo === 'terminal' ? 'Terminal' : 'Parada', l.ciudad, l.sector, !l.activo && 'Archivado'].filter(Boolean).join(' · ')}</p></div>
          <div className={s.acciones}><button className={ui.btnSecondary} onClick={() => setEditor({ lugar: l })}>Editar</button>
            <button className={ui.btnGhost} onClick={() => setFusion(l)}>Fusionar</button></div>
        </li>)}
        {tab === 'rutas' && rutas.data?.map(r => <li key={r.documentId} className={s.fila}>
          <div><strong>{r.nombre}</strong><p>{TIPOS[r.tipo]} · {r.lugares.map(l => l.nombre).join(' → ')}{!r.activa && ' · Archivada'}</p></div>
          <button className={ui.btnSecondary} onClick={() => setRuta(r)}>Editar</button>
        </li>)}
        {tab === 'propuestas' && propuestas.data?.map(p => <li key={p.id} className={s.fila}>
          <div><strong>{p.nombre}</strong><p>{[p.ciudad, p.linea].filter(Boolean).join(' · ')}</p></div>
          <div className={s.acciones}><button className={ui.btnSecondary} onClick={() => setEditor({ propuesta: p })}>Revisar</button>
            <button className={ui.btnGhost} disabled={descartar.isPending} onClick={() => descartar.mutate(p.id)}>Dejar solo en la línea</button></div>
        </li>)}
      </ul>
      {descartar.isError && <p role="alert" className={s.error}>{errorCatalogo(descartar.error)}</p>}
    </section>
    {editor && <EditorLugarCompartido {...editor} cerrar={() => setEditor(null)} guardado={async () => { await actualizar(); setEditor(null); }} />}
    {fusion && <FusionLugar origen={fusion} cerrar={() => setFusion(null)} guardado={async () => { await actualizar(); setFusion(null); }} />}
    {ruta && <EditorPlantilla ruta={ruta === 'nueva' ? undefined : ruta} cerrar={() => setRuta(null)} guardado={async () => { await actualizar(); setRuta(null); }} />}
  </main>;
}

function EditorLugarCompartido({ lugar, propuesta, cerrar, guardado }: Editor & { cerrar: () => void; guardado: () => Promise<void> }) {
  const [tipo, setTipo] = useState<TipoLugar>(lugar?.tipo ?? propuesta?.tipo ?? 'parada');
  const [nombre, setNombre] = useState(lugar?.nombre ?? propuesta?.nombre ?? '');
  const [ciudad, setCiudad] = useState(lugar?.ciudad ?? propuesta?.ciudad ?? '');
  const [sector, setSector] = useState(lugar?.sector ?? '');
  const [sentido, setSentido] = useState(lugar?.sentido ?? '');
  const [alias, setAlias] = useState(lugar?.alias.join(', ') ?? '');
  const [activo, setActivo] = useState(lugar?.activo ?? true);
  const original = lugar ?? propuesta;
  const [pin, setPin] = useState<Coordenadas | null>(original?.lat != null && original.lng != null ? [original.lat, original.lng] : null);
  const [centro, setCentro] = useState<Coordenadas | null>(pin);
  const [confirmar, setConfirmar] = useState(false);
  const ciudades = useQuery({ queryKey: ['ciudades'], queryFn: getCiudades });
  const guardar = useMutation({ mutationFn: () => guardarLugarBiblioteca({ tipo, nombre, ciudad, sector, sentido,
    alias: alias.split(',').map(a => a.trim()).filter(Boolean), activo, lat: pin![0], lng: pin![1], confirmarDistinto: confirmar,
    propuestaId: propuesta?.id }, lugar?.id), onSuccess: guardado });
  const vincular = useMutation({ mutationFn: (id: number) => resolverPropuesta(propuesta!.id, id), onSuccess: guardado });
  const detalle = guardar.error instanceof ApiError ? guardar.error.details as { lugar?: LugarBiblioteca; lugares?: LugarBiblioteca[] } | null : null;
  const posibles = detalle?.lugar ? [detalle.lugar] : detalle?.lugares ?? [];
  const exacto = Boolean(detalle?.lugar);
  const cambiarPin = (punto: Coordenadas) => { setPin(punto); setConfirmar(false); guardar.reset(); };
  const cambiarCiudad = (nombre: string) => {
    setCiudad(nombre); setPin(null);
    const c = ciudades.data?.find(c => c.nombre === nombre);
    if (c?.lat != null && c.lng != null) setCentro([c.lat, c.lng]);
  };
  const ocupado = guardar.isPending || vincular.isPending;
  return <DialogoCatalogo titulo={lugar ? 'Editar lugar de la biblioteca' : propuesta ? 'Revisar lugar propuesto' : 'Publicar lugar'} className={s.grande}
    cerrar={() => { if (!ocupado) cerrar(); }}>
    <form className={s.formulario} onSubmit={e => { e.preventDefault(); if (pin) guardar.mutate(); }}>
      <div className={s.cuadricula}>
        <Field label="Nombre del lugar" value={nombre} onChange={e => { setNombre(e.target.value); setConfirmar(false); guardar.reset(); }} required maxLength={120} />
        <label className={ui.field}><span>Tipo de lugar</span><select className={ui.fieldInput} value={tipo} disabled={Boolean(original)}
          onChange={e => { setTipo(e.target.value as TipoLugar); setConfirmar(false); guardar.reset(); }}><option value="parada">Parada</option><option value="terminal">Terminal</option></select></label>
        {original?.ciudad ? <Field label="Ciudad" value={ciudad} readOnly /> : <SelectorCiudad label="Ciudad" valor={ciudad} ciudades={ciudades.data ?? []} onCambio={cambiarCiudad} />}
        <Field label="Sector o avenida" maxLength={120} value={sector} onChange={e => setSector(e.target.value)} />
        {tipo === 'parada' && <Field label="Sentido de la parada" maxLength={120} value={sentido} placeholder="Ej. hacia el centro"
          onChange={e => { setSentido(e.target.value); setConfirmar(false); guardar.reset(); }} />}
        <Field label="Alias separados por comas" maxLength={480} value={alias} onChange={e => setAlias(e.target.value)} />
      </div>
      <BuscadorSitios etiqueta="Buscar ubicación" placeholder="Busca un terminal, avenida o sector" ciudades={ciudades.data}
        onElegir={l => { if (!ciudad && l.ciudad) cambiarCiudad(l.ciudad); setCentro([l.lat, l.lng]); }} />
      <MapaGoogle etiqueta="Mapa del lugar de embarque" className={s.mapaEditor} centro={{ lat: 8.4, lng: -66 }} zoom={6}
        {...seleccionLugarEnMapa({ centro, punto: pin, cambiar: cambiarPin })} />
      <p className={s.suave}>{pin ? 'Ubicación marcada. Puedes arrastrar el pin.' : 'Toca el punto exacto de embarque.'}</p>
      {lugar && <label className={s.opcion}><input type="checkbox" checked={activo} onChange={e => setActivo(e.target.checked)} /> Disponible en la biblioteca</label>}
      {posibles.length > 0 && <div className={s.distintos}>
        <strong>{exacto ? 'Ya existe este lugar' : 'Posibles duplicados'}</strong>
        <ul className={s.lista}>{posibles.map(l => <li className={s.fila} key={l.id}>
          <span>{titulo(l)}{l.metros != null && ` · ${l.metros} m`}</span>
          {propuesta && l.activo && <button type="button" className={ui.btnSecondary} disabled={ocupado} onClick={() => vincular.mutate(l.id)}>Vincular al existente</button>}
        </li>)}</ul>
        {!exacto && <label className={s.opcion}><input type="checkbox" checked={confirmar} onChange={e => setConfirmar(e.target.checked)} /> Es un lugar distinto</label>}
      </div>}
      {(guardar.isError || vincular.isError) && !posibles.length && <p role="alert" className={s.error}>{errorCatalogo(guardar.error ?? vincular.error)}</p>}
      {vincular.isError && posibles.length > 0 && <p role="alert" className={s.error}>{errorCatalogo(vincular.error)}</p>}
      <div className={s.acciones}>
        <button className={ui.btnSecondary} type="button" onClick={cerrar} disabled={ocupado}>Cancelar</button>
        <button className={ui.btnPrimary} disabled={!nombre.trim() || !ciudad || !pin || ocupado || exacto || (posibles.length > 0 && !confirmar)}>
          {lugar ? 'Guardar cambios' : 'Publicar lugar'}</button>
      </div>
    </form>
  </DialogoCatalogo>;
}

function FusionLugar({ origen, cerrar, guardado }: { origen: LugarBiblioteca; cerrar: () => void; guardado: () => Promise<void> }) {
  const [buscar, setBuscar] = useState('');
  const [destino, setDestino] = useState('');
  const consulta = useDeferredValue(buscar.trim());
  const filtro = { q: consulta, ciudad: origen.ciudad, tipo: origen.tipo, lat: origen.lat, lng: origen.lng };
  const vecinos = useQuery({ queryKey: ['admin-biblioteca-lugares', filtro], queryFn: () => getLugaresBiblioteca(filtro, true) });
  const fusion = useMutation({ mutationFn: () => fusionarLugares(origen.id, Number(destino)), onSuccess: guardado });
  return <DialogoCatalogo titulo={`Fusionar ${origen.nombre}`} cerrar={cerrar}>
    <form className={s.formulario} onSubmit={e => { e.preventDefault(); fusion.mutate(); }}>
      <p className={s.suave}>Elige el registro que quedará en la biblioteca. El nombre anterior se conserva como alias.</p>
      <Field label="Buscar el lugar que se conserva" type="search" value={buscar} onChange={e => { setBuscar(e.target.value); setDestino(''); }} />
      <label className={ui.field}><span>Lugar que se conserva</span><select className={ui.fieldInput} value={destino} onChange={e => setDestino(e.target.value)} required>
        <option value="">Selecciona un lugar</option>{vecinos.data?.filter(l => l.activo && l.id !== origen.id).map(l => <option key={l.id} value={l.id}>{titulo(l)}{l.metros != null && ` · ${l.metros} m`}</option>)}
      </select></label>
      {fusion.isError && <p role="alert" className={s.error}>{errorCatalogo(fusion.error)}</p>}
      <button className={ui.btnPrimary} disabled={!destino || fusion.isPending}>Fusionar lugares</button>
    </form>
  </DialogoCatalogo>;
}

function EditorPlantilla({ ruta, cerrar, guardado }: { ruta?: RutaBiblioteca; cerrar: () => void; guardado: () => Promise<void> }) {
  const [tipo, setTipo] = useState<TipoSalida>(ruta?.tipo ?? 'urbano');
  const [nombre, setNombre] = useState(ruta?.nombre ?? '');
  const [buscar, setBuscar] = useState('');
  const [lugares, setLugares] = useState(ruta?.lugares ?? []);
  const [circ, setCirc] = useState(ruta?.circuito ?? false);
  const [vuelta, setVuelta] = useState(ruta?.idaYVuelta ?? false);
  const [activa, setActiva] = useState(ruta?.activa ?? true);
  const consulta = useDeferredValue(buscar.trim());
  const filtro = { q: consulta, tipo: tipo === 'nacional' ? 'terminal' as const : 'parada' as const };
  const catalogo = useQuery({ queryKey: ['admin-biblioteca-lugares', filtro], queryFn: () => getLugaresBiblioteca(filtro, true) });
  const guardar = useMutation({ mutationFn: () => guardarRutaBiblioteca({ nombre, tipo, lugares: lugares.map(l => l.id),
    circuito: circ, idaYVuelta: vuelta, activa }, ruta?.documentId), onSuccess: guardado });
  const mover = (i: number, destino: number) => {
    const orden = [...lugares];
    [orden[i], orden[destino]] = [orden[destino], orden[i]];
    setLugares(orden);
  };
  const agregar = (id: number) => {
    const lugar = catalogo.data?.find(l => l.id === id);
    if (lugar) setLugares([...lugares, lugar]);
  };
  function enviar(e: FormEvent<HTMLFormElement>) { e.preventDefault(); guardar.mutate(); }
  return <DialogoCatalogo titulo={ruta ? 'Editar ruta de biblioteca' : 'Nueva ruta de biblioteca'} cerrar={cerrar} className={s.grande}>
    <form className={s.formulario} onSubmit={enviar}>
      <div className={s.cuadricula}>
        <Field label="Nombre de la ruta" value={nombre} required maxLength={150} onChange={e => setNombre(e.target.value)} />
        <label className={ui.field}><span>Tipo de ruta</span><select className={ui.fieldInput} value={tipo} onChange={e => { setTipo(e.target.value as TipoSalida); setLugares([]); }}>
          {Object.entries(TIPOS).map(([id, nombre]) => <option key={id} value={id}>{nombre}</option>)}
        </select></label>
      </div>
      <ol className={s.pasos}>{lugares.map((l, i) => <li key={`${l.id}-${i}`} className={s.fila}>
        <span>{titulo(l)}{!l.activo && ' · Archivado'}</span><div className={s.acciones}>
          <button type="button" className={ui.btnGhost} disabled={i === 0} aria-label={`Subir ${l.nombre}`} onClick={() => mover(i, i - 1)}>↑</button>
          <button type="button" className={ui.btnGhost} disabled={i === lugares.length - 1} aria-label={`Bajar ${l.nombre}`} onClick={() => mover(i, i + 1)}>↓</button>
          <button type="button" className={ui.btnGhost} onClick={() => setLugares(lugares.filter((_, j) => i !== j))}>Quitar</button>
        </div>
      </li>)}</ol>
      {lugares.length < (tipo === 'nacional' ? 2 : 80) && <div className={s.cuadricula}>
        <Field label="Buscar lugar" type="search" placeholder="Nombre, ciudad, sector o alias" value={buscar} onChange={e => setBuscar(e.target.value)} />
        <label className={ui.field}><span>{tipo === 'nacional' ? 'Agregar terminal' : 'Agregar parada'}</span>
          <select className={ui.fieldInput} value="" onChange={e => agregar(Number(e.target.value))}>
            <option value="">Selecciona un lugar</option>{catalogo.data?.filter(l => l.activo && l.id !== lugares.at(-1)?.id).map(l =>
              <option key={l.id} value={l.id}>{titulo(l)}</option>)}
          </select></label>
      </div>}
      <label className={s.opcion}>{tipo === 'urbano' ? <><input type="checkbox" checked={circ} onChange={e => setCirc(e.target.checked)} /> Circuito</>
        : <><input type="checkbox" checked={vuelta} onChange={e => setVuelta(e.target.checked)} /> Ida y vuelta</>}</label>
      {ruta && <label className={s.opcion}><input type="checkbox" checked={activa} onChange={e => setActiva(e.target.checked)} /> Disponible para las líneas</label>}
      {guardar.isError && <p role="alert" className={s.error}>{errorCatalogo(guardar.error)}</p>}
      <button className={ui.btnPrimary} disabled={!nombre.trim() || lugares.length < 2 || guardar.isPending}>Guardar ruta</button>
    </form>
  </DialogoCatalogo>;
}
