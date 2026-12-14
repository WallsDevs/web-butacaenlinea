import { useEffect, useState } from 'react';
import { useSeo } from '../../lib/seo';
import type { Coordenadas, PuntoGoogle } from '../../components/ui/MapaGoogle';
import { MapaRecorrido } from './MapaRecorrido';

interface DatosMapa {
  ruta: Coordenadas[];
  traza: PuntoGoogle[];
  paradas?: (PuntoGoogle & { nombre: string })[];
  bus: PuntoGoogle | null;
  foco?: number;
}

declare global {
  interface Window {
    ReactNativeWebView?: { postMessage: (mensaje: string) => void };
    mostrarMapaConductor?: (datos: DatosMapa) => void;
  }
}

/** Ventana para el mapa de la tablet. Recibe el GPS de la app en memoria. */
export default function MapaConductorWeb() {
  useSeo('Mapa del conductor — Butaca En Línea', undefined, { noindex: true });
  const [datos, setDatos] = useState<DatosMapa>();
  useEffect(() => {
    if (!window.ReactNativeWebView) return;
    window.mostrarMapaConductor = setDatos;
    window.ReactNativeWebView.postMessage('mapa-listo');
    return () => { delete window.mostrarMapaConductor; };
  }, []);

  if (!datos) return null;
  const { traza, ruta, bus, foco, paradas } = datos;
  const enfocar = foco && bus ? { ...bus, clave: String(foco) } : null;
  return <div style={{ position: 'fixed', inset: 0, overflow: 'hidden' }}>
    <MapaRecorrido puntos={traza.map(p => [p.lat, p.lng])} rutaFondo={ruta} paradas={paradas} enfocar={enfocar} seguir={bus}
      buses={bus ? [{ ...bus, documentId: 'unidad', numero: '', resaltado: true }] : []} alto="100%" radio={0} />
  </div>;
}
