import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { cargarGoogleMaps } from '../../lib/google-maps';
import { Skeleton } from './Skeleton';
import styles from './MapaGoogle.module.css';

export type Coordenadas = [number, number];
export type PuntoGoogle = google.maps.LatLngLiteral;
export interface MarcaGoogle extends PuntoGoogle {
  titulo: string;
  etiqueta?: string;
  color?: string;
  texto?: string;
  tamano?: number;
  prioridad?: number;
  seleccionar?: () => void;
  mover?: (p: PuntoGoogle) => void;
}
export interface LineaGoogle {
  puntos: PuntoGoogle[];
  color?: string;
  ancho?: number;
  opacidad?: number;
  seleccionar?: (p: PuntoGoogle) => void;
}
export interface EnfoqueGoogle extends PuntoGoogle { clave: string; zoom?: number }

const CENTRO = { lat: 7.7669, lng: -72.225 };
const conPrecision = (p: google.maps.LatLng) => ({ lat: Number(p.lat().toFixed(6)), lng: Number(p.lng().toFixed(6)) });
const puntoValido = (p: PuntoGoogle) => Number.isFinite(p.lat) && Number.isFinite(p.lng) && Math.abs(p.lat) <= 90 && Math.abs(p.lng) <= 180;
const sinMarcas: MarcaGoogle[] = [];
const sinLineas: LineaGoogle[] = [];
const sinPuntos: PuntoGoogle[] = [];

export function MapaGoogle({
  className, style, etiqueta = 'Google Maps', marcas = sinMarcas, lineas = sinLineas,
  encuadre = sinPuntos, claveEncuadre = 'inicial', vistaPrevia, centro = CENTRO, zoom = 13,
  esquinaZoom = 'bottomright', enfocar, seguir, onToque, onMapa, precision,
}: {
  className?: string;
  style?: CSSProperties;
  etiqueta?: string;
  marcas?: MarcaGoogle[];
  lineas?: LineaGoogle[];
  encuadre?: PuntoGoogle[];
  claveEncuadre?: string;
  vistaPrevia?: boolean;
  centro?: PuntoGoogle;
  zoom?: number;
  esquinaZoom?: 'topleft' | 'topright' | 'bottomright';
  enfocar?: EnfoqueGoogle | null;
  seguir?: PuntoGoogle | null;
  onToque?: (p: PuntoGoogle) => void;
  onMapa?: (mapa: google.maps.Map | null) => void;
  precision?: (PuntoGoogle & { radio: number }) | null;
}) {
  const host = useRef<HTMLDivElement>(null);
  const inicial = useRef({ vistaPrevia, centro, zoom, esquinaZoom });
  const callbacks = useRef({ onToque, onMapa, encuadre, enfocar });
  callbacks.current = { onToque, onMapa, encuadre, enfocar };
  const [mapa, setMapa] = useState<google.maps.Map | null>(null);
  const [error, setError] = useState('');
  const [reintento, setReintento] = useState(0);
  const hayEncuadre = encuadre.length > 0;

  useEffect(() => {
    let vivo = true;
    let instance: google.maps.Map | undefined;
    const el = host.current!;
    const fallaPermiso = () => { if (vivo) setError('Google Maps no está disponible.'); };
    window.addEventListener('butaca-google-maps-sin-acceso', fallaPermiso);
    void cargarGoogleMaps().then(g => {
      if (!vivo) return;
      const o = inicial.current;
      const posicion = { topleft: g.ControlPosition.TOP_LEFT, topright: g.ControlPosition.TOP_RIGHT, bottomright: g.ControlPosition.BOTTOM_RIGHT };
      instance = new g.Map(el, {
        center: o.centro, zoom: o.zoom, maxZoom: 18,
        disableDefaultUI: true, zoomControl: !o.vistaPrevia, zoomControlOptions: { position: posicion[o.esquinaZoom] },
        gestureHandling: o.vistaPrevia ? 'none' : 'cooperative', keyboardShortcuts: !o.vistaPrevia,
        disableDoubleClickZoom: Boolean(o.vistaPrevia), clickableIcons: false,
        backgroundColor: '#e8eef8',
      });
      instance.addListener('click', (e: google.maps.MapMouseEvent) => {
        if (e.latLng) callbacks.current.onToque?.(conPrecision(e.latLng));
      });
      setMapa(instance);
      callbacks.current.onMapa?.(instance);
    }).catch((e: Error) => { if (vivo) setError(e.message); });
    return () => {
      vivo = false;
      callbacks.current.onMapa?.(null);
      if (instance) window.google.maps.event.clearInstanceListeners(instance);
      window.removeEventListener('butaca-google-maps-sin-acceso', fallaPermiso);
      el.replaceChildren();
    };
  }, [reintento]);

  useEffect(() => {
    if (!mapa) return;
    const g = window.google.maps;
    const marcadores = marcas.filter(puntoValido).map(marca => {
      const m = new g.Marker({
        map: mapa, position: marca, title: marca.titulo, zIndex: marca.prioridad,
        clickable: Boolean(marca.seleccionar), draggable: Boolean(marca.mover),
        label: marca.etiqueta ? { text: marca.etiqueta, color: marca.texto ?? '#fff', fontWeight: '700', fontSize: '11px' } : undefined,
        icon: { path: g.SymbolPath.CIRCLE, scale: marca.tamano ?? 10, fillColor: marca.color ?? '#0b2a6b', fillOpacity: 1,
          strokeColor: '#fff', strokeOpacity: 1, strokeWeight: 2 },
      });
      if (marca.seleccionar) m.addListener('click', marca.seleccionar);
      if (marca.mover) m.addListener('dragend', (e: google.maps.MapMouseEvent) => { if (e.latLng) marca.mover?.(conPrecision(e.latLng)); });
      return m;
    });
    return () => { for (const m of marcadores) { g.event.clearInstanceListeners(m); m.setMap(null); } };
  }, [mapa, marcas]);

  useEffect(() => {
    if (!mapa) return;
    const g = window.google.maps;
    const trazos = lineas.map(l => {
      const linea = new g.Polyline({
        map: mapa, path: l.puntos.filter(puntoValido), strokeColor: l.color ?? '#1d4ed8',
        strokeOpacity: l.opacidad ?? 0.9, strokeWeight: l.ancho ?? 5, clickable: Boolean(l.seleccionar),
      });
      if (l.seleccionar) linea.addListener('click', (e: google.maps.MapMouseEvent) => { if (e.latLng) l.seleccionar?.(conPrecision(e.latLng)); });
      return linea;
    });
    return () => { for (const linea of trazos) { g.event.clearInstanceListeners(linea); linea.setMap(null); } };
  }, [mapa, lineas]);

  useEffect(() => {
    if (!mapa || !precision || !puntoValido(precision)) return;
    const zona = new google.maps.Circle({ map: mapa, center: precision, radius: precision.radio,
      strokeColor: '#2563eb', strokeOpacity: 0.5, strokeWeight: 1, fillColor: '#2563eb', fillOpacity: 0.1, clickable: false });
    return () => zona.setMap(null);
  }, [mapa, precision]);

  useEffect(() => {
    if (!mapa || !host.current) return;
    const el = host.current;
    let encuadrado = false;
    const ajustar = () => {
      if ((encuadrado && !vistaPrevia) || !el.clientWidth || !el.clientHeight) return;
      const puntos = callbacks.current.encuadre.filter(puntoValido);
      if (!puntos.length) return;
      const limite = new google.maps.LatLngBounds();
      puntos.forEach(p => limite.extend(p));
      encuadrado = true;
      if (limite.getNorthEast().equals(limite.getSouthWest())) {
        mapa.setCenter(puntos[0]);
        mapa.setZoom(15);
      } else mapa.fitBounds(limite, 36);
    };
    ajustar();
    const observado = new ResizeObserver(ajustar);
    observado.observe(el);
    return () => observado.disconnect();
  }, [mapa, vistaPrevia, claveEncuadre, hayEncuadre]);

  const claveFoco = enfocar?.clave;
  useEffect(() => {
    if (!mapa) return;
    const p = callbacks.current.enfocar;
    if (!p || !puntoValido(p)) return;
    mapa.setCenter(p);
    mapa.setZoom(Math.max(mapa.getZoom() ?? 0, p.zoom ?? 15));
  }, [mapa, claveFoco]);

  useEffect(() => {
    if (mapa && seguir && puntoValido(seguir) && !mapa.getBounds()?.contains(seguir)) mapa.panTo(seguir);
  }, [mapa, seguir]);

  const destino = enfocar ?? encuadre.find(puntoValido) ?? marcas.find(puntoValido);
  return <div className={[styles.marco, className].filter(Boolean).join(' ')} style={style} role="region" aria-label={etiqueta}>
    <div ref={host} className={styles.mapa} data-mapa-google={mapa && !error ? 'listo' : undefined} />
    {!mapa && !error && <div className={styles.cargando} role="status" aria-label="Cargando mapa" aria-busy="true"><Skeleton alto="100%" /></div>}
    {error && <div className={styles.aviso} role="status">
      <span>{error}</span>
      {destino && <a href={`https://www.google.com/maps/search/?api=1&query=${destino.lat},${destino.lng}`} target="_blank" rel="noreferrer">Abrir en Google Maps</a>}
      {!error.includes('configuración') && <button type="button" onClick={() => { setError(''); setMapa(null); setReintento(n => n + 1); }}>Reintentar</button>}
    </div>}
  </div>;
}
