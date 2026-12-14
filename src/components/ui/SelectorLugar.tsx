import { useEffect, useRef, useState } from 'react';
import { SkeletonFilas } from './Skeleton';
import { useMutation, useQuery } from '@tanstack/react-query';
import { claveLugar, errorCatalogo, useActualizarCatalogo, useLugares, type LugarEmbarque, type TipoLugar } from '../../lib/api/lugares';
import { getLugaresBiblioteca, usarLugarBiblioteca } from '../../lib/api/biblioteca';
import { useAuth } from '../../stores/auth';
import { DialogoCatalogo } from './DialogoCatalogo';
import { EditorLugar, type DatosEditorLugar } from './EditorLugar';
import type { LugarInicial } from './ubicacionLugar';
import s from './CatalogoEmbarque.module.css';
import ui from './ui.module.css';

export function SelectorLugar({ etiqueta, tipo, ciudad, lugarId, onCambio, nombreActual, requiereCoordenadas, inicial, usarOrigenRuta, editarEnRuta }: {
  etiqueta: string; tipo: TipoLugar; ciudad?: string | null; lugarId: number | null;
  onCambio: (lugar: LugarEmbarque | null) => void; nombreActual?: string | null;
  usarOrigenRuta?: boolean; requiereCoordenadas?: boolean; inicial?: LugarInicial;
  editarEnRuta?: (datos: DatosEditorLugar) => void;
}) {
  const lugares = useLugares();
  const [abierto, abrir] = useState(false);
  const [busqueda, buscar] = useState('');
  const [consulta, setConsulta] = useState('');
  const [editor, editar] = useState<DatosEditorLugar | null>(null);
  const boton = useRef<HTMLButtonElement>(null);
  const linea = useAuth(s => s.usuario?.linea?.slug);
  const actualizar = useActualizarCatalogo();
  useEffect(() => {
    const t = setTimeout(() => setConsulta(busqueda.trim()), 220);
    return () => clearTimeout(t);
  }, [busqueda]);
  const biblioteca = useQuery({ queryKey: ['biblioteca-lugares', linea, tipo, ciudad, consulta],
    queryFn: () => getLugaresBiblioteca({ tipo, ciudad: ciudad ?? undefined, q: consulta }), enabled: abierto && !editor && !!linea, staleTime: 30_000 });
  const adoptar = useMutation({ mutationFn: usarLugarBiblioteca, onSuccess: async lugar => { await actualizar(); elegir(lugar); } });
  const actual = lugares.data?.find(l => l.id === lugarId);
  const opciones = (lugares.data ?? []).filter(l => l.tipo === tipo && l.activo &&
    (!ciudad || claveLugar(l.ciudad) === claveLugar(ciudad)) &&
    claveLugar(l.nombre + ' ' + (l.ciudad ?? '')).includes(claveLugar(busqueda)));
  function elegir(l: LugarEmbarque | null) {
    onCambio(l); abrir(false); editar(null);
    enfocarSelector();
  }

  function enfocarSelector() {
    requestAnimationFrame(() => boton.current?.focus({ preventScroll: true }));
  }

  function abrirEditor(lugar?: LugarEmbarque) {
    const datos: DatosEditorLugar = {
      lugar, etiqueta, tipoFijo: tipo, ciudadFija: ciudad, requiereCoordenadas,
      inicial: { lat: inicial?.lat ?? null, lng: inicial?.lng ?? null, nombre: busqueda.trim() || inicial?.nombre || nombreActual || null },
      guardado: elegir,
      usar: elegir,
      cerrar: () => editar(null),
    };
    if (editarEnRuta) {
      abrir(false);
      editarEnRuta({ ...datos, cerrar: enfocarSelector });
    } else editar(datos);
  }

  const vinculados = new Set(opciones.filter(l => !requiereCoordenadas || (l.lat != null && l.lng != null)).map(l => l.bibliotecaId));
  const compartidos = Array.isArray(biblioteca.data) ? biblioteca.data.filter(l => !vinculados.has(l.id)) : [];
  return <div className={ui.field}>
    <span className={ui.fieldLabel}>{etiqueta}</span>
    <button ref={boton} type="button" className={s.selector} aria-haspopup="dialog" aria-expanded={abierto}
      aria-label={etiqueta} onClick={() => { buscar(''); setConsulta(''); adoptar.reset(); abrir(true); }}>
      <span>{actual?.nombre || nombreActual || (tipo === 'terminal' ? 'Elegir terminal' : 'Elegir parada')}{actual && !actual.activo ? ' · Archivado' : ''}</span>
      <span aria-hidden="true">⌄</span></button>
    {abierto && !editor && <DialogoCatalogo titulo={etiqueta} cerrar={() => abrir(false)}>
      <div className={s.campos}>
        <input type="search" autoFocus className={ui.fieldInput} aria-label="Buscar lugar" placeholder="Nombre, ciudad, sector o alias" value={busqueda} onChange={e => buscar(e.target.value)}/>
        {lugares.isError ? <p role="alert">No se pudo cargar el catálogo. <button type="button" className={s.enlace} onClick={() => void lugares.refetch()}>Reintentar</button></p> :
          lugares.isPending ? <SkeletonFilas mensaje="Cargando lugares" filas={2} /> :
          <div className={s.lista}>{opciones.map(l => {
            const faltaPin = requiereCoordenadas && (l.lat == null || l.lng == null);
            return <button type="button" key={l.id} aria-pressed={l.id === lugarId} onClick={() => faltaPin ? abrirEditor(l) : elegir(l)}>
              <strong>{l.nombre}</strong><small>{[l.ciudad, faltaPin ? 'Marcar ubicación para usar' : l.bibliotecaId ? 'Biblioteca' : 'De tu línea'].filter(Boolean).join(' · ')}</small></button>;
          })}
          {compartidos.map(l => <button type="button" key={`biblioteca-${l.id}`} disabled={adoptar.isPending} onClick={() => adoptar.mutate(l.id)}>
            <strong>{l.nombre}{l.sentido && ` · ${l.sentido}`}</strong>
            <small>{[l.ciudad, l.sector, 'Biblioteca'].filter(Boolean).join(' · ')}</small>
          </button>)}
          {!opciones.length && !compartidos.length && <p>{biblioteca.isFetching ? 'Consultando la biblioteca…' : 'Ningún lugar coincide con la búsqueda.'}</p>}</div>}
        {adoptar.isError && <p role="alert" className={s.error}>{errorCatalogo(adoptar.error)}</p>}
      </div>
      <footer className={s.pie}>
        {(lugarId != null || nombreActual) && <button type="button" className={s.enlace} onClick={() => elegir(null)}>{usarOrigenRuta ? 'Usar el origen de la ruta' : 'Quitar selección'}</button>}
        {!usarOrigenRuta && <button type="button" className={ui.btnPrimary} onClick={() => abrirEditor()}>{tipo === 'terminal' ? 'Crear terminal' : 'Crear parada'}</button>}
      </footer>
    </DialogoCatalogo>}
    {editor && <EditorLugar {...editor}/>}
  </div>;
}
