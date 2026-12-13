import { api } from './client';
import type { LugarEmbarque, TipoLugar } from './lugares';
import type { TipoSalida } from './types';

export interface LugarBiblioteca {
  id: number; tipo: TipoLugar; nombre: string; ciudad: string; estado: string | null; sector: string | null;
  sentido: string | null; alias: string[]; activo: boolean; lat: number; lng: number; metros?: number | null;
}
export interface PropuestaLugar extends Pick<LugarEmbarque, 'id' | 'tipo' | 'nombre' | 'ciudad' | 'lat' | 'lng'> { linea: string }
export interface RutaBiblioteca {
  documentId: string; nombre: string; tipo: TipoSalida; idaYVuelta: boolean; circuito: boolean; activa: boolean; lugares: LugarBiblioteca[];
}
type DatosLugar = Omit<LugarBiblioteca, 'id' | 'estado' | 'metros'> & { confirmarDistinto?: boolean; propuestaId?: number };
type DatosRuta = Omit<RutaBiblioteca, 'documentId' | 'lugares'> & { lugares: number[] };
const base = (admin: boolean) => admin ? '/api/admin/biblioteca' : '/api/biblioteca';
export const getLugaresBiblioteca = (filtro: { q?: string; ciudad?: string; tipo?: TipoLugar; lat?: number; lng?: number } = {}, admin = false) => {
  const q = new URLSearchParams();
  for (const [clave, valor] of Object.entries(filtro)) if (valor != null && valor !== '') q.set(clave, String(valor));
  return api<LugarBiblioteca[]>(`${base(admin)}/lugares?${q}`);
};
export const guardarLugarBiblioteca = (datos: DatosLugar, id?: number) =>
  api<LugarBiblioteca>(`${base(true)}/lugares${id ? `/${id}` : ''}`, { method: id ? 'PUT' : 'POST', body: datos });
export const getPropuestas = () => api<PropuestaLugar[]>(`${base(true)}/propuestas`);
export const resolverPropuesta = (id: number, lugarId?: number) =>
  api(`${base(true)}/propuestas/${id}`, { method: 'PUT', body: lugarId ? { lugarId } : { descartar: true } });
export const fusionarLugares = (id: number, destino: number) => api(`${base(true)}/lugares/${id}/fusionar/${destino}`, { method: 'POST' });
export const usarLugarBiblioteca = (id: number) => api<LugarEmbarque>(`${base(false)}/lugares/${id}/usar`, { method: 'POST' });
export const getRutasBiblioteca = (admin = false) => api<RutaBiblioteca[]>(`${base(admin)}/rutas`);
export const guardarRutaBiblioteca = (datos: DatosRuta, id?: string) =>
  api(`${base(true)}/rutas${id ? `/${id}` : ''}`, { method: id ? 'PUT' : 'POST', body: datos });
export const prepararRutaBiblioteca = (id: string) => api<Omit<RutaBiblioteca, 'lugares'> & { lugares: LugarEmbarque[] }>(
  `${base(false)}/rutas/${id}/preparar`, { method: 'POST' });
