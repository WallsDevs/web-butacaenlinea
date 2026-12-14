import { useEffect, useRef, useState, type ReactNode } from 'react';
import { SkeletonFilas } from '../../components/ui/Skeleton';
import { useModulos } from '../../lib/useModulos';
import { AvisoIntegracion } from '../../components/ui/AvisoIntegracion';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  eliminarRuta,
  eliminarRutaUrbana,
  getRutasDeLinea,
  getRutasUrbanas,
  getCiudades,
  guardarRuta,
  guardarRutaUrbana,
} from '../../lib/api/endpoints';
import { useAuth } from '../../stores/auth';
import { ApiError } from '../../lib/api/client';
import { textoTarifa } from '../../lib/urbano';
import { duracion } from '../../lib/time';
import { ModalRutaViaje, type FormRuta } from './ModalRutaViaje';
import { StatusChip } from '../../components/ui/StatusChip';
import { EditorRutaUrbana, nuevaFormUrbana, paradasParaGuardar, tramosDe, trazadoDe, type FormUrbana } from '../urbano/EditorRutaUrbana';
import type { Referencia } from '../urbano/MapaParadas';
import type { RutaUrbanaDto } from '../../lib/api/endpoints';
import type { LugarRuta, RutaDto, TipoSalida, TipoViaje } from '../../lib/api/types';
import { urbanaParaAgenda, type RutaProgramable } from './tiposSalida';
import ui from '../../components/ui/ui.module.css';
import styles from '../flota/flota.module.css';
import panel from './Programacion.module.css';
import modal from './ModalRutaViaje.module.css';
import { PuntoSalida } from '../../components/ui/PuntoSalida';
import { resolverPuntoEmbarque } from '../../lib/embarque';
import { IconoNav } from '../../app/iconos';
import { DialogoCatalogo } from '../../components/ui/DialogoCatalogo';
import { getRutasBiblioteca, prepararRutaBiblioteca } from '../../lib/api/biblioteca';
import { claveLugar, errorCatalogo as errorBiblioteca, useActualizarCatalogo } from '../../lib/api/lugares';
import org from '../organizacion/Organizacion.module.css';


const NUEVA: FormRuta = {
  documentId: null,
  tipoViaje: 'nacional',
  tarifaBs: '', tarifaLargaBs: '', modoTarifa: 'unica', preventaExtraurbana: false,
  paradas: [],
  codigo: '',
  origen: '',
  destino: '',
  duracionMin: '',
  distanciaKm: '',
  tarifas: [{ claseServicio: 'estandar', precioUsd: '' }],
  idaYVuelta: true,
  origenLugarId: null,
  destinoLugarId: null,
  origenLugar: null,
  destinoLugar: null,
};

function lugarParaGuardar(lugar: LugarRuta | null): LugarRuta | null {
  const nombre = lugar?.nombre?.trim() || null;
  if (!lugar || (!nombre && (lugar.lat == null || lugar.lng == null))) return null;
  return { ...lugar, nombre };
}

function formDeRuta(r: RutaDto, regreso?: RutaDto): FormRuta {
  return {
    documentId: r.documentId,
    tipoViaje: r.tipoViaje ?? 'nacional',
    tarifaBs: String(r.tarifaBs ?? ''), tarifaLargaBs: String(r.tarifaLargaBs ?? ''),
    modoTarifa: r.tarifaLargaBs != null ? 'corto_largo' : 'unica',
    paradas: [...(r.paradas ?? [])].sort((a, b) => a.orden - b.orden),
    preventaExtraurbana: !!r.tarifas?.some(t => t.precioUsd > 0),
    codigo: r.codigo ?? '',
    origen: r.origen,
    destino: r.destino,
    duracionMin: String(r.duracionMin ?? ''),
    distanciaKm: String(r.distanciaKm ?? ''),
    // El precio de vuelta de cada clase sale de la ruta enlazada ('' = el mismo de la ida)
    tarifas: (r.tarifas ?? []).map((t) => {
      const pv = regreso?.tarifas?.find((v) => v.claseServicio === t.claseServicio)?.precioUsd;
      return { claseServicio: t.claseServicio, precioUsd: String(t.precioUsd), precioVuelta: pv != null && pv !== t.precioUsd ? String(pv) : '' };
    }),
    idaYVuelta: Boolean(r.idaYVuelta || r.inversaId),
    origenLugarId: r.origenLugarId ?? null,
    destinoLugarId: r.destinoLugarId ?? regreso?.origenLugarId ?? null,
    origenLugar: r.origenLugar ?? null,
    destinoLugar: r.destinoLugar ?? regreso?.origenLugar ?? null,
  };
}

/** «San Cristóbal», «san cristobal» y «SAN CRISTÓBAL» son la misma ciudad. */
const normalizar = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();

const NOMBRE_CLASE: Record<string, string> = { estandar: 'Estándar', semicama: 'Semicama', vip: 'VIP Cama', cama_ejecutivo: 'Cama Ejecutivo' };

function tarifaProgramada(ruta: RutaDto, regreso?: RutaDto) {
  if (ruta.tipoViaje === 'extraurbano') return ruta.tarifaBs ? textoTarifa({
    tarifaBs: ruta.tarifaBs, tarifaCortaBs: ruta.tarifaBs, tarifaLargaBs: ruta.tarifaLargaBs,
    modoTarifa: ruta.tarifaLargaBs ? 'corto_largo' : 'unica',
  }) : 'Configurar tarifa a bordo';

  if (!ruta.tarifas?.length) return '—';
  return <dl className={panel.precios}>{ruta.tarifas.map(tarifa => {
    const vuelta = regreso?.tarifas?.find(t => t.claseServicio === tarifa.claseServicio)?.precioUsd;
    const difiere = vuelta != null && vuelta !== tarifa.precioUsd;
    return <div key={tarifa.claseServicio}>
      <dt>{NOMBRE_CLASE[tarifa.claseServicio] ?? tarifa.claseServicio}</dt>
      <dd>
        <span>{difiere && 'Ida '}${tarifa.precioUsd}</span>
        {difiere && <span>Vuelta ${vuelta}</span>}
      </dd>
    </div>;
  })}</dl>;
}

/** Las paradas de las otras rutas urbanas de la línea, juntas si están en el mismo sitio. */
function referenciasUrbanas(urbanas: RutaUrbanaDto[], actual: string | null): Referencia[] {
  const porSitio = new Map<string, Referencia>();
  for (const u of urbanas) {
    if (u.documentId === actual) continue;
    const lista = u.paradas ?? [];
    lista.forEach((p, i) => {
      if (p.lat == null || p.lng == null) return;
      const clave = `${p.lat.toFixed(4)},${p.lng.toFixed(4)}`;
      const terminal = i === 0 || i === lista.length - 1;
      const r = porSitio.get(clave);
      if (r) {
        if (!r.rutas.includes(u.nombre)) r.rutas.push(u.nombre);
        r.terminal ||= terminal;
      } else porSitio.set(clave, { nombre: p.nombre || 'Parada', lat: p.lat, lng: p.lng, rutas: [u.nombre], terminal });
    });
  }
  return [...porSitio.values()];
}

const TIPOS_RUTA = { urbana: 'Urbana', extraurbano: 'Extraurbana', nacional: 'Nacional', tours: 'Tours' } as const;
type TipoRuta = keyof typeof TIPOS_RUTA;
type Filtro = 'todas' | TipoRuta;

/**
 * Todas las rutas de la línea en una sola tabla: las de viaje (entre
 * ciudades, con asientos y salidas) y las urbanas (cobro a bordo), con
 * filtro por tipo y búsqueda. Un solo «Nueva ruta» pregunta el tipo.
 */
export default function EmpresaRutas({ abrirNueva = 0, tipoParaSalida, edicion, onFinRutaParaSalida }: {
  abrirNueva?: number;
  tipoParaSalida?: TipoSalida;
  edicion?: { viaje: RutaDto; vuelta?: RutaDto } | { urbana: RutaUrbanaDto };
  onFinRutaParaSalida?: (ruta: RutaProgramable | null) => void;
}) {
  const queryClient = useQueryClient();
  const { integracionActiva, tiene } = useModulos();
  const conBoleteria = tiene('boleteria');
  const conUrbanas = tiene('urbano');
  const permiteProgramadas = !integracionActiva && conBoleteria;
  const [form, setForm] = useState<FormRuta | null>(() => {
    if (!tipoParaSalida || tipoParaSalida === 'urbano' || !permiteProgramadas) return null;
    return edicion && 'viaje' in edicion ? formDeRuta(edicion.viaje, edicion.vuelta) : { ...NUEVA, tipoViaje: tipoParaSalida };
  });
  const [errorRutaViaje, setErrorRutaViaje] = useState<string | null>(null);
  // Ciudades comunes a todas las líneas: origen y destino se eligen de aquí
  // Se reintenta solo (p. ej. si el API estaba reiniciando) y al abrir el formulario si falló
  const { data: ciudades, error: errorCiudades, refetch: recargarCiudades, isFetching: cargandoCiudades } = useQuery({ queryKey: ['ciudades'], queryFn: getCiudades, enabled: Boolean(form), staleTime: 600_000, retry: 3 });
  useEffect(() => {
    if (form && errorCiudades) void recargarCiudades();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [Boolean(form)]);
  const ciudadOficial = (t: string) => (ciudades ?? []).find((c) => normalizar(c.nombre) === normalizar(t))?.nombre ?? null;
  const [filtro, setFiltro] = useState<Filtro>('todas');
  const [buscar, setBuscar] = useState('');
  const [bibliotecaAbierta, abrirBiblioteca] = useState(false);
  const [buscarBiblioteca, setBuscarBiblioteca] = useState('');
  const actualizarCatalogo = useActualizarCatalogo();

  const slug = useAuth((s) => s.usuario)?.linea?.slug;
  const consultaRutas = useQuery({ queryKey: ['rutas', slug, 'catalogo'], queryFn: () => getRutasDeLinea(slug), enabled: conBoleteria && !tipoParaSalida });

  const rutas = conBoleteria ? consultaRutas.data : undefined;

  // En las rutas urbanas la empresa define la tarifa en bolívares.
  const [formUrbana, setFormUrbana] = useState<FormUrbana | null>(() => tipoParaSalida === 'urbano' && conUrbanas ? nuevaFormUrbana(edicion && 'urbana' in edicion ? edicion.urbana : undefined) : null);
  const [errorUrbana, setErrorUrbana] = useState<string | null>(null);
  // Un fallo al guardar se dice con su código: antes el modal se quedaba mudo
  const explicar = (e: unknown) =>
    e instanceof ApiError
      ? e.status === 401
        ? 'Tu sesión venció: vuelve a entrar y guarda de nuevo.'
        : e.code === 'lugar_catalogo_invalido' ? 'Elige un lugar activo del catálogo que corresponda al tipo de ruta y la ciudad.'
        : e.code === 'punto_embarque_requerido' ? 'Completa el punto de salida de cada sentido de la ruta.'
        : e.code === 'tarifa_invalida' || e.code === 'tarifas_invalidas' ? 'Revisa los importes de la ruta e indica valores positivos con hasta dos decimales.'
        : e.code === 'tramos_invalidos'
          ? 'Revisa los cortes de tarifa: cada tramo necesita precio y deben ir en orden.'
          : `No se pudo guardar (${e.status || 'sin conexión'} · ${e.code}).`
      : 'No se pudo guardar.';
  const consultaUrbanas = useQuery({ queryKey: ['rutas-urbanas', slug], queryFn: getRutasUrbanas, enabled: conUrbanas && (!tipoParaSalida || tipoParaSalida === 'urbano') });
  const urbanas = conUrbanas ? consultaUrbanas.data : undefined;
  const biblioteca = useQuery({ queryKey: ['biblioteca-rutas', slug], queryFn: () => getRutasBiblioteca(), enabled: bibliotecaAbierta, staleTime: 30_000 });
  const importar = useMutation({
    mutationFn: prepararRutaBiblioteca,
    onSuccess: async plantilla => {
      await actualizarCatalogo();
      abrirBiblioteca(false);
      if (plantilla.tipo === 'urbano' && conUrbanas) {
        setErrorUrbana(null);
        setForm(null);
        setFormUrbana({ ...nuevaFormUrbana(), nombre: plantilla.nombre, circuito: plantilla.circuito,
          paradas: plantilla.lugares.map((l, i) => ({ lugarId: l.id, nombre: l.nombre, lat: l.lat!, lng: l.lng!, orden: i + 1 })) });
      } else if (plantilla.tipo !== 'urbano' && permiteProgramadas) {
        const origen = plantilla.lugares[0];
        const destino = plantilla.lugares[plantilla.lugares.length - 1];
        setErrorRutaViaje(null);
        setFormUrbana(null);
        setForm({ ...NUEVA, tipoViaje: plantilla.tipo, origen: origen.ciudad ?? '', destino: destino.ciudad ?? '', idaYVuelta: plantilla.idaYVuelta,
          origenLugarId: origen.id, destinoLugarId: destino.id, origenLugar: origen, destinoLugar: destino,
          paradas: plantilla.lugares.slice(1, -1).map((l, i) => ({ lugarId: l.id, nombre: l.nombre, ciudad: l.ciudad, orden: i + 1 })) });
      }
    },
  });
  const guardarUrbana = useMutation({
    mutationFn: (f: FormUrbana) =>
      guardarRutaUrbana(f.documentId, {
        nombre: f.nombre.trim(),
        modoTarifa: f.modoTarifa,
        ...(f.modoTarifa === 'corto_largo'
          ? { tarifaCortaBs: Number(f.tarifaCortaBs), tarifaLargaBs: Number(f.tarifaLargaBs) }
          : { tarifaBs: f.modoTarifa === 'tramos' ? Math.min(...tramosDe(f).map(t => t.precioBs)) : Number(f.tarifaBs) }),
        tramos: tramosDe(f),
        circuito: f.circuito,
        letreros: f.letreros,
        activa: f.activa,
        // El trazo por las calles y las paradas con nombre: lo que ve el pasajero
        recorrido: f.recorrido,
        // Cómo se arma cada tramo (puntos de paso o a mano), para poder seguir editándolo
        trazado: trazadoDe(f),
        paradas: paradasParaGuardar(f),
      }),
    onSuccess: async (ruta) => {
      await queryClient.invalidateQueries({ queryKey: ['rutas-urbanas'] });
      queryClient.invalidateQueries({ queryKey: ['rutas-urbanas-publicas'] });
      queryClient.invalidateQueries({ queryKey: ['empresa-salidas'] });
      setFormUrbana(null);
      setErrorUrbana(null);
      if (tipoParaSalida) onFinRutaParaSalida?.(urbanaParaAgenda(ruta));
    },
    onError: (e) => setErrorUrbana(explicar(e)),
  });
  const eliminarUrbana = useMutation({
    mutationFn: (id: string) => eliminarRutaUrbana(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['rutas-urbanas'] }),
  });
  const cambiarEstadoUrbana = useMutation({
    mutationFn: ({ id, activa }: { id: string; activa: boolean }) => guardarRutaUrbana(id, { activa }),
    onSuccess: () => {
      eliminarUrbana.reset();
      queryClient.invalidateQueries({ queryKey: ['rutas-urbanas'] });
      queryClient.invalidateQueries({ queryKey: ['rutas-urbanas-publicas'] });
    },
  });

  const guardar = useMutation({
    mutationFn: (f: FormRuta) =>
      guardarRuta(f.documentId, {
        codigo: f.codigo,
        tipoViaje: f.tipoViaje,
        ...(f.tipoViaje === 'extraurbano' && {
          tarifaBs: Number(f.tarifaBs),
          tarifaLargaBs: f.modoTarifa === 'corto_largo' ? Number(f.tarifaLargaBs) : null,
          paradas: f.paradas.map((p, i) => ({ ...p, nombre: p.nombre.trim(), orden: i + 1 })),
        }),
        nombre: [f.codigo.trim() && `Ruta ${f.codigo.trim()}`, `${ciudadOficial(f.origen) ?? f.origen} — ${ciudadOficial(f.destino) ?? f.destino}`].filter(Boolean).join(' · '),
        origen: ciudadOficial(f.origen) ?? f.origen,
        destino: ciudadOficial(f.destino) ?? f.destino,
        idaYVuelta: f.idaYVuelta,
        origenLugarId: f.origenLugarId,
        destinoLugarId: f.destinoLugarId,
        origenLugar: lugarParaGuardar(f.origenLugar),
        destinoLugar: lugarParaGuardar(f.destinoLugar),
        // Cada clase con su precio de vuelta si es distinto; si no, el mismo de la ida
        ...(f.idaYVuelta
          ? {
              tarifasVuelta: f.tarifas
                .filter((t) => (f.tipoViaje !== 'extraurbano' || f.preventaExtraurbana) && t.claseServicio && Number(t.precioUsd) > 0)
                .map((t) => ({ claseServicio: t.claseServicio, precioUsd: Number(t.precioVuelta) > 0 ? Number(t.precioVuelta) : Number(t.precioUsd) })),
            }
          : {}),
        duracionMin: Number(f.duracionMin) || 0,
        distanciaKm: Number(f.distanciaKm) || 0,
        tarifas: f.tarifas
          .filter((t) => (f.tipoViaje !== 'extraurbano' || f.preventaExtraurbana) && t.claseServicio && Number(t.precioUsd) > 0)
          .map((t) => ({ claseServicio: t.claseServicio, precioUsd: Number(t.precioUsd) })),
        ...(!f.documentId && { activa: true }),
      }),
    onSuccess: async (ruta) => {
      await queryClient.invalidateQueries({ queryKey: ['rutas'] });
      queryClient.invalidateQueries({ queryKey: ['rutas-publicas'] });
      queryClient.invalidateQueries({ queryKey: ['empresa-salidas'] });
      queryClient.invalidateQueries({ queryKey: ['salidas-home'] });
      queryClient.invalidateQueries({ queryKey: ['salidas'] });
      setForm(null);
      setErrorRutaViaje(null);
      if (tipoParaSalida) onFinRutaParaSalida?.(ruta);
    },
    onError: (e) => {
      const d = (e instanceof ApiError ? e.details : {}) as { valor?: string; sugerencias?: string[]; salidas?: number };
      setErrorRutaViaje(
        e instanceof ApiError && e.code === 'ciudad_desconocida'
          ? `«${d.valor}» no está en la lista de ciudades.${d.sugerencias?.length ? ` ¿Quisiste decir ${d.sugerencias.join(', ')}?` : ''} Si falta, pídele a Butaca En Línea que la agregue.`
          : e instanceof ApiError && e.code === 'origen_igual_destino'
            ? 'El origen y el destino no pueden ser la misma ciudad.'
            : e instanceof ApiError && e.code === 'lugar_lejos_de_ciudad'
              ? `El sitio marcado queda a ${(d as { km?: number }).km} km de ${(d as { ciudad?: string }).ciudad}: márcalo dentro de esa ciudad.`
              : e instanceof ApiError && e.code === 'regreso_con_salidas'
              ? `La vuelta tiene ${d.salidas} salida(s) programada(s): cancélalas antes de quitar el ida y vuelta.`
              : explicar(e)
      );
    },
  });

  const eliminar = useMutation({
    mutationFn: (id: string) => eliminarRuta(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['rutas'] }),
  });

  // Abrir el modal de creación del tipo pedido (con integración, solo urbanas: las de viaje vienen del sistema de la línea)
  const abrirNuevo = (t: TipoRuta = filtro !== 'todas' ? filtro : permiteProgramadas ? 'nacional' : 'urbana') => {
    if (t === 'urbana' ? !conUrbanas : !permiteProgramadas) t = permiteProgramadas ? 'nacional' : 'urbana';
    if (t === 'urbana' && !conUrbanas) return;
    setErrorRutaViaje(null);
    setErrorUrbana(null);
    if (t === 'urbana') {
      setForm(null);
      setFormUrbana(nuevaFormUrbana());
    } else {
      setFormUrbana(null);
      setForm({ ...NUEVA, tipoViaje: t });
    }
  };
  // Solo un clic NUEVO abre el modal: al volver de Salidas la pestaña se monta otra vez con el
  // contador ya en 1, y antes eso reabría el modal solo
  const clicVisto = useRef(abrirNueva);
  useEffect(() => {
    if (abrirNueva === clicVisto.current) return;
    clicVisto.current = abrirNueva;
    abrirNuevo();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [abrirNueva]);

  const tiposDisponibles = (Object.keys(TIPOS_RUTA) as TipoRuta[]).filter(t => t === 'urbana' ? conUrbanas : conBoleteria);
  const tiposEditables = tiposDisponibles.filter(t => t === 'urbana' ? !form?.documentId : permiteProgramadas);
  const selectorTipo = !tipoParaSalida && tiposEditables.length > 1 ? (
    <div className={modal.modalidades} role="group" aria-label="Tipo de ruta">
      {tiposEditables.map(id => (
        <button type="button" key={id} aria-pressed={id === (form?.tipoViaje ?? 'urbana')}
          disabled={guardar.isPending || guardarUrbana.isPending}
          onClick={() => {
            if (id === (form?.tipoViaje ?? 'urbana')) return;
            if (form && id !== 'urbana') {
              const cambiaEmbarque = (form.tipoViaje === 'nacional') !== (id === 'nacional');
              setForm({
                ...form, tipoViaje: id,
                ...(cambiaEmbarque && { origenLugar: null, destinoLugar: null, origenLugarId: null, destinoLugarId: null }),
              });
              setErrorRutaViaje(null);
            } else abrirNuevo(id);
          }}>{TIPOS_RUTA[id]}</button>
      ))}
    </div>
  ) : undefined;

  // Una sola lista con las dos clases de ruta
  interface Fila {
    clave: string;
    tipo: TipoViaje | 'urbana';
    titulo: string;
    sub: string;
    embarque: ReturnType<typeof resolverPuntoEmbarque>;
    embarqueVuelta?: ReturnType<typeof resolverPuntoEmbarque>;
    revisarEmbarque: boolean;
    letreros?: string[];
    medida: string;
    precio: ReactNode;
    texto: string;
    editar: () => void;
    eliminar: () => void;
    inactiva?: boolean;
    reactivar?: () => void;
    bloqueada: boolean;
  }
  const filas: Fila[] = [
    ...(rutas ?? [])
      // La vuelta enlazada no se lista: la ida se muestra como «A ⇄ B»
      .filter((r) => !r.inversaId || !(rutas ?? []).some((x) => x.id === r.inversaId) || r.id < r.inversaId)
      .map((r): Fila => ({
      clave: `n-${r.documentId}`,
      tipo: r.tipoViaje ?? 'nacional',
      titulo: r.idaYVuelta ? `${r.origen} ⇄ ${r.destino}` : `${r.origen} → ${r.destino}`,
      sub: [r.codigo ? `Código ${r.codigo}` : '', r.inversaId ? '' : r.idaYVuelta ? 'Ida y vuelta' : 'Solo ida'].filter(Boolean).join(' · '),
      embarque: resolverPuntoEmbarque(r),
      revisarEmbarque: !r.origenLugarId || Boolean(r.inversaId && !(r.destinoLugarId ?? rutas?.find(x => x.id === r.inversaId)?.origenLugarId)),
      embarqueVuelta: r.inversaId ? resolverPuntoEmbarque(rutas?.find(x => x.id === r.inversaId)
        ?? { tipoViaje: r.tipoViaje, origenLugar: r.destinoLugar }) : undefined,
      medida: r.duracionMin ? duracion(r.duracionMin) : '—',
      precio: tarifaProgramada(r, r.idaYVuelta ? rutas?.find(x => x.id === r.inversaId) : undefined),
      texto: [r.codigo, r.origen, r.destino, resolverPuntoEmbarque(r).nombre, r.destinoLugar?.nombre].filter(Boolean).join(' '),
      editar: () => setForm(formDeRuta(r, rutas?.find(x => x.id === r.inversaId))),
      eliminar: () => {
        if (confirm(`¿Eliminar la ruta ${r.origen} → ${r.destino}?`)) eliminar.mutate(r.documentId);
      },
      bloqueada: !permiteProgramadas,
    })),
    ...(urbanas ?? []).map((u): Fila => ({
      clave: `u-${u.documentId}`,
      tipo: 'urbana',
      titulo: u.nombre,
      sub: u.circuito ? 'Circuito' : u.paradas?.at(-1)?.nombre ? `Hasta ${u.paradas.at(-1)?.nombre}` : '',
      embarque: resolverPuntoEmbarque({ ...u, tipoViaje: 'urbano' }),
      revisarEmbarque: !u.paradas?.slice().sort((a, b) => a.orden - b.orden)[0]?.lugarId,
      letreros: u.letreros,
      medida: u.paradas?.length ? `${u.paradas.length} paradas` : '—',
      precio: textoTarifa(u),
      inactiva: !u.activa,
      reactivar: !u.activa ? () => cambiarEstadoUrbana.mutate({ id: u.documentId, activa: true }) : undefined,
      texto: `${u.nombre} ${(u.paradas ?? []).map((p) => p.nombre).join(' ')}`,
      editar: () => {
        setFormUrbana(nuevaFormUrbana(u));
      },
      eliminar: () => {
        if (confirm(`¿Eliminar la ruta urbana ${u.nombre}?`)) eliminarUrbana.mutate(u.documentId);
      },
      bloqueada: false,
    })),
  ];
  const q = normalizar(buscar);
  const visibles = filas
    .filter((f) => filtro === 'todas' || f.tipo === filtro)
    .filter((f) => !q || normalizar(f.texto).includes(q));
  const cargando = consultaRutas.isLoading || consultaUrbanas.isLoading;
  const errorCatalogo = (conBoleteria && consultaRutas.isError) || (conUrbanas && consultaUrbanas.isError);
  const filtrado = Boolean(q || filtro !== 'todas');
  const rutaConSalidas = urbanas?.find(ruta => ruta.documentId === eliminarUrbana.variables);

  return (
    <>
      {!tipoParaSalida && integracionActiva && <AvisoIntegracion que="rutas de viaje y tarifas" />}
      {!tipoParaSalida && <section className={panel.panel} aria-labelledby="titulo-catalogo">
        <header className={panel.cabecera}>
          <div>
            <h2 id="titulo-catalogo">Catálogo de rutas</h2>
            {!cargando && !errorCatalogo && <p aria-live="polite">{visibles.length} {visibles.length === 1 ? 'ruta' : 'rutas'}{filtrado ? ` de ${filas.length}` : ' en la línea'}</p>}
          </div>
          <div className={org.acciones}>
            {filtrado && <button type="button" className={panel.restablecer} onClick={() => { setFiltro('todas'); setBuscar(''); }}>Restablecer filtros</button>}
            {(conUrbanas || permiteProgramadas) && <button type="button" className={ui.btnSecondary} onClick={() => {
              importar.reset(); setBuscarBiblioteca(''); abrirBiblioteca(true);
            }}>Usar ruta de la biblioteca</button>}
          </div>
        </header>
        <div className={panel.filtros}>
          <label className={panel.campo}>Tipo de ruta
            <select className={ui.fieldInput} aria-label="Filtrar por tipo de ruta" value={filtro} onChange={(e) => setFiltro(e.target.value as Filtro)}>
              <option value="todas">Todos los tipos</option>
              {tiposDisponibles.map(id => (
                <option key={id} value={id}>{TIPOS_RUTA[id]} · {filas.filter((f) => f.tipo === id).length}</option>
              ))}
            </select>
          </label>
          <label className={panel.campo}>Buscar ruta
            <span className={panel.buscar}>
              <IconoNav id="viajar" size={18} />
              <input className={ui.fieldInput} type="search" placeholder="Ciudad, código o nombre" value={buscar} onChange={(e) => setBuscar(e.target.value)} />
            </span>
          </label>
        </div>
        {cambiarEstadoUrbana.isError && <p role="alert" className={panel.error}>{cambiarEstadoUrbana.error instanceof ApiError && cambiarEstadoUrbana.error.code === 'punto_embarque_requerido'
          ? 'Edita la ruta y agrega su parada de salida para activarla.' : 'No se pudo cambiar el estado de la ruta. Inténtalo de nuevo.'}</p>}
        {(eliminarUrbana.isError || eliminar.isError) && <div role="alert" className={panel.error}>
          {eliminarUrbana.error instanceof ApiError && eliminarUrbana.error.code === 'ruta_con_salidas' ? <>
            Esta ruta tiene salidas registradas y se conserva en el historial.{' '}
            {rutaConSalidas?.activa &&
              <button type="button" className={panel.restablecer} disabled={cambiarEstadoUrbana.isPending}
                onClick={() => cambiarEstadoUrbana.mutate({ id: rutaConSalidas.documentId, activa: false })}>Desactivar ruta</button>}
          </> : eliminarUrbana.error instanceof ApiError && eliminarUrbana.error.code === 'ruta_con_turno_abierto'
            ? 'Una unidad está de turno en esta ruta. Cierra el turno desde la ficha de la unidad antes de eliminar la ruta.'
            : 'No se pudo eliminar la ruta. Inténtalo de nuevo.'}
        </div>}
        {errorCatalogo && <div className={panel.error} role="alert">
          No se pudo cargar todo el catálogo.{' '}
          <button type="button" className={panel.restablecer} onClick={() => {
            if (conBoleteria && consultaRutas.isError) void consultaRutas.refetch();
            if (conUrbanas && consultaUrbanas.isError) void consultaUrbanas.refetch();
          }}>Reintentar</button>
        </div>}
        {visibles.length > 0 ? (
          <table className={panel.tablaRutas} aria-label="Rutas de la línea">
            <thead><tr><th scope="col">Recorrido</th><th scope="col">Tipo de ruta</th><th scope="col">Duración o paradas</th><th scope="col">Tarifa</th><th scope="col">Acciones</th></tr></thead>
            <tbody>{visibles.map((f) => (
              <tr key={f.clave}>
                <th scope="row" className={panel.recorrido}>
                  <strong>{f.titulo}</strong>
                  {f.inactiva && <StatusChip tono="neutral" size="sm">Inactiva</StatusChip>}
                  <small>{f.embarqueVuelta && 'Ida · '}<PuntoSalida punto={f.embarque} /></small>
                  {f.embarqueVuelta && <small>Vuelta · <PuntoSalida punto={f.embarqueVuelta} /></small>}
                  {f.revisarEmbarque && !f.bloqueada && <StatusChip tono="warn" size="sm">Embarque pendiente de vincular</StatusChip>}
                  {f.sub && <small>{f.sub}</small>}
                  {f.letreros?.length ? (
                    <ul className={panel.letreros} aria-label="Letreros de la buseta">
                      {f.letreros.map(letrero => <li key={letrero}>{letrero}</li>)}
                    </ul>
                  ) : null}
                </th>
                <td className={panel.tipo}><StatusChip tono={f.tipo === 'urbana' || f.tipo === 'extraurbano' ? 'ok' : 'info'} size="sm">{TIPOS_RUTA[f.tipo]}</StatusChip></td>
                <td className={panel.medida}><span>{f.tipo === 'urbana' ? 'Recorrido' : 'Duración'}</span>{f.medida}</td>
                <td className={panel.tarifa}><span>Tarifa</span>{f.precio}</td>
                <td className={panel.accionesRuta}>
                  {f.bloqueada ? <small>Solo lectura</small> : <>
                    <button type="button" onClick={f.editar}>Editar</button>
                    {f.reactivar && <button type="button" onClick={f.reactivar} disabled={cambiarEstadoUrbana.isPending}>Reactivar</button>}
                    <button type="button" onClick={f.eliminar}>Eliminar</button>
                  </>}
                </td>
              </tr>
            ))}</tbody>
          </table>
        ) : cargando ? (
          <SkeletonFilas mensaje="Cargando rutas" columnas={4} />
        ) : !errorCatalogo && (
          <div className={panel.vacio} role="status">
            <span className={panel.iconoVacio}><IconoNav id="busetas" size={28} /></span>
            <strong>{filtrado ? 'Sin rutas para estos filtros' : 'Aún no hay rutas registradas'}</strong>
            <p>{filtrado ? 'Prueba con otro tipo de ruta o cambia la búsqueda.' : 'Usa «Nueva ruta» para definir su recorrido y tarifa.'}</p>
          </div>
        )}
      </section>}

      {bibliotecaAbierta && <DialogoCatalogo titulo="Elegir ruta de la biblioteca" cerrar={() => { if (!importar.isPending) abrirBiblioteca(false); }}>
        <div className={org.formulario}>
          <label className={ui.field}><span>Buscar ruta</span><input className={ui.fieldInput} type="search" autoFocus
            placeholder="Nombre o ciudad" value={buscarBiblioteca} onChange={e => setBuscarBiblioteca(e.target.value)} /></label>
          {biblioteca.isPending && <SkeletonFilas mensaje="Cargando biblioteca de rutas" filas={2} columnas={2} />}
          {biblioteca.isError && <p role="alert" className={org.error}>No se pudo cargar la biblioteca.</p>}
          {importar.isError && <p role="alert" className={org.error}>{errorBiblioteca(importar.error)}</p>}
          <ul className={org.lista}>{(Array.isArray(biblioteca.data) ? biblioteca.data : []).filter(r =>
            (r.tipo === 'urbano' ? conUrbanas : permiteProgramadas) && claveLugar([r.nombre, ...r.lugares.map(l => l.ciudad)].join(' ')).includes(claveLugar(buscarBiblioteca)))
            .map(r => <li className={org.fila} key={r.documentId}>
              <div><strong>{r.nombre}</strong><p className={org.suave}>{TIPOS_RUTA[r.tipo === 'urbano' ? 'urbana' : r.tipo]} · {r.lugares.length} lugares</p></div>
              <button className={ui.btnPrimary} disabled={importar.isPending} onClick={() => importar.mutate(r.documentId)}>Usar ruta</button>
            </li>)}</ul>
          {biblioteca.data?.length === 0 && <p className={org.suave}>Todavía no hay rutas publicadas en la biblioteca.</p>}
        </div>
      </DialogoCatalogo>}

      {formUrbana && (
        <EditorRutaUrbana
          inicial={formUrbana}
          referencias={referenciasUrbanas(urbanas ?? [], formUrbana.documentId)}
          cabecera={!formUrbana.documentId ? selectorTipo : undefined}
          error={errorUrbana}
          guardando={guardarUrbana.isPending}
          onGuardar={(f) => guardarUrbana.mutate(f)}
          onCancelar={() => {
            setFormUrbana(null);
            if (tipoParaSalida) onFinRutaParaSalida?.(null);
          }}
        />
      )}

      {form && (
        <div className={styles.velo}>
          <ModalRutaViaje
            form={form}
            setForm={setForm}
            ciudades={ciudades ?? []}
            ciudadOficial={ciudadOficial}
            selectorTipo={selectorTipo}
            error={errorRutaViaje}
            guardando={guardar.isPending}
            onCancelar={() => {
              setForm(null);
              setErrorRutaViaje(null);
              if (tipoParaSalida) onFinRutaParaSalida?.(null);
            }}
            onGuardar={() => guardar.mutate(form)}
            avisoCiudades={
              errorCiudades ? (
                <div style={{ fontSize: 12, color: 'var(--bad-text)' }}>
                  No se pudo cargar la lista de ciudades ({errorCiudades instanceof ApiError ? `${errorCiudades.status || 'sin conexión'} · ${errorCiudades.code}` : 'sin conexión'}).
                  {errorCiudades instanceof ApiError && errorCiudades.status === 404 ? ' El servidor todavía no tiene el catálogo de ciudades: hay que actualizar el API.' : ''}{' '}
                  <button type="button" onClick={() => void recargarCiudades()} disabled={cargandoCiudades} style={{ fontWeight: 700, color: 'var(--blue-600)', cursor: 'pointer' }}>
                    {cargandoCiudades ? 'Reintentando…' : 'Reintentar'}
                  </button>
                </div>
              ) : undefined
            }
          />
        </div>
      )}
    </>
  );
}
