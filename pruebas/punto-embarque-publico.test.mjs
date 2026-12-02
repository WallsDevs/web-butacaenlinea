import assert from 'node:assert/strict';
import test from 'node:test';
import { agruparRutasPorTrayecto, datosEstructurados, filasSalidas } from '../src/seo/contenido.mjs';

test('cada salida publica su punto de embarque aunque comparta trayecto con otra línea', () => {
  const ciudades = { origen: 'Mérida', destino: 'La Victoria' };
  const nacional = { ...ciudades, tipoViaje: 'nacional', origenLugar: { nombre: 'Terminal José Antonio Paredes' } };
  const tour = { ...ciudades, tipoViaje: 'tours', puntoEmbarque: { tipo: 'parada', nombre: 'Plaza Bolívar', lat: 8.599, lng: -71.143 } };
  const sinPunto = { ...ciudades, tipoViaje: 'extraurbano' };
  const rutas = [sinPunto, tour, nacional];
  const [trayecto] = agruparRutasPorTrayecto(rutas);
  assert.equal(trayecto.terminalSalida, null);
  const filas = filasSalidas(rutas.map((ruta, i) => ({ ruta, fechaHoraSalida: `2030-04-0${3-i}T14:00:00Z` })), null);
  const [bus, excursion, regional] = datosEstructurados('/pasajes/merida-a-la-victoria', [], [], filas.map(f => ({ ...f, ...ciudades })));
  assert.deepEqual(bus.departureBusStop, { '@type': 'BusStation', name: nacional.origenLugar.nombre });
  assert.deepEqual(excursion.departureBusStop, { '@type': 'BusStop', name: tour.puntoEmbarque.nombre,
    geo: { '@type': 'GeoCoordinates', latitude: 8.599, longitude: -71.143 } });
  assert.equal(regional.departureBusStop, undefined);
  assert.equal(regional.arrivalBusStop, undefined);
});
