import { useRef, useState, type ReactNode } from 'react';
import { MapaGoogle, type MarcaGoogle, type EnfoqueGoogle, type PuntoGoogle } from '../../components/ui/MapaGoogle';
import { coordenadasGoogle } from '../../lib/google-maps';
import type { LugarMapa, ParadaUrbana } from '../../lib/api/endpoints';
import { BuscadorSitios } from '../../components/ui/BuscadorSitios';
import styles from '../../components/ui/MarcoMapa.module.css';

/** Una parada de otra ruta de la línea: punto de referencia que se puede reusar. */
export interface Referencia {
  nombre: string;
  lat: number;
  lng: number;
  /** Las rutas que ya paran ahí. */
  rutas: string[];
  /** Arranca o termina alguna ruta ahí. */
  terminal?: boolean;
  /** Parada común de la línea (con nombre, guardada para reusarla). */
  comun?: boolean;
  lugarId?: number;
}

/** Con más paradas que esto, solo se muestran las principales (como las ciudades en el mapa de viaje). */
const MAX_REFERENCIAS = 25;

/** Las referencias que se dibujan: todas si son pocas; si no, donde arrancan o terminan rutas y donde paran varias. */
export function referenciasVisibles(refs: Referencia[]): Referencia[] {
  if (refs.length <= MAX_REFERENCIAS) return refs;
  return refs.filter((r) => r.comun || r.terminal || r.rutas.length > 1);
}

export function MapaParadas({
  paradas,
  recorrido,
  onAgregar,
  onMover,
  onBuscar,
  referencias = [],
  pista,
  segmentos,
  modos = [],
  tramoActivo = null,
  pasos = [],
  onLinea,
  onMoverPaso,
  onQuitarPaso,
  herramientas,
  sitiosPropios,
  alto = 560,
}: {
  paradas: ParadaUrbana[];
  recorrido: [number, number][];
  onAgregar?: (lat: number, lng: number, nombre?: string, lugarId?: number) => void;
  onMover?: (indice: number, lat: number, lng: number) => void;
  /** Con esto, el mapa trae un buscador de sitios de la zona en pantalla (sectores, calles, plazas). */
  onBuscar?: (l: LugarMapa) => void;
  /** Paradas de las otras rutas de la línea, como puntos de referencia. */
  referencias?: Referencia[];
  /** La indicación de qué hacer ahora, dentro del mapa (como en el de viaje). */
  pista?: ReactNode;
  /** La línea de cada tramo (de la parada i a la siguiente); si no viene, se dibuja `recorrido` entero. */
  segmentos?: [number, number][][];
  /** Cómo va cada tramo: por calles o dibujado a mano (este se ve punteado). */
  modos?: ('calles' | 'mano')[];
  /** El tramo que se está dibujando a mano (resaltado). */
  tramoActivo?: number | null;
  /** Puntos de paso de todos los tramos. */
  pasos?: { tramo: number; indice: number; lat: number; lng: number }[];
  /** Tocar la línea de un tramo: ahí va un punto de paso nuevo. */
  onLinea?: (tramo: number, lat: number, lng: number) => void;
  onMoverPaso?: (tramo: number, indice: number, lat: number, lng: number) => void;
  onQuitarPaso?: (tramo: number, indice: number) => void;
  /** Sitios propios que el buscador ofrece primero (las paradas comunes de la línea). */
  sitiosPropios?: LugarMapa[];
  /** Controles junto al buscador (qué agrega el próximo toque). */
  herramientas?: ReactNode;
  /** Alto fijo en px, o 0 para que ocupe todo el espacio disponible. */
  alto?: number;
}) {
  const mapaRef = useRef<google.maps.Map | null>(null);
  const [enfocar, setEnfocar] = useState<EnfoqueGoogle | null>(null);
  const marcas: MarcaGoogle[] = [
    ...referenciasVisibles(referencias)
      .filter(r => !paradas.some(p => Math.abs(p.lat - r.lat) < 1e-5 && Math.abs(p.lng - r.lng) < 1e-5))
      .map(r => ({
        ...r, titulo: [r.nombre, ...r.rutas].join(' · '), tamano: r.comun ? 8 : 5,
        prioridad: 1, color: r.comun ? '#2563eb' : '#49618b',
        seleccionar: onAgregar && (() => onAgregar(r.lat, r.lng, r.nombre, r.lugarId)),
      })),
    ...paradas.map((p, i) => ({
      ...p, titulo: p.nombre || 'Parada ' + (i + 1),
      etiqueta: i === 0 ? 'A' : i === paradas.length - 1 ? 'B' : String(i + 1),
      prioridad: 30, mover: onMover && ((punto: PuntoGoogle) => onMover(i, punto.lat, punto.lng)),
    })),
    ...pasos.map(p => ({
      ...p, titulo: 'Punto de paso · arrastra para mover o toca para quitar', prioridad: 20, tamano: 7,
      color: modos[p.tramo] === 'mano' ? '#d97706' : '#2563eb',
      seleccionar: onQuitarPaso && (() => onQuitarPaso(p.tramo, p.indice)),
      mover: onMoverPaso && ((punto: PuntoGoogle) => onMoverPaso(p.tramo, p.indice, punto.lat, punto.lng)),
    })),
  ];
  const lineas = (segmentos?.length ? segmentos : [recorrido]).map((tramo, i) => ({
    puntos: tramo.map(coordenadasGoogle), color: tramoActivo === i ? '#d97706' : '#2563eb',
    ancho: 6, opacidad: modos[i] === 'mano' ? 0.65 : 0.9,
    seleccionar: segmentos && onLinea ? ((p: { lat: number; lng: number }) => onLinea(i, p.lat, p.lng)) : undefined,
  }));
  const encuadre = recorrido.length ? recorrido.map(coordenadasGoogle) : paradas.length ? paradas : referencias;
  const zona = (): [number, number, number, number] | null => {
    const b = mapaRef.current?.getBounds()?.toJSON();
    return b ? [b.west, b.south, b.east, b.north] : null;
  };

  return (
    <div className={styles.marco} style={alto ? { height: alto, minHeight: 0 } : { flex: 1, height: 'auto', minHeight: 0 }}>
      <MapaGoogle className={styles.mapa} style={{ position: 'absolute', inset: 0 }} etiqueta="Mapa de paradas urbanas" marcas={marcas} lineas={lineas}
        encuadre={encuadre} enfocar={enfocar} onMapa={m => { mapaRef.current = m; }}
        onToque={onAgregar && (p => onAgregar(p.lat, p.lng))} />
      {(onBuscar || herramientas) && (
        <div className={styles.arriba}>
          {onBuscar && <BuscadorSitios
            modo="ciudad"
            zona={zona}
            locales={sitiosPropios}
            etiqueta="Buscar un sitio en esta zona"
            placeholder="Buscar parada: plaza, calle, sector…"
            onElegir={(l) => {
              setEnfocar({ lat: l.lat, lng: l.lng, clave: String(Date.now()), zoom: 16 });
              onBuscar(l);
            }}
          />}
          {herramientas}
        </div>
      )}
      {(pista || referencias.length > 0) && (
        <div className={styles.abajo} aria-live="polite">
          {referencias.length > 0 && (
            <span className={styles.leyenda}>
              <i aria-hidden />{' '}
              {referencias.some((r) => r.comun)
                ? 'Paradas comunes y de tus otras rutas'
                : referencias.length > MAX_REFERENCIAS
                  ? 'Paradas principales de tus otras rutas'
                  : 'Paradas de tus otras rutas'}
            </span>
          )}
          {pista && <span>{pista}</span>}
        </div>
      )}
    </div>
  );
}
