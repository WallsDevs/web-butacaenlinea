import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { createServer } from 'vite';

test('Inicio presenta días completos, muestra esqueletos y actualiza el período', async t => {
  const api = 'http://inicio.butaca.test';
  const cacheDir = await mkdtemp(join(tmpdir(), 'butaca-inicio-linea-'));
  const vite = await createServer({
    root: fileURLToPath(new URL('../', import.meta.url)), cacheDir, logLevel: 'error',
    server: { host: '127.0.0.1', port: 0, hmr: false },
    define: { 'import.meta.env.VITE_API_URL': JSON.stringify(api) },
  });
  t.after(async () => { await vite.close(); await rm(cacheDir, { recursive: true, force: true }); });
  await vite.listen();
  const origen = 'http://127.0.0.1:' + vite.httpServer.address().port;
  const navegador = await chromium.launch();
  t.after(() => navegador.close());
  const pagina = await navegador.newPage({ serviceWorkers: 'block', viewport: { width: 1440, height: 900 } });
  pagina.setDefaultTimeout(9000);
  await pagina.addInitScript(() => {
    const jwt = 'prueba.' + btoa('{"exp":4102444800}') + '.prueba';
    const usuario = { id: 1, username: 'linea', role: { type: 'empresa' }, linea: { documentId: 'linea', nombre: 'Línea local' } };
    localStorage.setItem('bel-auth', JSON.stringify({ state: { jwt, usuario }, version: 0 }));
  });
  const consultas = [];
  let liberar;
  const espera = new Promise(resolver => { liberar = resolver; });
  await pagina.route('**/*', async ruta => {
    const url = new URL(ruta.request().url());
    if (url.origin === origen) return ruta.continue();
    if (url.origin !== api) return ruta.abort();
    if (url.pathname === '/api/empresa/dashboard') {
      const dias = url.searchParams.get('dias');
      consultas.push(dias);
      await espera;
      return ruta.fulfill({ json: { data: {
        periodo: {
          desde: dias === '7' ? '2026-12-07' : '2026-11-14', hasta: '2026-12-13',
          boletos: 2, ventasUsd: 34, comisionUsd: 2, pasajesAbordo: 4, cobradoBs: dias === '7' ? 800 : 850, comisionBs: 20,
          porDia: [
            { fecha: '2026-12-13', boletos: 0, ventasUsd: 0, pasajesAbordo: 4, cobradoBs: 800 },
            { fecha: '2026-12-09', boletos: 2, ventasUsd: 34, pasajesAbordo: 0, cobradoBs: 0 },
          ],
        },
        porVerificar: 1, proximasSalidas: [], liquidacionesPendientes: [],
      } } });
    }
    const data = url.pathname === '/api/contratos/mio' ? { modulos: ['urbano', 'flota', 'boleteria'] } : [];
    return ruta.fulfill({ json: { data } });
  });
  await pagina.goto(origen + '/empresa');
  await pagina.getByRole('status', { name: 'Cargando resumen de la línea' }).waitFor();
  assert.equal(await pagina.getByText('Sin ventas en este período.', { exact: true }).count(), 0);
  liberar();
  await pagina.getByText('Cobrado a bordo', { exact: true }).waitFor();
  await pagina.getByRole('row', { name: /Dom 13 dic.*Bs 800,00.*4 pasajes/ }).waitFor();
  await pagina.getByRole('row', { name: /Mié 9 dic.*34,00.*2 boletos/ }).waitFor();
  assert.equal(await pagina.getByText('Ventas de hoy', { exact: true }).count(), 0);
  await pagina.getByRole('link', { name: /1 pago en revisión/ }).waitFor();
  await pagina.getByLabel('Período', { exact: true }).selectOption('30');
  await pagina.getByText('Bs 850,00', { exact: false }).waitFor();
  assert.deepEqual(consultas, ['7', '30']);
  await pagina.setViewportSize({ width: 360, height: 780 });
  assert(await pagina.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
});
