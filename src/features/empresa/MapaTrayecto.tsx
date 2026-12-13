import { useEffect, useRef, useState } from 'react';
import { BuscadorSitios } from '../../components/ui/BuscadorSitios';
import { MapaGoogle, type Coordenadas, type MarcaGoogle } from '../../components/ui/MapaGoogle';
import { seleccionLugarEnMapa, type SeleccionLugarMapa } from '../../components/ui/ubicacionLugar';
import { coordenadasGoogle } from '../../lib/google-maps';
import { lugarEn, type Ciudad, type LugarMapa } from '../../lib/api/endpoints';
import type { LugarRuta, TipoViaje } from '../../lib/api/types';
import { trazarPorCalles } from '../urbano/trazado';
import styles from '../../components/ui/MarcoMapa.module.css';

export type Punta = 'origen' | 'destino';
/** Lo que se eligió en el mapa: la ciudad del catálogo y, si se marcó un sitio, el sitio exacto. */
export interface Eleccion {
  ciudad: string;
  lugar: LugarRuta | null;
}
export interface TrazadoTrayecto {
  km: number;
  /** Tiempo estimado en bus (min), si el servicio lo dio. */
  minBus: number | null;
  sobreCalles: boolean;
}

/** Venezuela entera, para cuando aún no hay nada marcado. */
/** El bus tarda más que el carro de OSRM: paradas, subidas, velocidad máxima. */
const FACTOR_BUS = 1.3;


/**
 * El trayecto en el mapa: se busca un sitio (terminal, plaza o ciudad) o se
 * toca el mapa, y queda como salida (A) o llegada (B). Cada sitio pertenece a
 * una ciudad del catálogo común, que es lo que el pasajero busca; el sitio
 * exacto dice dónde se aborda. Las ciudades del catálogo se ven como puntos.
 */
export function MapaTrayecto({
  ciudades,
  tipoViaje,
  origen,
  destino,
  origenLugar,
  destinoLugar,
  onElegir,
  onTrazado,
  marcando,
  onMarcando,
  seleccionLugar,
}: {
  ciudades: Ciudad[];
  tipoViaje: TipoViaje;
  origen: string | null;
  destino: string | null;
  origenLugar: LugarRuta | null;
  destinoLugar: LugarRuta | null;
  onElegir: (punta: Punta, e: Eleccion) => void;
  onTrazado?: (t: TrazadoTrayecto | null) => void;
  /** Qué punta marca el próximo toque o búsqueda (la controla el formulario). */
  marcando: Punta;
  onMarcando: (p: Punta) => void;
  seleccionLugar?: SeleccionLugarMapa;
}) {
  const [geometria, setGeometria] = useState<{ puntos: Coordenadas[]; sobreCalles: boolean } | null>(null);
  const setMarcando = onMarcando;
  const [aviso, setAviso] = useState<string | null>(null);
  const [ubicando, setUbicando] = useState(false);
  const [lugarBuscado, setLugarBuscado] = useState<LugarMapa | null>(null);
  const consultaPunto = useRef(0);
  const marcandoLugar = Boolean(seleccionLugar);
  useEffect(() => {
    setLugarBuscado(null);
    if (!marcandoLugar) return;
    consultaPunto.current += 1;
    setUbicando(false);
  }, [marcandoLugar]);

  const centroDe = (nombre: string | null): [number, number] | null => {
    const c = nombre ? ciudades.find((x) => x.nombre === nombre) : null;
    return c?.lat != null && c.lng != null ? [c.lat, c.lng] : null;
  };
  const puntoA: [number, number] | null = origenLugar?.lat != null && origenLugar.lng != null ? [origenLugar.lat, origenLugar.lng] : centroDe(origen);
  const puntoB: [number, number] | null = destinoLugar?.lat != null && destinoLugar.lng != null ? [destinoLugar.lat, destinoLugar.lng] : centroDe(destino);

  /** Un sitio elegido (de la búsqueda, un toque o un punto arrastrado) queda en la punta que se está marcando. */
  const elegir = (l: LugarMapa, punta: Punta = marcando) => {
    if (!l.ciudad) {
      setAviso(
        `Ese sitio no queda en ninguna ciudad de la lista${l.cercana ? ` (la más cercana es ${l.cercana})` : ''}. Si falta, pídele a Butaca En Línea que la agregue.`
      );
      return;
    }
    const otra = punta === 'origen' ? destino : origen;
    if (otra && l.ciudad === otra) {
      setAviso(`La ${punta === 'origen' ? 'llegada' : 'salida'} ya es ${otra}: la salida y la llegada deben ser ciudades distintas.`);
      return;
    }
    setAviso(null);
    // Una ciudad del catálogo sin sitio exacto: se usa su centro
    const esCiudad = l.nombre === l.ciudad && l.detalle.startsWith('Ciudad');
    onElegir(punta, { ciudad: l.ciudad, lugar: esCiudad ? null : { nombre: l.nombre, lat: l.lat, lng: l.lng } });
    if (punta === 'origen' && !destino) setMarcando('destino');
  };

  const tocar = async (lat: number, lng: number, punta: Punta = marcando) => {
    const consulta = ++consultaPunto.current;
    setUbicando(true);
    try {
      const lugar = await lugarEn(Number(lat.toFixed(6)), Number(lng.toFixed(6)));
      if (consulta === consultaPunto.current) elegir(lugar, punta);
    } catch {
      if (consulta === consultaPunto.current) setAviso('No se pudo saber qué hay en ese punto. Revisa la conexión e intenta de nuevo.');
    } finally {
      if (consulta === consultaPunto.current) setUbicando(false);
    }
  };
  const claveA = puntoA?.join(',');
  const claveB = puntoB?.join(',');
  const avisarTrazado = useRef(onTrazado);
  avisarTrazado.current = onTrazado;
  useEffect(() => {
    setGeometria(null);
    if (!puntoA || !puntoB) {
      avisarTrazado.current?.(null);
      return;
    }
    let vigente = true;
    void trazarPorCalles([coordenadasGoogle(puntoA), coordenadasGoogle(puntoB)]).then(t => {
      if (!vigente) return;
      setGeometria({ puntos: t.recorrido, sobreCalles: t.sobreCalles });
      avisarTrazado.current?.({
        km: Math.round(t.distanciaKm),
        minBus: t.duracionMin ? Math.round((t.duracionMin * FACTOR_BUS) / 5) * 5 : null,
        sobreCalles: t.sobreCalles,
      });
    });
    return () => { vigente = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [claveA, claveB]);

  const extremos: MarcaGoogle[] = [];
  const agregarExtremo = (p: Coordenadas | null, punta: Punta, titulo: string) => {
    if (!p) return;
    extremos.push({
      ...coordenadasGoogle(p), titulo, prioridad: 20, etiqueta: punta === 'origen' ? 'A' : 'B',
      color: marcando === punta ? '#2563eb' : '#0b2a6b', seleccionar: () => setMarcando(punta),
      mover: ubicacion => { setMarcando(punta); void tocar(ubicacion.lat, ubicacion.lng, punta); },
    });
  };
  agregarExtremo(puntoA, 'origen', origenLugar?.nombre || origen || 'Salida');
  agregarExtremo(puntoB, 'destino', destinoLugar?.nombre || destino || 'Llegada');
  const marcas: MarcaGoogle[] = [
    ...ciudades.flatMap(c => {
      if (c.lat == null || c.lng == null || c.nombre === origen || c.nombre === destino) return [];
      const { lat, lng, nombre } = c;
      return [{ lat, lng, titulo: nombre, tamano: 5, seleccionar: () => elegir({ nombre, detalle: 'Ciudad', lat, lng, ciudad: nombre }) }];
    }),
    ...extremos,
  ];
  const modoLugar = seleccionLugar ? seleccionLugarEnMapa(seleccionLugar) : null;

  return (
    <div className={styles.marco}>
      <MapaGoogle className={styles.mapa} style={{ position: 'absolute', inset: 0 }}
        etiqueta={modoLugar ? 'Mapa para marcar el lugar de embarque' : 'Mapa para programar el trayecto'}
        centro={{ lat: 8.4, lng: -66 }} zoom={6}
        encuadre={modoLugar ? [] : extremos} claveEncuadre={[claveA, claveB].join('/')}
        enfocar={modoLugar && lugarBuscado ? { lat: lugarBuscado.lat, lng: lugarBuscado.lng, clave: `sitio:${lugarBuscado.lat},${lugarBuscado.lng}`, zoom: 16 } : modoLugar?.enfocar}
        marcas={modoLugar?.marcas ?? marcas}
        lineas={modoLugar ? [] : [{ puntos: geometria?.puntos.map(coordenadasGoogle) ?? extremos, opacidad: geometria?.sobreCalles ? 0.85 : 0.45 }]}
        onToque={modoLugar?.onToque ?? (p => { void tocar(p.lat, p.lng); })} />

      <div className={styles.arriba} hidden={marcandoLugar}>
        <BuscadorSitios
          modo="pais"
          ciudades={ciudades}
          etiqueta={`Buscar el sitio de ${marcando === 'origen' ? 'salida' : 'llegada'}`}
          placeholder={marcando === 'destino' ? 'Buscar el lugar de llegada' : tipoViaje === 'nacional' ? 'Buscar el terminal de salida' : 'Buscar la parada de salida'}
          onElegir={(l) => elegir(l)}
        />

        <div className={styles.puntas} role="radiogroup" aria-label="Qué punta marcas">
          {(['origen', 'destino'] as const).map((p) => (
            <button
              key={p}
              type="button"
              role="radio"
              aria-checked={marcando === p}
              className={`${styles.punta} ${marcando === p ? styles.puntaActiva : ''}`}
              onClick={() => setMarcando(p)}
            >
              <span className={styles.letra}>{p === 'origen' ? 'A' : 'B'}</span>
              {p === 'origen' ? 'Salida' : 'Llegada'}
            </button>
          ))}
        </div>
      </div>

      {marcandoLugar && <div className={styles.arriba}>
        <BuscadorSitios modo="pais" ciudades={ciudades} etiqueta="Buscar el lugar de embarque"
          placeholder="Buscar parada, terminal o sector" onElegir={setLugarBuscado} />
      </div>}
      {marcandoLugar && <div className={styles.abajo}><span>Toca el mapa donde se aborda y ajusta el pin.</span></div>}
      <div className={styles.abajo} hidden={marcandoLugar} aria-live="polite">
        {aviso ? (
          <span className={styles.avisoMapa}>{aviso}</span>
        ) : ubicando ? (
          <span>Buscando qué hay en ese punto…</span>
        ) : (
          <span>
            Toca el mapa o busca un sitio para marcar la <strong>{marcando === 'origen' ? 'salida (A)' : 'llegada (B)'}</strong>. Arrastra la marca para moverla.
          </span>
        )}
      </div>
    </div>
  );
}
