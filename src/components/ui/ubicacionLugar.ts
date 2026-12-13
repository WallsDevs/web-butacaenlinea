import type { Ciudad } from '../../lib/api/endpoints';
import { claveLugar, type LugarEmbarque } from '../../lib/api/lugares';
import { coordenadasGoogle } from '../../lib/google-maps';
import type { Coordenadas, PuntoGoogle } from './MapaGoogle';

export type LugarInicial = { nombre: string | null; lat: number | null; lng: number | null };
export type UbicacionLugar = { ciudad: string; lat: string; lng: string };
export interface DatosInicialesLugar {
  lugar?: LugarEmbarque;
  ciudadFija?: string | null;
  inicial?: LugarInicial;
}
export interface SeleccionLugarMapa {
  centro: Coordenadas | null;
  punto: Coordenadas | null;
  cambiar: (punto: Coordenadas) => void;
}

export function ubicacionInicialLugar({ lugar, ciudadFija, inicial }: DatosInicialesLugar): UbicacionLugar {
  const referencia = lugar ?? inicial;
  return {
    ciudad: lugar?.ciudad ?? ciudadFija ?? '',
    lat: referencia?.lat?.toString() ?? '',
    lng: referencia?.lng?.toString() ?? '',
  };
}

export function puntoDeLugar({ lat, lng }: UbicacionLugar): Coordenadas | null {
  const a = Number(lat.replace(',', '.'));
  const b = Number(lng.replace(',', '.'));
  return lat.trim() && lng.trim() && Math.abs(a) <= 90 && Math.abs(b) <= 180 ? [a, b] : null;
}

export function conPuntoDeLugar(ubicacion: UbicacionLugar, punto: Coordenadas | null): UbicacionLugar {
  return { ...ubicacion, lat: punto?.[0].toFixed(6) ?? '', lng: punto?.[1].toFixed(6) ?? '' };
}

export function centroDeLugar(ciudad: Ciudad | undefined, inicio: UbicacionLugar): Coordenadas | null {
  const punto = puntoDeLugar(inicio);
  if (punto && (!ciudad || claveLugar(ciudad.nombre) === claveLugar(inicio.ciudad))) return punto;
  return ciudad?.lat != null && ciudad.lng != null ? [ciudad.lat, ciudad.lng] : null;
}

export function seleccionLugarEnMapa({ centro, punto, cambiar }: SeleccionLugarMapa) {
  const mover = ({ lat, lng }: PuntoGoogle) => cambiar([lat, lng]);
  return {
    enfocar: centro ? { ...coordenadasGoogle(centro), clave: `embarque:${centro.join(',')}`, zoom: 15 } : null,
    marcas: punto ? [{ ...coordenadasGoogle(punto), titulo: 'Lugar de embarque', color: '#2563eb', mover }] : [],
    onToque: mover,
  };
}
