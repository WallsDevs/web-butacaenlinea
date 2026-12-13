import { useId, useLayoutEffect, useRef, useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { getCiudades } from '../../lib/api/endpoints';
import { ApiError } from '../../lib/api/client';
import { usarLugarBiblioteca, type LugarBiblioteca } from '../../lib/api/biblioteca';
import { claveLugar, crearLugar, editarLugar, errorCatalogo, useActualizarCatalogo, useLugares, type LugarEmbarque, type TipoLugar } from '../../lib/api/lugares';
import { DialogoCatalogo } from './DialogoCatalogo';
import { SelectorCiudad } from './SelectorCiudad';
import { MapaLugar } from './MapaLugar';
import { BuscadorSitios } from './BuscadorSitios';
import {
  centroDeLugar, conPuntoDeLugar, puntoDeLugar, ubicacionInicialLugar, type DatosInicialesLugar, type UbicacionLugar,
} from './ubicacionLugar';
import s from './CatalogoEmbarque.module.css';
import ui from './ui.module.css';

export interface DatosEditorLugar extends DatosInicialesLugar {
  tipoFijo?: TipoLugar;
  etiqueta?: string;
  requiereCoordenadas?: boolean;
  cerrar: () => void;
  guardado: (l: LugarEmbarque) => void;
  usar?: (l: LugarEmbarque) => void;
}

export function EditorLugar({ lugar, tipoFijo, ciudadFija, etiqueta, inicial, requiereCoordenadas, cerrar, guardado, usar, mapaDeRuta }: DatosEditorLugar & {
  mapaDeRuta?: { ubicacion: UbicacionLugar; cambiar: (ubicacion: UbicacionLugar) => void };
}) {
  const [tipo, setTipo] = useState<TipoLugar>(lugar?.tipo ?? tipoFijo ?? 'parada');
  const [nombre, setNombre] = useState(lugar?.nombre ?? inicial?.nombre ?? '');
  const [inicio] = useState(() => ubicacionInicialLugar({ lugar, ciudadFija, inicial }));
  const [ubicacionLocal, setUbicacionLocal] = useState(inicio);
  const [centroBusqueda, setCentroBusqueda] = useState<[number, number] | null>(null);
  const ubicacion = mapaDeRuta?.ubicacion ?? ubicacionLocal;
  const cambiarUbicacion = mapaDeRuta?.cambiar ?? setUbicacionLocal;
  const { ciudad, lat, lng } = ubicacion;
  const punto = puntoDeLugar(ubicacion);
  const ciudades = useQuery({ queryKey: ['ciudades'], queryFn: getCiudades });
  const catalogo = useLugares();
  const actualizar = useActualizarCatalogo();
  const ciudadElegida = ciudades.data?.find(c => claveLugar(c.nombre) === claveLugar(ciudad));
  const parecidos = (catalogo.data ?? []).filter(l => l.id !== lugar?.id && l.tipo === tipo &&
    claveLugar(l.ciudad) === claveLugar(ciudad) && claveLugar(nombre).length >= 2 && claveLugar(l.nombre).includes(claveLugar(nombre)));
  const exacto = parecidos.find(l => claveLugar(l.nombre) === claveLugar(nombre));
  const guardar = useMutation({
    mutationFn: () => {
      const datos = { nombre: nombre.trim(), ciudad: ciudadElegida?.nombre ?? ciudad.trim(), lat: punto?.[0] ?? null, lng: punto?.[1] ?? null };
      return lugar ? editarLugar(lugar.id, datos) : crearLugar({ ...datos, tipo });
    },
    onSuccess: async l => { await actualizar(); guardado(l); },
  });
  const adoptar = useMutation({ mutationFn: usarLugarBiblioteca, onSuccess: async l => { await actualizar(); (usar ?? guardado)(l); } });
  const duplicado = guardar.error instanceof ApiError && guardar.error.code === 'lugar_biblioteca_repetido'
    ? (guardar.error.details as { lugar?: LugarBiblioteca } | undefined)?.lugar : null;
  const cerrarEditor = () => { if (!guardar.isPending && !adoptar.isPending) cerrar(); };
  const titulo = lugar ? 'Editar lugar' : 'Nuevo lugar de embarque';
  const id = useId();
  const encabezado = useRef<HTMLHeadingElement>(null);
  useLayoutEffect(() => { encabezado.current?.focus({ preventScroll: true }); }, []);

  const datos = <div className={s.campos} inert={guardar.isPending}>
    {!lugar && !tipoFijo && <label className={ui.field}><span>Tipo de lugar</span>
      <select className={ui.fieldInput} value={tipo} onChange={e => setTipo(e.target.value as TipoLugar)}>
        <option value="parada">Parada</option><option value="terminal">Terminal</option>
      </select></label>}
    {ciudadFija
      ? !mapaDeRuta && <p className={s.contexto}>{ciudadFija}</p>
      : <SelectorCiudad label="Ciudad" valor={ciudad} ciudades={ciudades.data ?? []}
          onCambio={ciudad => { setCentroBusqueda(null); cambiarUbicacion({ ...ubicacion, ciudad }); }}/>}
    {ciudades.isError && !ciudadFija && <p role="alert">No se pudo cargar la lista de ciudades. <button type="button" className={s.enlace} onClick={() => void ciudades.refetch()}>Reintentar</button></p>}
    <label className={ui.field}><span>{tipo === 'terminal' ? 'Nombre del terminal' : 'Nombre de la parada'}</span>
      <input className={ui.fieldInput} value={nombre} maxLength={120} onChange={e => setNombre(e.target.value)} /></label>
    {parecidos.length > 0 && <div className={s.sugerencia}>
      <strong>{exacto ? 'Este lugar ya está en el catálogo' : 'Lugares con nombres similares'}</strong>
      {(exacto ? [exacto] : parecidos.slice(0, 4)).map(l => <div key={l.id}>{l.nombre}{!l.activo ? ' · Archivado' : ''}
        {usar && l.activo && (!requiereCoordenadas || (l.lat != null && l.lng != null)) &&
          <button type="button" className={s.enlace} onClick={() => usar(l)}>Usar este lugar</button>}</div>)}
    </div>}
  </div>;

  const controlesUbicacion = <div className={s.controlesUbicacion}>
    <div className={s.estadoUbicacion}>
      <p role="status">{punto ? 'Ubicación marcada' : requiereCoordenadas ? 'Marca la ubicación para guardar' : 'Ubicación pendiente'}</p>
      {punto && <button type="button" className={s.enlace} disabled={guardar.isPending}
        onClick={() => cambiarUbicacion(conPuntoDeLugar(ubicacion, null))}>Quitar ubicación</button>}
    </div>
    <details className={s.coordenadas} inert={guardar.isPending}>
      <summary>Ingresar coordenadas</summary>
      <div className={s.camposCoordenadas}>
        <label className={ui.field}><span>Latitud</span><input inputMode="decimal" className={ui.fieldInput} value={lat} onChange={e => cambiarUbicacion({ ...ubicacion, lat: e.target.value })}/></label>
        <label className={ui.field}><span>Longitud</span><input inputMode="decimal" className={ui.fieldInput} value={lng} onChange={e => cambiarUbicacion({ ...ubicacion, lng: e.target.value })}/></label>
      </div>
    </details>
    {!punto && Boolean(lat || lng) && <p className={s.error}>Revisa la latitud y la longitud.</p>}
    {guardar.isError && <p role="alert" className={s.error}>{errorCatalogo(guardar.error)}</p>}
    {duplicado && <div className={s.sugerencia}>
      <strong>{duplicado.nombre} · {duplicado.ciudad}</strong>
      <button type="button" className={s.enlace} disabled={adoptar.isPending} onClick={() => adoptar.mutate(duplicado.id)}>Usar de la biblioteca</button>
    </div>}
    {adoptar.isError && <p className={s.error} role="alert">{errorCatalogo(adoptar.error)}</p>}
  </div>;

  const acciones = <footer className={s.pie}>
    <button type="button" className={ui.btnSecondary} disabled={guardar.isPending} onClick={cerrarEditor}>
      {mapaDeRuta ? 'Volver a la ruta' : 'Cancelar'}
    </button>
    <button type="button" className={ui.btnPrimary}
      disabled={guardar.isPending || adoptar.isPending || !nombre.trim() || !(ciudadElegida || ciudadFija) || !!exacto || ((requiereCoordenadas || !!lat || !!lng) && !punto)}
      onClick={() => guardar.mutate()}>{guardar.isPending ? 'Guardando…' : 'Guardar lugar'}</button>
  </footer>;

  if (mapaDeRuta) return <section className={s.editorEnRuta} aria-labelledby={id} onKeyDown={e => {
    if (e.key !== 'Escape' || (e.target instanceof HTMLElement && e.target.getAttribute('aria-expanded') === 'true')) return;
    e.stopPropagation();
    cerrarEditor();
  }}>
    <header className={s.cabeceraEnRuta}>
      <h3 id={id} ref={encabezado} tabIndex={-1}>{titulo}</h3>
      <p>{[etiqueta, ciudadFija].filter(Boolean).join(' · ')}</p>
    </header>
    {datos}
    {controlesUbicacion}
    {acciones}
  </section>;

  return <DialogoCatalogo titulo={titulo} cerrar={cerrarEditor} className={s.dialogoLugar}>
    <div className={s.contenidoLugar}>
      {datos}
      <section className={s.seccionMapa}>
        <h3>Ubicación en el mapa</h3>
        <p>Toca el punto de embarque. Arrastra el pin para ajustarlo.</p>
        <BuscadorSitios etiqueta="Buscar un sitio en el mapa" placeholder="Buscar parada, terminal o sector" ciudades={ciudades.data}
          onElegir={l => {
            setCentroBusqueda([l.lat, l.lng]);
            if (!ciudadFija && !ciudad && l.ciudad) cambiarUbicacion({ ...ubicacion, ciudad: l.ciudad });
          }} />
        <MapaLugar centro={centroBusqueda ?? centroDeLugar(ciudadElegida, inicio)} punto={punto}
          cambiar={p => cambiarUbicacion(conPuntoDeLugar(ubicacion, p))}/>
      </section>
      {controlesUbicacion}
    </div>
    {acciones}
  </DialogoCatalogo>;
}
