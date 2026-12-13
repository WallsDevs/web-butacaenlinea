import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { createServer } from 'vite';
import { simularGoogleMaps } from './google-maps-falso.mjs';

test('el enlace de un boleto nacional sigue una sola salida y retira su mapa al llegar', async t => {
  const api = 'http://api.butaca.test';
  const cacheDir = await mkdtemp(join(tmpdir(), 'butaca-seguimiento-'));
  const servidor = await createServer({
    root: fileURLToPath(new URL('../', import.meta.url)), cacheDir, logLevel: 'error',
    server: { host: '127.0.0.1', port: 0, hmr: false }, define: { 'import.meta.env.VITE_API_URL': JSON.stringify(api), 'import.meta.env.VITE_GOOGLE_MAPS_API_KEY': JSON.stringify('clave-de-prueba') },
  });
  t.after(async () => { await servidor.close(); await rm(cacheDir, { recursive: true, force: true }); });
  await servidor.listen();
  const origen = `http://127.0.0.1:${servidor.httpServer.address().port}`;
  const navegador = await chromium.launch();
  t.after(() => navegador.close());
  const pagina = await navegador.newPage({ viewport: { width: 360, height: 800 }, serviceWorkers: 'block' });
  await pagina.addInitScript(() => Object.defineProperty(navigator, 'clipboard', { value: undefined }));
  await pagina.clock.install();

  const enlace = '/seguimiento/sc-valencia/salida-de-las-ocho/firma';
  const ruta = { origen: 'San Cristóbal', destino: 'Valencia', tipoViaje: 'nacional' };
  const salida = '2026-12-12T12:00:00.000Z';
  const llegada = '2026-12-12T20:00:00.000Z';
  let ubicacion = { lat: 8.62, lng: -71.15, hora: '2026-12-12T16:20:00.000Z', enVivo: true };
  let estado = 'programada';
  await pagina.route('**/*', peticion => {
    const url = new URL(peticion.request().url());
    if (url.origin === origen) return peticion.continue();
    if (url.origin !== api) return peticion.abort();
    if (url.pathname === '/api/boletos/codigo/pasaje') return peticion.fulfill({ json: { data: {
      folio: 'WEB-1', qrId: 'pasaje', qr: 'codigo', estado: 'emitido', estadoPago: 'verificado', asientoId: '12', piso: 1,
      claseServicio: 'ejecutivo', pasajeroNombre: 'Pasajera de prueba', totalUsd: 18, enlaceSeguimiento: enlace,
      salida: { fechaHoraSalida: salida, fechaHoraLlegada: llegada, ruta, unidad: { numero: '12' } },
    } } });
    if (url.pathname === `/api${enlace}`) return peticion.fulfill({ json: { data: {
      ruta, linea: 'Transportes de prueba', unidad: '12', estado, saleEn: salida, llegadaProgramada: llegada,
      llegadaReal: estado === 'finalizada' ? llegada : null, posicion: estado === 'en_ruta' ? ubicacion : null,
    } } });
    return peticion.fulfill({ json: { data: [] } });
  });

  const cargasMapa = await simularGoogleMaps(pagina);
  await pagina.goto(`${origen}/boleto/pasaje`);
  await pagina.getByRole('link', { name: 'Seguir mi viaje' }).click();
  await pagina.waitForURL(origen + enlace);
  await pagina.getByRole('heading', { name: 'San Cristóbal → Valencia' }).waitFor();
  await pagina.getByText('Programada', { exact: true }).waitFor();
  assert.equal(await pagina.locator('[data-mapa-google=listo]').count(), 0);
  await pagina.getByRole('button', { name: 'Copiar enlace del viaje' }).click();
  assert.equal(await pagina.getByRole('textbox', { name: 'Enlace del viaje' }).inputValue(), origen + enlace);

  estado = 'en_ruta';
  await pagina.clock.runFor(21_000);
  await pagina.getByText('En ruta', { exact: true }).waitFor();
  const marcador = pagina.locator('[data-google-marcador]');
  await marcador.waitFor();
  assert.equal(await marcador.count(), 1);
  assert.match(await marcador.textContent(), /12/);
  assert(await pagina.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));

  ubicacion = { ...ubicacion, lat: 8.77, hora: '2026-12-12T16:22:00.000Z' };
  await pagina.clock.runFor(21_000);
  await pagina.locator(`time[datetime="${ubicacion.hora}"]`).waitFor();
  await t.waitFor(async () => assert.equal(await marcador.getAttribute('data-lat'), '8.77'));
  assert.equal(cargasMapa.length, 1, 'actualizar la posición no recarga el SDK');

  estado = 'finalizada';
  await pagina.clock.runFor(21_000);
  await pagina.getByText('Llegó a destino').waitFor();
  assert.equal(await pagina.locator('[data-mapa-google=listo]').count(), 0);

  await t.test('el mapa de la tablet espera las coordenadas del dispositivo', async () => {
    await pagina.goto(origen + '/mapa-conductor');
    await pagina.waitForFunction(() => document.title.startsWith('Mapa del conductor'));
    assert.equal(cargasMapa.length, 1, 'la página sola no abre un mapa');
    await pagina.addInitScript(() => {
      window.ReactNativeWebView = { postMessage: mensaje => { window.ultimoMensajeNativo = mensaje; } };
    });
    await pagina.reload();
    await pagina.waitForFunction(() => window.ultimoMensajeNativo === 'mapa-listo');
    await pagina.evaluate(() => window.mostrarMapaConductor({
      ruta: [[8.62, -71.15], [8.77, -71.15]], traza: [], bus: { lat: 8.62, lng: -71.15 },
    }));
    const marcadorTablet = pagina.locator('[data-google-marcador]');
    await marcadorTablet.waitFor({ state: 'attached' });
    assert.equal(await marcadorTablet.getAttribute('data-lat'), '8.62');
    assert.equal(cargasMapa.length, 2);
  });
});
