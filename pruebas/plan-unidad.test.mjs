import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { chromium } from 'playwright';
import { createServer } from 'vite';

const api = 'http://mantenimiento.butaca.test';
const linea = { documentId: 'linea-prueba', nombre: 'Línea de prueba', slug: 'prueba' };
const unidad = {
  documentId: 'unidad-24', numero: '24', marcaModelo: 'Bus de prueba', placa: 'BUS024',
  anio: 2024, kilometraje: 25000, estado: 'disponible', configuracionAsientos: { pisos: [] },
  configuracionEjes: { ejes: [] }, documentos: [],
};
const aceite = {
  clave: 'aceite', nombre: 'Aceite y filtro de aceite', categoria: 'motor', controlPor: 'kilometraje',
  intervaloKm: 10000, ultimoKm: 14500, intervaloDias: null, ultimaFecha: null, activo: true,
  faltanKm: -500, faltanDias: null, fechaEstimada: null, tono: 'bad', progreso: 1,
};

function lineasDeTexto(elemento) {
  const rango = document.createRange();
  rango.selectNodeContents(elemento);
  return rango.getClientRects().length;
}

test('el administrador consulta y registra el mantenimiento de la unidad elegida', async t => {
  const cacheDir = await mkdtemp(join(tmpdir(), 'butaca-plan-unidad-'));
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
  const pagina = await navegador.newPage({ viewport: { width: 1366, height: 850 }, serviceWorkers: 'block', timezoneId: 'America/Caracas' });
  pagina.setDefaultTimeout(8000);
  const usuario = { id: 18, username: 'prueba', nombreCorto: 'Ana', role: { type: 'empresa' }, linea };
  await pagina.addInitScript(usuario => {
    const jwt = 'prueba.' + btoa('{"exp":4102444800}') + '.prueba';
    localStorage.setItem('bel-auth', JSON.stringify({ state: { usuario, jwt }, version: 0 }));
  }, usuario);

  const servicios = [
    { ...aceite },
    { ...aceite, clave: 'engrase', nombre: 'Engrase general', activo: false },
    { ...aceite, clave: 'frenos', nombre: 'Revisión de frenos', controlPor: 'ambos', intervaloKm: 1000,
      ultimoKm: 24500, faltanKm: 500, intervaloDias: 28, ultimaFecha: '2027-01-31', faltanDias: 3,
      fechaEstimada: '2027-02-03', tono: 'warn' },
    { ...aceite, clave: 'inspeccion', nombre: 'Inspección de carrocería', controlPor: 'fecha', intervaloKm: null,
      ultimoKm: null, faltanKm: null, intervaloDias: 365, tono: 'ok' },
  ];
  const altas = [], ordenes = [];
  let planDisponible = true;
  const baseUnidad = '/api/unidades/' + unidad.documentId;
  await pagina.route('**/*', async ruta => {
    const req = ruta.request();
    const url = new URL(req.url());
    if (url.origin === origen) return ruta.continue();
    if (url.origin !== api) return ruta.abort();
    const responder = data => ruta.fulfill({ json: { data } });

    if (req.method() === 'POST' && url.pathname === '/api/items-mantenimiento') {
      const datos = req.postDataJSON().data;
      altas.push(datos);
      const servicio = { ...aceite, ...datos, clave: 'nuevo-servicio', faltanKm: datos.intervaloKm, tono: 'ok', progreso: 0 };
      servicios.push(servicio);
      return responder(servicio);
    }
    if (req.method() === 'POST' && url.pathname === '/api/ordenes-mantenimiento') {
      const datos = req.postDataJSON().data;
      ordenes.push(datos);
      const servicio = servicios.find(s => datos.servicios.includes(s.clave));
      if (servicio) Object.assign(servicio, { tono: 'ok', progreso: 0, ultimoKm: datos.km, ultimaFecha: datos.fechaFin, faltanKm: servicio.intervaloKm });
      return responder({ documentId: 'orden-registrada' });
    }
    if (req.method() !== 'GET') return ruta.fulfill({ status: 405 });
    switch (url.pathname) {
      case '/api/contratos/mio': return responder({ modulos: ['flota', 'mantenimiento'], vencido: false, sinContrato: false });
      case '/api/mantenimiento/tablero': return responder({
        totales: { unidades: 1, conVencidos: 1, porVencer: 0, enTaller: 0, costo90Usd: 0, km90: 0, repuestosBajos: 0 },
        unidades: [{ ...unidad, vencidos: 1, porVencer: 0, alertas: [], proximo: aceite }],
      });
      case baseUnidad: return responder(unidad);
      case baseUnidad + '/plan': return planDisponible
        ? responder({ kilometraje: unidad.kilometraje, promedioKmSemana: null, servicios })
        : ruta.fulfill({ status: 503, json: { error: { message: 'Temporalmente fuera de servicio' } } });
      case baseUnidad + '/km': return responder({ kilometraje: unidad.kilometraje, dias: [], ajustes: [], conGps: false });
      case '/api/ordenes-mantenimiento':
        assert.equal(url.searchParams.get('filters[unidad][documentId][$eq]'), unidad.documentId);
        return responder(ordenes.map((o, i) => ({ ...o, documentId: 'orden-' + i, repuestos: [], costoUsd: 0 })));
      case baseUnidad + '/cauchos': return responder({ unidad, ejes: [], deposito: [], totalPosiciones: 0 });
      case baseUnidad + '/resumen-mantenimiento': return responder({ costoAnioUsd: 0, diasFueraServicio: 0, kmAnio: 0 });
      case '/api/lineas': return responder([linea]);
      default: return responder([]);
    }
  });

  await pagina.goto(origen + '/empresa/flota?tab=mantenimiento');
  await pagina.getByRole('link', { name: 'Ver plan de mantenimiento de la unidad 24' }).click();
  const ficha = '/empresa/flota/' + unidad.documentId + '?tab=mantenimiento';
  await pagina.waitForURL(origen + ficha);
  const plan = pagina.getByRole('region', { name: 'Plan de mantenimiento' });
  await plan.getByText(aceite.nombre, { exact: true }).waitFor();
  await plan.getByText('En pausa', { exact: true }).waitFor();
  const registrarAceite = plan.getByRole('button', { name: 'Registrar ' + aceite.nombre, exact: true });
  assert.equal(await registrarAceite.evaluate(lineasDeTexto), 1, 'Registrar se puede leer en una línea en laptop');
  const frenos = plan.getByRole('row', { name: /Revisión de frenos/ });
  await frenos.getByText(/28\/02\/2027/).waitFor();
  assert.equal(await frenos.getByText(/03\/02\/2027/).count(), 0, 'la fecha estimada por GPS no sustituye al vencimiento por calendario');
  await plan.getByRole('button', { name: /Por atender/i }).click();
  await plan.getByText(aceite.nombre, { exact: true }).waitFor();
  await plan.getByText('Sin referencia', { exact: true }).waitFor();
  assert.equal(await plan.getByText('Engrase general', { exact: true }).count(), 0, 'un servicio en pausa queda fuera de los pendientes');

  await pagina.setViewportSize({ width: 320, height: 700 });
  await plan.getByRole('button', { name: /Todos/i }).click();
  await plan.getByText('Engrase general', { exact: true }).waitFor();
  assert(await plan.getByText(aceite.nombre, { exact: true }).evaluate(lineasDeTexto) <= 3, 'el nombre del servicio se puede leer en móvil');
  assert(await pagina.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'la ficha cabe a 320 px');
  await plan.getByRole('button', { name: 'Agregar servicio', exact: true }).click();
  const alta = pagina.getByRole('dialog', { name: 'Agregar servicio' });
  await alta.getByLabel('Nombre del servicio').fill('Revisión del sistema eléctrico');
  await alta.getByLabel('Intervalo (km)', { exact: true }).fill('15000');
  await alta.getByLabel('Kilometraje de referencia').fill('25000');
  const guardar = alta.getByRole('button', { name: 'Agregar al plan' });
  const borde = await guardar.boundingBox();
  assert(borde && borde.x >= 0 && borde.x + borde.width <= 320, 'la acción principal del diálogo cabe en móvil');
  await guardar.click();
  await plan.getByText('Revisión del sistema eléctrico', { exact: true }).waitFor();
  assert.equal(altas.length, 1);
  assert.equal(altas[0].unidad, unidad.documentId);
  assert.equal(altas[0].controlPor, 'kilometraje');
  assert.equal(altas[0].intervaloKm, 15000);

  await registrarAceite.click();
  const registro = pagina.getByRole('dialog', { name: 'Registrar mantenimiento' });
  const fecha = await registro.getByLabel('Fecha del servicio').inputValue();
  assert.equal(await registro.getByLabel('Kilometraje del servicio').inputValue(), String(unidad.kilometraje));
  await registro.getByRole('button', { name: 'Guardar registro' }).click();
  await registro.waitFor({ state: 'hidden' });
  assert.equal(ordenes.length, 1);
  assert.deepEqual(ordenes[0].servicios, ['aceite']);
  assert.equal(ordenes[0].unidad, unidad.documentId);
  assert.equal(ordenes[0].estado, 'cerrada');
  assert.equal(ordenes[0].tipo, 'preventivo');
  assert.equal(ordenes[0].km, unidad.kilometraje);
  assert.equal(ordenes[0].fecha, fecha);
  assert.equal(ordenes[0].fechaFin, fecha);
  await t.waitFor(async () => assert.equal(await plan.getByText('Vencido', { exact: true }).count(), 0));
  await plan.getByRole('link', { name: 'Ver órdenes de trabajo' }).click();
  await pagina.getByRole('region', { name: 'Órdenes de trabajo' }).getByRole('row', { name: /Aceite y filtro de aceite/ }).waitFor();
  planDisponible = false;
  await pagina.reload();
  const reintentar = plan.getByRole('button', { name: 'Reintentar' });
  await reintentar.waitFor();
  assert.equal(await plan.getByRole('button', { name: 'Aplicar plan base' }).count(), 0);
  assert.equal(await plan.getByRole('button', { name: 'Agregar servicio' }).count(), 0);
  planDisponible = true;
  await reintentar.click();
  await plan.getByText('Revisión del sistema eléctrico', { exact: true }).waitFor();
  assert.equal(new URL(pagina.url()).searchParams.get('tab'), 'mantenimiento');
});
