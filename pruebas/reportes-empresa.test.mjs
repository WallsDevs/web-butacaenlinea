import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { createServer } from 'vite';

test('Reportes muestra el cobro y el abono a la línea en Bs junto a los boletos del período en USD', async t => {
  const api = 'http://reportes.butaca.test';
  const cacheDir = await mkdtemp(join(tmpdir(), 'butaca-reporte-'));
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
  const pagina = await navegador.newPage({ serviceWorkers: 'block', viewport: { width: 1366, height: 900 }, timezoneId: 'America/Caracas' });
  pagina.setDefaultTimeout(8000);
  await pagina.clock.setFixedTime(new Date('2026-12-04T01:00:00Z'));
  await pagina.addInitScript(() => {
    const jwt = 'prueba.' + btoa('{"exp":4102444800}') + '.prueba';
    const usuario = { id: 1, username: 'linea', role: { type: 'empresa' }, linea: { documentId: 'linea', nombre: 'Línea local' } };
    localStorage.setItem('bel-auth', JSON.stringify({ state: { jwt, usuario }, version: 0 }));
  });

  const consultas = [];
  const resumen = { totales: { boletos: 0, totalUsd: 0, anulados: 0, comisionUsd: 0 }, porDia: [], porCanal: [], porMetodo: [], porCajero: [], liquidaciones: [] };
  const aBordo = {
    pasajes: 10, urbanos: 10, extraurbanos: 0, cobradoBs: 2000, lineaBs: 1330, conductorBs: 190, propietarioBs: 380, comisionBs: 100,
    porDia: [{ clave: '2026-12-03', pasajes: 10, cobradoBs: 2000 }],
    porMetodo: [{ clave: 'qr', pasajes: 9, cobradoBs: 1800 }, { clave: 'nfc', pasajes: 1, cobradoBs: 200 }],
    porConductor: [{ clave: 'Francisco', conductorId: 2, pasajes: 10, cobradoBs: 2000 }],
  };
  let respuesta = { ...resumen, aBordo };
  await pagina.route('**/*', async ruta => {
    const url = new URL(ruta.request().url());
    if (url.origin === origen) return ruta.continue();
    if (url.origin !== api) return ruta.abort();
    if (url.pathname === '/api/empresa/reportes') {
      consultas.push(Object.fromEntries(url.searchParams));
      return ruta.fulfill({ json: { data: respuesta } });
    }
    const data = url.pathname === '/api/contratos/mio' ? { modulos: ['urbano', 'boleteria'], vencido: false, sinContrato: false } : [];
    return ruta.fulfill({ json: { data } });
  });

  await pagina.goto(origen + '/empresa/reportes');
  const abordo = pagina.getByRole('region', { name: 'Pasajes a bordo' });
  const boletos = pagina.getByRole('region', { name: 'Boletos de viaje' });
  await abordo.getByText('Acreditado a la línea').waitFor();
  const cifra = (region, rotulo) => region.getByText(rotulo, { exact: true }).locator('xpath=following-sibling::dd[1]').textContent();
  assert.deepEqual(consultas[0], { desde: '2026-11-27', hasta: '2026-12-03' });
  assert.equal(await cifra(abordo, 'Pasajes cobrados'), '10');
  assert.equal(await cifra(abordo, 'Total cobrado'), 'Bs 2.000,00');
  assert.equal(await cifra(abordo, 'Acreditado a la línea'), 'Bs 1.330,00');
  await abordo.getByRole('row', { name: /Tarjeta NFC.*1 pasaje.*Bs 200,00/ }).waitFor();
  await boletos.getByText('Sin boletos de viaje vendidos en el período.').waitFor();
  await pagina.setViewportSize({ width: 375, height: 812 });
  assert(await pagina.evaluate(() => document.documentElement.scrollWidth <= innerWidth));

  respuesta = { ...respuesta, totales: { boletos: 1, totalUsd: 15, comisionUsd: 1, anulados: 0 } };
  await pagina.getByLabel('Desde', { exact: true }).fill('2026-11-26');
  await boletos.getByText('Boletos vendidos').waitFor();
  assert.equal(await cifra(boletos, 'Ventas de boletos'), '$ 15,00');
  assert.equal(await cifra(abordo, 'Total cobrado'), 'Bs 2.000,00');
  assert.deepEqual(consultas.at(-1), { desde: '2026-11-26', hasta: '2026-12-03' });

  respuesta = resumen;
  await pagina.getByLabel('Hasta', { exact: true }).fill('2026-12-02');
  await abordo.getByText('El detalle de cobros a bordo aún no está disponible.').waitFor();
  assert.equal(await abordo.getByText('Bs 0,00').count(), 0);
});
