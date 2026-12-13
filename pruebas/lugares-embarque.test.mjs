import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { chromium } from 'playwright';
import { marcarPuntoEnMapa, simularGoogleMaps } from './google-maps-falso.mjs';

test('el catálogo permite reutilizar, editar y archivar lugares y rampas', async t => {
  const cacheDir = await mkdtemp(join(tmpdir(), 'butaca-lugares-'));
  const api = 'http://lugares.butaca.test';
  const vite = await createServer({ root: fileURLToPath(new URL('../', import.meta.url)), cacheDir, logLevel: 'error',
    server: { host: '127.0.0.1', port: 0, hmr: false }, define: {
      'import.meta.env.VITE_API_URL': JSON.stringify(api),
      'import.meta.env.VITE_GOOGLE_MAPS_API_KEY': JSON.stringify('clave-de-prueba'),
    } });
  t.after(async () => { await vite.close(); await rm(cacheDir, { recursive: true, force: true }); });
  await vite.listen();
  const origen = 'http://127.0.0.1:' + vite.httpServer.address().port;
  const browser = await chromium.launch();
  t.after(() => browser.close());
  for (const width of [1440, 390]) await t.test('administración a ' + width + ' px', async t => {
    const pagina = await browser.newPage({ viewport: { width, height: 840 }, serviceWorkers: 'block' });
    t.after(() => pagina.close());
    const errores = [];
    pagina.on('pageerror', e => errores.push(e.message));
    pagina.setDefaultTimeout(6000);
    await pagina.addInitScript(() => {
      const usuario = { id: 12, username: 'prueba', role: { type: 'empresa' }, linea: { slug: 'prueba', nombre: 'Línea de prueba' } };
      localStorage.setItem('bel-auth', JSON.stringify({ version: 0, state: { usuario, jwt: 'prueba.' + btoa('{"exp":4102444800}') + '.prueba' } }));
    });
    const lugares = [];
    await pagina.route('**/*', r => {
      const u = new URL(r.request().url());
      if (u.origin === origen) return r.continue();
      if (u.origin !== api) return r.abort();
      const responder = data => r.fulfill({ json: { data } });
      const metodo = r.request().method();
      if (u.pathname === '/api/contratos/mio') return responder({ modulos: ['urbano','boleteria'], vencido: false });
      if (u.pathname === '/api/ciudades') return responder([{ id: 1, nombre: 'Mérida', lat: 8.59, lng: -71.14 }]);
      const partes = u.pathname.split('/');
      if (u.pathname.startsWith('/api/empresa/lugares')) {
        if (metodo === 'GET') return responder(lugares);
        const datos = r.request().postDataJSON();
        if (partes[4] === undefined) {
          const l = { id: lugares.length + 1, activo: true, rampas: [], ...datos };
          lugares.push(l); return responder(l);
        }
        const l = lugares.find(l => l.id === Number(partes[4]));
        if (partes[5] !== 'rampas') return responder(Object.assign(l, datos));
        if (partes[6]) return responder(Object.assign(l.rampas.find(rampa => rampa.id === Number(partes[6])), datos));
        const rampa = { id: l.rampas.length + 1, activo: true, terminalId: l.id, ...datos };
        l.rampas.push(rampa); return responder(rampa);
      }
      return responder([]);
    });
    await simularGoogleMaps(pagina);
    await pagina.goto(origen + '/empresa/salidas?tab=lugares');
    await pagina.waitForURL(origen + '/empresa/rutas?tab=lugares');
    await pagina.getByRole('button', { name: 'Nuevo lugar', exact: true }).click();
    const editor = pagina.getByRole('dialog', { name: 'Nuevo lugar de embarque' });
    await editor.getByLabel('Tipo de lugar').selectOption('terminal');
    await editor.getByRole('combobox', { name: 'Ciudad' }).fill('mer');
    await editor.getByRole('option', { name: 'Mérida' }).click();
    await editor.getByLabel('Nombre del terminal').fill('Terminal del Valle');
    const mapa = editor.locator('[data-mapa-google=listo]');
    await mapa.waitFor();
    await t.waitFor(async () => assert.deepEqual(JSON.parse(await mapa.getAttribute('data-centro')), { lat: 8.59, lng: -71.14 }));
    const medidas = await mapa.boundingBox();
    assert(medidas.height > 300);
    if (width > 1000) assert(medidas.width > 560);
    await marcarPuntoEnMapa(mapa, [8.5912, -71.1414]);
    await editor.getByText('Ubicación marcada', { exact: true }).waitFor();
    await editor.getByRole('button', { name: 'Guardar lugar' }).click();
    const fila = pagina.getByRole('row').filter({ hasText: 'Terminal del Valle' });
    await fila.getByRole('button', { name: 'Rampas (0)' }).click();
    const rampas = pagina.getByRole('dialog', { name: 'Rampas de Terminal del Valle' });
    await rampas.getByRole('button', { name: 'Nueva rampa' }).click();
    const nueva = pagina.getByRole('dialog', { name: 'Nueva rampa' });
    await nueva.getByLabel('Nombre de la rampa').fill('Andén central');
    await nueva.getByRole('button', { name: 'Guardar rampa' }).click();
    await rampas.getByRole('button', { name: 'Editar' }).click();
    const editar = pagina.getByRole('dialog', { name: 'Editar rampa' });
    await editar.getByLabel('Nombre de la rampa').fill('Andén 2');
    await editar.getByRole('button', { name: 'Guardar rampa' }).click();
    await rampas.getByRole('button', { name: 'Archivar' }).click();
    await rampas.getByText('Andén 2 · Archivada').waitFor();
    await rampas.getByRole('button', { name: 'Reactivar' }).click();
    await rampas.getByText('Andén 2', { exact: true }).waitFor();
    await rampas.getByRole('button', { name: 'Cerrar' }).click();
    await fila.getByRole('button', { name: 'Archivar' }).click();
    await fila.waitFor({ state: 'hidden' });
    await pagina.getByLabel('Incluir archivados').check();
    await fila.getByRole('button', { name: 'Reactivar' }).click();
    await fila.getByRole('button', { name: 'Archivar' }).waitFor();
    await pagina.getByLabel('Buscar lugar').fill('merida');
    await fila.waitFor();
    await pagina.getByRole('button', { name: 'Nuevo lugar', exact: true }).click();
    await editor.getByLabel('Tipo de lugar').selectOption('terminal');
    await editor.getByRole('combobox', { name: 'Ciudad' }).fill('mer');
    await editor.getByRole('option', { name: 'Mérida' }).click();
    await editor.getByLabel('Nombre del terminal').fill('terminal del valle');
    await editor.getByText('Este lugar ya está en el catálogo').waitFor();
    assert.equal(await editor.getByRole('button', { name: 'Guardar lugar' }).isDisabled(), true);
    await editor.getByRole('button', { name: 'Cancelar' }).click();
    assert.equal(lugares.length, 1);
    assert.deepEqual([lugares[0].lat, lugares[0].lng], [8.5912, -71.1414]);
    assert.equal(await pagina.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true);
    assert.deepEqual(errores, []);
  });
});
