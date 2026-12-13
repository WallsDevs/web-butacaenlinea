import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '../../stores/auth';
import { api, ApiError } from './client';

export type TipoLugar = 'parada' | 'terminal';
export interface RampaEmbarque { id: number; nombre: string; activo: boolean; terminalId: number }
export interface LugarEmbarque {
  id: number;
  tipo: TipoLugar;
  nombre: string;
  ciudad: string | null;
  lat: number | null;
  lng: number | null;
  activo: boolean;
  rampas: RampaEmbarque[];
  bibliotecaId?: number | null;
  revisionBiblioteca?: 'pendiente' | 'descartada' | null;
}
type DatosLugar = Pick<LugarEmbarque, 'tipo' | 'nombre' | 'ciudad' | 'lat' | 'lng'>;
const base = '/api/empresa/lugares';
export const getLugares = (incluirArchivados = false) =>
  api<LugarEmbarque[]>(base + (incluirArchivados ? '?archivados=true' : ''));
export const crearLugar = (datos: DatosLugar) => api<LugarEmbarque>(base, { method: 'POST', body: datos });
export const editarLugar = (id: number, datos: Partial<Omit<DatosLugar, 'tipo'>> & { activo?: boolean }) =>
  api<LugarEmbarque>(base + '/' + id, { method: 'PUT', body: datos });
export const crearRampa = (id: number, nombre: string) =>
  api<RampaEmbarque>(base + '/' + id + '/rampas', { method: 'POST', body: { nombre } });
export const editarRampa = (terminalId: number, id: number, datos: { nombre?: string; activo?: boolean }) =>
  api<RampaEmbarque>(base + '/' + terminalId + '/rampas/' + id, { method: 'PUT', body: datos });

export function useLugares() {
  const linea = useAuth(s => s.usuario?.linea?.slug);
  return useQuery({ queryKey: ['lugares-embarque', linea], queryFn: () => getLugares(true), enabled: !!linea, staleTime: 30_000 });
}
export function useActualizarCatalogo() {
  const cache = useQueryClient();
  const linea = useAuth(s => s.usuario?.linea?.slug);
  return () => Promise.all([
    ...['lugares-embarque', 'rutas', 'rutas-urbanas', 'empresa-salidas'].map(clave =>
      cache.invalidateQueries({ queryKey: [clave, linea] })),
    ...['rutas-urbanas-publicas', 'rutas-publicas', 'mapa-ruta'].map(clave =>
      cache.invalidateQueries({ queryKey: [clave] })),
  ]);
}
export const claveLugar = (valor: string | null) => (valor ?? '').normalize('NFD').replace(/\p{Diacritic}/gu, '').trim().replace(/\s+/g, ' ').toLocaleLowerCase('es');
export function errorCatalogo(error: unknown) {
  if (error instanceof ApiError) {
    switch (error.code) {
      case 'lugar_repetido': return 'Ya existe un lugar con ese nombre en esta ciudad. Revisa también los archivados.';
      case 'rampa_repetida': return 'Ya existe una rampa con ese nombre en este terminal. Revisa también las archivadas.';
      case 'lugar_lejos_de_ciudad': return 'El punto marcado está lejos de la ciudad elegida. Revisa la ciudad o mueve el pin.';
      case 'coordenadas_invalidas': return 'Selecciona una ubicación en Venezuela o quita ambas coordenadas.';
      case 'ciudad_desconocida': return 'Selecciona una ciudad de la lista.';
      case 'lugar_en_uso': return 'Este cambio es incompatible con una ruta que usa el lugar. Revisa la ruta antes de cambiarlo.';
      case 'lugar_biblioteca_repetido': return 'Este lugar ya existe en la biblioteca compartida.';
      case 'lugar_biblioteca_parecido': return 'Revisa los lugares cercanos antes de guardar.';
      case 'lugar_compartido': return 'Los datos de este lugar se actualizan desde la biblioteca compartida.';
      case 'fusion_incompatible': return 'Selecciona un lugar del mismo tipo y ciudad.';
      case 'lugares_ruta_incompatibles': return 'Revisa el tipo y la ciudad de los lugares elegidos.';
      case 'ruta_biblioteca_no_disponible': return 'La ruta tiene lugares archivados o sustituidos. Elige otra ruta.';
      case 'lugar_invalido': return 'Revisa el nombre, la ciudad y la ubicación del lugar.';
      case 'rampa_invalida': return 'Revisa el nombre de la rampa y el terminal seleccionado.';
    }
  }
  return 'No se pudo guardar el cambio. Vuelve a intentarlo.';
}
