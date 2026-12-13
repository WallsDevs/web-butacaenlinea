import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { createServer } from 'vite';
import { simularGoogleMaps } from './google-maps-falso.mjs';

test('la línea consulta el día, la ruta y el turno sin cargar Google hasta pedir un mapa', async t => {
  const api = 'http://api.butaca.test';
  const cacheDir = await mkdtemp(join(tmpdir(), 'butaca-turnos-linea-'));
  const servidor = await createServer({
    root: fileURLToPath(new URL('../', import.meta.url)), cacheDir, logLevel: 'error',
    server: { host: '127.0.0.1', port: 0, hmr: false },
    define: { 'import.meta.env.VITE_API_URL': JSON.stringify(api), 'import.meta.env.VITE_GOOGLE_MAPS_API_KEY': JSON.stringify('clave-de-prueba') },
  });
  t.after(async () => { await servidor.close(); await rm(cacheDir, { recursive: true, force: true }); });
  await servidor.listen();
  const origen = 'http://127.0.0.1:' + servidor.httpServer.address().port;
  const navegador = await chromium.launch();
  t.after(() => navegador.close());
  const pagina = await navegador.newPage({ viewport: { width: 380, height: 780 }, serviceWorkers: 'block' });
  const jwt = 'e30.' + Buffer.from(JSON.stringify({ exp: 4102444800 })).toString('base64url') + '.firma';
  await pagina.addInitScript(jwt => {
    const usuario = { id: 1, username: 'empresa', role: { type: 'empresa' }, linea: { documentId: 'linea', slug: 'linea', nombre: 'Mi línea' } };
    localStorage.setItem('bel-auth', JSON.stringify({ state: { jwt, usuario }, version: 0 }));
  }, jwt);
  const totales = { turnos: 1, activos: 0, pasajeros: 8, km: 12, cobradoBs: 1600, vueltas: 2, minutos: 47 };
  const ruta = { ...totales, rutaId: 'centro', ruta: 'Centro ↔ Mercado' };
  const turno = { documentId: 'turno-uno', estado: 'cerrado', tipoViaje: 'urbano', abiertoEn: '2026-12-13T13:00:00Z',
    cerradoEn: '2026-12-13T14:00:00Z', conductor: 'Rebeca', unidad: '12', ruta: ruta.ruta, km: 12, vueltas: 2, cierre: { motivo: 'vencimiento' } };
  const destino = { lat: 7.77, lng: -72.2 };
  const metricas = { totales, promedioSegundos: 720, vueltasMedidas: 2, vueltas: [],
    recorridoRuta: [destino, { lat: 7.71, lng: -72.21 }],
    lugaresPago: { conGps: 8, sinGps: 0, puntos: [{ ...destino, nombre: 'Mercado', pagos: 8, qr: 2, tarjeta: 6 }] } };
  const consultas = [];
  await pagina.route('**/*', r => {
    const url = new URL(r.request().url());
    if (url.origin === origen) return r.continue();
    if (url.origin !== api) return r.abort();
    if (url.pathname.includes('turnos-conductor')) {
      consultas.push(url);
      assert.equal(r.request().headers().authorization, 'Bearer ' + jwt);
    }
    const datos = {
      '/api/contratos/mio': { modulos: ['urbano', 'flota'], suspendidos: [], vencido: false },
      '/api/empresa/turnos-conductor/resumen': { totales, rutas: [ruta] },
      '/api/empresa/turnos-conductor/rutas/centro': metricas,
      '/api/empresa/turnos-conductor': [turno],
      '/api/turnos-conductor/turno-uno/registro': {
        turno, pasajeros: [], resumen: totales, recorrido: { total: 1, puntos: [destino] }, metricas,
      },
    };
    return r.fulfill({ json: { data: datos[url.pathname] ?? [] } });
  });
  const cargas = await simularGoogleMaps(pagina);
  await pagina.goto(origen + '/empresa/turnos');
  await pagina.getByRole('heading', { name: 'Turnos de la línea' }).waitFor();
  await pagina.getByRole('button', { name: 'Ver detalle de Centro ↔ Mercado' }).click();
  await pagina.getByText('Tiempo medio por vuelta · 12 min (2 medidas por GPS)').waitFor();
  assert.equal(cargas.length, 0);
  assert(consultas.some(u => u.pathname.endsWith('/rutas/centro') && u.searchParams.has('dia')));
  await pagina.getByRole('button', { name: 'Ver en el mapa', exact: true }).click();
  const mapa = pagina.locator('[data-mapa-google=listo]:visible');
  await mapa.getByTitle('Mercado · 8 pagos').waitFor();
  assert.equal(cargas.length, 1);
  const instancia = await mapa.getAttribute('data-instancia-mapa');
  await pagina.getByRole('button', { name: 'Ocultar mapa', exact: true }).click();
  await mapa.waitFor({ state: 'hidden' });
  await pagina.getByRole('button', { name: 'Ver en el mapa', exact: true }).click();
  assert.equal(await mapa.getAttribute('data-instancia-mapa'), instancia);
  await pagina.getByRole('button', { name: 'Ocultar mapa', exact: true }).click();
  await pagina.getByRole('button', { name: /^Centro ↔ Mercado.*Rebeca/ }).click();
  await pagina.getByRole('region', { name: 'Registro del turno' }).getByRole('button', { name: 'Ver en el mapa', exact: true }).click();
  await mapa.getByTitle('Mercado · 8 pagos').waitFor();
  assert.equal(cargas.length, 1);
  assert(await pagina.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await pagina.getByRole('button', { name: 'Historial general', exact: true }).click();
  await t.waitFor(() => assert(consultas.some(u => u.pathname.endsWith('/resumen') && !u.searchParams.has('dia'))));
});
