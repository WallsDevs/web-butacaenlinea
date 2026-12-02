import { lazy, Suspense, useCallback, useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { getCiudades } from '../../lib/api/endpoints';
import { claveLugar, crearLugar, editarLugar, errorCatalogo, useActualizarCatalogo, useLugares, type LugarEmbarque, type TipoLugar } from '../../lib/api/lugares';
import { DialogoCatalogo } from './DialogoCatalogo';
import { SelectorCiudad } from './SelectorCiudad';
import type { Coordenadas } from './MapaLugar';
import s from './CatalogoEmbarque.module.css';
import ui from './ui.module.css';

const MapaLugar = lazy(() => import('./MapaLugar'));
export type LugarInicial = { nombre: string | null; lat: number | null; lng: number | null };

export function EditorLugar({ lugar, tipoFijo, ciudadFija, inicial, requiereCoordenadas, cerrar, guardado, usar }: {
  lugar?: LugarEmbarque; tipoFijo?: TipoLugar; ciudadFija?: string | null; inicial?: LugarInicial;
  requiereCoordenadas?: boolean; cerrar: () => void; guardado: (l: LugarEmbarque) => void; usar?: (l: LugarEmbarque) => void;
}) {
  const [tipo, setTipo] = useState<TipoLugar>(lugar?.tipo ?? tipoFijo ?? 'parada');
  const [nombre, setNombre] = useState(lugar?.nombre ?? inicial?.nombre ?? '');
  const [ciudad, setCiudad] = useState(lugar?.ciudad ?? ciudadFija ?? '');
  const referencia = lugar ?? inicial;
  const [lat, setLat] = useState(referencia?.lat?.toString() ?? '');
  const [lng, setLng] = useState(referencia?.lng?.toString() ?? '');
  const punto: Coordenadas | null = lat.trim() && lng.trim() && Number.isFinite(Number(lat)) && Number.isFinite(Number(lng)) &&
    Math.abs(Number(lat)) <= 90 && Math.abs(Number(lng)) <= 180 ? [Number(lat), Number(lng)] : null;
  const setPunto = useCallback((p: Coordenadas | null) => {
    setLat(p ? p[0].toFixed(6) : ''); setLng(p ? p[1].toFixed(6) : '');
  }, []);
  const [mostrarMapa, verMapa] = useState(!!punto || !!requiereCoordenadas);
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
  const cerrarEditor = () => { if (!guardar.isPending) cerrar(); };
  return <DialogoCatalogo titulo={lugar ? 'Editar lugar' : 'Nuevo lugar de embarque'} cerrar={cerrarEditor}>
    <div className={s.campos}>
      {!lugar && !tipoFijo && <label className={ui.field}><span>Tipo de lugar</span>
        <select className={ui.fieldInput} value={tipo} onChange={e => setTipo(e.target.value as TipoLugar)}>
          <option value="parada">Parada</option><option value="terminal">Terminal</option>
        </select></label>}
      {ciudadFija ? <p className={s.contexto}>{ciudadFija}</p> :
        <SelectorCiudad label="Ciudad" valor={ciudad} ciudades={ciudades.data ?? []} onCambio={setCiudad}/>}
      {ciudades.isError && !ciudadFija && <p role="alert">No se pudo cargar la lista de ciudades. <button type="button" className={s.enlace} onClick={() => void ciudades.refetch()}>Reintentar</button></p>}
      <label className={ui.field}><span>{tipo === 'terminal' ? 'Nombre del terminal' : 'Nombre de la parada'}</span>
        <input className={ui.fieldInput} value={nombre} maxLength={120} onChange={e => setNombre(e.target.value)} /></label>
      {parecidos.length > 0 && <div className={s.sugerencia}>
        <strong>{exacto ? 'Este lugar ya está en el catálogo' : 'Lugares con nombres similares'}</strong>
        {(exacto ? [exacto] : parecidos.slice(0, 4)).map(l => <div key={l.id}>{l.nombre}{!l.activo ? ' · Archivado' : ''}
          {usar && l.activo && (!requiereCoordenadas || (l.lat != null && l.lng != null)) &&
            <button type="button" className={s.enlace} onClick={() => usar(l)}>Usar este lugar</button>}</div>)}
      </div>}
      <div className={s.ubicacion}>
        <div className={s.fila}><strong>Ubicación en el mapa</strong>
          {!mostrarMapa && <button type="button" className={s.enlace} onClick={() => verMapa(true)}>Marcar ubicación</button>}
        </div>
        {mostrarMapa && <>
          <p>Toca el punto donde se aborda o escribe sus coordenadas.</p>
          <Suspense fallback={<p>Cargando mapa…</p>}><MapaLugar centro={ciudadElegida?.lat != null && ciudadElegida.lng != null ? [ciudadElegida.lat, ciudadElegida.lng] : null} punto={punto} cambiar={setPunto}/></Suspense>
          <div className={s.coordenadas}>
            <label className={ui.field}><span>Latitud</span><input type="number" step="any" className={ui.fieldInput} value={lat} onChange={e => setLat(e.target.value)}/></label>
            <label className={ui.field}><span>Longitud</span><input type="number" step="any" className={ui.fieldInput} value={lng} onChange={e => setLng(e.target.value)}/></label>
          </div>
          {punto && <button type="button" className={s.enlace} onClick={() => setPunto(null)}>Quitar ubicación</button>}
        </>}
      </div>
      {guardar.isError && <p role="alert" className={s.error}>{errorCatalogo(guardar.error)}</p>}
    </div>
    <footer className={s.pie}><button type="button" className={ui.btnGhost} disabled={guardar.isPending} onClick={cerrar}>Cancelar</button>
      <button type="button" className={ui.btnPrimary} disabled={guardar.isPending || !nombre.trim() || !(ciudadElegida || ciudadFija) || !!exacto || ((requiereCoordenadas || lat !== '' || lng !== '') && !punto)}
        onClick={() => guardar.mutate()}>{guardar.isPending ? 'Guardando…' : 'Guardar lugar'}</button></footer>
  </DialogoCatalogo>;
}
