import { resolverPuntoEmbarque } from '../../lib/embarque';
import type { RutaUrbanaDto } from '../../lib/api/endpoints';
import type { RutaDto, TipoSalida } from '../../lib/api/types';

export const TIPOS_SALIDA = {
  nacional: { nombre: 'Nacional', crear: 'Crear ruta nacional' },
  tours: { nombre: 'Tour', crear: 'Crear ruta de tour' },
  extraurbano: { nombre: 'Extraurbana', crear: 'Crear ruta extraurbana' },
  urbano: { nombre: 'Urbana', crear: 'Crear ruta urbana' },
} satisfies Record<TipoSalida, { nombre: string; crear: string }>;

export const modalidadesSalida = Object.keys(TIPOS_SALIDA) as TipoSalida[];

export type RutaProgramable = Pick<RutaDto, 'id' | 'documentId' | 'activa' | 'nombre' | 'origen' | 'destino' | 'inversaId' | 'tarifaBs' | 'origenLugar' | 'origenLugarId' | 'puntoEmbarque'> &
  { tipoViaje: TipoSalida; codigo?: string };

export function urbanaParaAgenda(ruta: RutaUrbanaDto): RutaProgramable {
  const puntoEmbarque = resolverPuntoEmbarque({ ...ruta, tipoViaje: 'urbano' });
  const origen = puntoEmbarque.nombre ?? '';
  return {
    id: ruta.id, documentId: ruta.documentId, activa: ruta.activa, nombre: ruta.nombre,
    tipoViaje: 'urbano', tarifaBs: ruta.tarifaBs, origen, puntoEmbarque,
    destino: ruta.circuito ? origen : ruta.paradas?.at(-1)?.nombre ?? '',
  };
}

export function nombreRecorrido(ruta: RutaProgramable, conVuelta = false) {
  if (ruta.tipoViaje === 'urbano') return ruta.nombre;
  return `${ruta.origen} ${conVuelta ? '⇄' : '→'} ${ruta.destino}`;
}
