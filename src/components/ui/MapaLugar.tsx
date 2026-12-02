import { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import s from './CatalogoEmbarque.module.css';

export type Coordenadas = [number, number];
export default function MapaLugar({ centro, punto, cambiar }: {
  centro: Coordenadas | null; punto: Coordenadas | null; cambiar: (punto: Coordenadas) => void;
}) {
  const contenedor = useRef<HTMLDivElement>(null);
  const mapa = useRef<L.Map | null>(null);
  const pin = useRef<L.CircleMarker | null>(null);
  const centroLat = centro?.[0], centroLng = centro?.[1];
  const lat = punto?.[0], lng = punto?.[1];
  useEffect(() => {
    const el = contenedor.current!;
    const m = L.map(el);
    mapa.current = m;
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    }).addTo(m);
    m.on('click', e => cambiar([e.latlng.lat, e.latlng.lng]));
    const ro = new ResizeObserver(() => m.invalidateSize());
    ro.observe(el);
    return () => { ro.disconnect(); m.remove(); mapa.current = null; pin.current = null; };
  }, [cambiar]);
  useEffect(() => {
    if (centroLat != null && centroLng != null) mapa.current?.setView([centroLat, centroLng], 14);
    else mapa.current?.setView([8.4, -66], 6);
  }, [centroLat, centroLng, cambiar]);
  useEffect(() => {
    pin.current?.remove();
    const m = mapa.current;
    if (m && lat != null && lng != null) {
      const ubicacion: Coordenadas = [lat, lng];
      if (m.getZoom() < 13 || !m.getBounds().contains(ubicacion)) m.setView(ubicacion, 14);
      pin.current = L.circleMarker(ubicacion, { radius: 8, color: '#fff', weight: 3, fillColor: '#2563eb', fillOpacity: 1 }).addTo(m);
    }
  }, [lat, lng, centroLat, centroLng, cambiar]);
  return <div ref={contenedor} className={s.mapa} aria-label="Mapa para marcar el lugar de embarque" />;
}
