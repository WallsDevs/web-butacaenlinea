import type { LugarRuta, PuntoEmbarqueDto, TipoSalida } from './api/types';

type Parada = Partial<LugarRuta> & { orden?: number | null };
type RutaConEmbarque = {
  tipoViaje?: TipoSalida | null;
  puntoEmbarque?: PuntoEmbarqueDto | null;
  origenLugar?: LugarRuta | null;
  paradas?: Parada[] | number | null;
};

export function etiquetaPuntoEmbarque(tipoViaje?: TipoSalida | null) {
  return !tipoViaje || tipoViaje === 'nacional' ? 'Terminal de salida' : 'Parada de salida';
}

export function resolverPuntoEmbarque(ruta: RutaConEmbarque): PuntoEmbarqueDto {
  if (ruta.puntoEmbarque) return ruta.puntoEmbarque;
  let lugar: Partial<LugarRuta> | null | undefined = ruta.origenLugar;
  if (ruta.tipoViaje === 'urbano' && Array.isArray(ruta.paradas)) {
    lugar = ruta.paradas.reduce<Parada | undefined>((primera, parada) =>
      !primera || (parada.orden ?? Infinity) < (primera.orden ?? Infinity) ? parada : primera, undefined);
  }
  const { lat, lng, nombre } = lugar ?? {};
  const conPin = typeof lat === 'number' && Math.abs(lat) <= 90 &&
    typeof lng === 'number' && Math.abs(lng) <= 180;
  return {
    tipo: !ruta.tipoViaje || ruta.tipoViaje === 'nacional' ? 'terminal' : 'parada',
    nombre: nombre?.trim() || null,
    lat: conPin ? lat : null,
    lng: conPin ? lng : null,
  };
}
