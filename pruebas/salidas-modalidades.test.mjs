import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { chromium } from 'playwright';
import { createServer } from 'vite';
import { marcarPuntoEnMapa, simularGoogleMaps } from './google-maps-falso.mjs';

const api = 'http://salidas.butaca.test';
const accionProgramar = /^\+?\s*Programar salidas?$/;
const linea = { documentId: 'linea-1', slug: 'linea-prueba', nombre: 'Línea de prueba' };
const ciudades = [
  { id: 1, nombre: 'Barinas' },
  { id: 2, nombre: 'Socopó' },
  { id: 3, nombre: 'Mérida', lat: 8.59, lng: -71.14 },
  { id: 4, nombre: 'Maracay', lat: 10.24, lng: -67.59 },
];
const rutaNacional = {
  id: 1, documentId: 'ruta-nacional', origen: 'Mérida', destino: 'Maracay', codigo: 'N01',
  activa: true, duracionMin: 240, tarifas: [{ claseServicio: 'estandar', precioUsd: 18 }],
  // Las rutas antiguas sin tipo explícito también se pueden programar como nacionales.
};

const buses = [
  { documentId: 'bus-con-conductor', numero: 'U-01', estado: 'disponible', choferAsignado: { documentId: 'chofer-1', nombre: 'Ana Torres' } },
  { documentId: 'bus-sin-conductor', numero: 'U-02', estado: 'disponible', choferAsignado: null },
];

const urbana = {
  id: 1, documentId: 'urbana-centro', nombre: 'La Concordia – Sambil', activa: true, tarifaBs: 15,
  paradas: [{ nombre: 'La Concordia', orden: 1 }, { nombre: 'Sambil', orden: 2 }],
};

async function elegirLugar(pagina, editor, etiqueta, nombre) {
  await editor.getByRole('button', { name: etiqueta, exact: true }).click();
  const lista = pagina.getByRole('dialog', { name: etiqueta, exact: true });
  await lista.getByRole('searchbox', { name: 'Buscar lugar' }).fill(nombre);
  await lista.getByRole('button', { name: new RegExp('^' + nombre) }).click();
}

async function prepararPanel(t, navegador, origen, ancho, modulos = ['urbano', 'boleteria', 'flota'], integracionActiva = false, salidas = [], rol = 'empresa') {
  const pagina = await navegador.newPage({ viewport: { width: ancho, height: 850 }, timezoneId: 'America/Caracas', serviceWorkers: 'block' });
  t.after(() => pagina.close());
  pagina.setDefaultTimeout(6000);
  await pagina.clock.setFixedTime(new Date('2027-02-01T14:00:00Z'));
  await pagina.addInitScript(({ linea, rol }) => {
    const usuario = { id: 11, username: 'prueba', nombreCorto: 'Ana', role: { type: rol }, linea };
    const jwt = 'prueba.' + btoa('{"exp":4102444800}') + '.prueba';
    localStorage.setItem('bel-auth', JSON.stringify({ state: { usuario, jwt }, version: 0 }));
  }, { linea, rol });

  const rutas = [{ ...rutaNacional }], altas = [], series = [], cambiosRampa = [], rutasUrbanas = [urbana], altasUrbanas = [];
  const lugares = [
    [1, 'terminal', 'Terminal de Mérida', 'Mérida'], [2, 'terminal', 'Terminal Central de Maracay', 'Maracay'],
    [3, 'parada', 'Parque Bolívar', 'Mérida'], [4, 'parada', 'Plaza del Sol', 'Maracay'],
    [5, 'parada', 'Plaza Bolívar', 'Barinas'], [6, 'parada', 'Barinitas', 'Barinas'],
  ].map(([id,tipo,nombre,ciudad]) => ({ id, tipo, nombre, ciudad, activo: true, lat: null, lng: null, rampas: [] }));
  lugares.push(...['Plaza mayor', 'Mercado municipal'].map((nombre,i) => ({
    id: 7 + i, tipo: 'parada', nombre, ciudad:'Barinas', lat:8.62 + i / 100, lng:-70.21, activo:true, rampas:[],
  })));
  lugares[0].rampas.push({ id: 12, terminalId: 1, nombre: 'Andén de ida', activo: true });
  lugares[1].rampas.push({ id: 13, terminalId: 2, nombre: 'Andén 6', activo: true });
  await pagina.route('**/*', async r => {
    const req = r.request(), u = new URL(req.url());
    if (u.origin === origen) return r.continue();
    if (u.origin !== api) return r.abort();
    const responder = data => r.fulfill({ json: { data } });
    if (req.method() === 'POST' && u.pathname === '/api/empresa/lugares') {
      const nuevo = { ...req.postDataJSON(), id: 1 + lugares.length, activo: true, rampas: [] };
      lugares.push(nuevo);
      return responder(nuevo);
    }
    if (req.method() === 'POST' && u.pathname === '/api/empresa/lugares/2/rampas') {
      const rampa = { ...req.postDataJSON(), terminalId: 2, id: 20, activo: true };
      lugares[1].rampas.push(rampa);
      return responder(rampa);
    }
    if (req.method() === 'PUT' && u.pathname.startsWith('/api/salidas/')) {
      const salida = salidas.find(s => s.documentId === u.pathname.split('/').at(-1));
      const { data } = req.postDataJSON();
      const rampa = lugares.find(l => l.id === salida.embarqueLugarId).rampas.find(r => r.id === data.rampaId);
      Object.assign(salida, { rampaId: rampa?.id ?? null, rampa: rampa?.nombre ?? null });
      cambiosRampa.push({ id: salida.documentId, ...data });
      return responder(salida);
    }
    if (req.method() === 'PUT' && u.pathname.startsWith('/api/empresa/lugares/')) {
      const lugar = lugares.find(l => l.id === Number(u.pathname.split('/').at(-1)));
      Object.assign(lugar, req.postDataJSON());
      for (const ruta of rutas) {
        if (ruta.origenLugarId === lugar.id) ruta.origenLugar = {nombre:lugar.nombre, lat:lugar.lat, lng:lugar.lng};
      }
      return responder(lugar);
    }
    if (req.method() === 'POST' && u.pathname === '/api/rutas-urbanas') {
      const {data} = req.postDataJSON();
      altasUrbanas.push(data);
      const creada = { ...data, id:4, documentId:'urbana-nueva' };
      rutasUrbanas.push(creada);
      return responder(creada);
    }
    if (req.method() === 'POST' && u.pathname === '/api/rutas') {
      const { data } = req.postDataJSON();
      altas.push(data);
      const id = rutas.length + 1;
      const ruta = { ...data, id, documentId: 'ruta-' + id, inversaId: null };
      rutas.push(ruta);
      return responder(ruta);
    }
    if (req.method() === 'PUT' && u.pathname === '/api/rutas/ruta-nacional') {
      const { data } = req.postDataJSON();
      Object.assign(rutas[0], data);
      if (data.idaYVuelta) {
        rutas[0].inversaId = 9;
        rutas.push({ ...rutas[0], id: 9, documentId: 'ruta-regreso', inversaId: rutas[0].id,
          origen: data.destino, destino: data.origen, origenLugarId: data.destinoLugarId, destinoLugarId: data.origenLugarId, origenLugar: data.destinoLugar, destinoLugar: data.origenLugar });
      }
      return responder(rutas[0]);
    }
    if (req.method() === 'POST' && u.pathname === '/api/empresa/salidas/serie') {
      const datos = req.postDataJSON();
      series.push(datos);
      for (const s of datos.salidas) {
        const ruta = s.rutaUrbanaId
          ? { ...rutasUrbanas.find(r => r.documentId === s.rutaUrbanaId), tipoViaje: 'urbano' }
          : rutas.find(ruta => ruta.documentId === s.rutaId);
        const rampa = lugares.find(l => l.id === ruta.origenLugarId)?.rampas.find(r => r.id === datos.rampaId);
        const unidad = buses.find(b => b.documentId === datos.unidadId);
        salidas.push({ unidad, chofer: unidad?.choferAsignado, embarqueLugarId: ruta.origenLugarId, rampaId: rampa?.id, rampa: rampa?.nombre, vendidos: ruta.documentId === 'ruta-regreso' ? 3 : 0, documentId: 'salida-' + (salidas.length + 1), ruta:structuredClone(ruta), estado: 'programada',
          fechaHoraSalida: s.fechaHoraSalida, fechaHoraLlegada: ruta.duracionMin
            ? new Date(Date.parse(s.fechaHoraSalida) + ruta.duracionMin * 60000).toISOString() : null });
      }
      return responder({ serieId: 'serie-1', creadas: datos.salidas.length, documentIds: salidas.map(s => s.documentId) });
    }
    if (req.method() !== 'GET') return r.fulfill({ status: 405 });
    switch (u.pathname) {
      case '/api/contratos/mio': return responder({ modulos, integracionActiva, sinContrato: false, vencido: false });
      case '/api/empresa/lugares': return responder(lugares);
      case '/api/ciudades': return responder(ciudades);
      case '/api/rutas': return responder(rutas);
      case '/api/rutas-urbanas': return responder(rutasUrbanas);
      case '/api/salidas': {
        const desde = u.searchParams.get('filters[fechaHoraSalida][$gte]');
        const hasta = u.searchParams.get('filters[fechaHoraSalida][$lte]');
        return responder(salidas.filter(s =>
          (!desde || Date.parse(s.fechaHoraSalida) >= Date.parse(desde))
          && (!hasta || Date.parse(s.fechaHoraSalida) <= Date.parse(hasta))
        ));
      }
      case '/api/unidades': return responder(buses);
      default: return responder([]);
    }
  });
  const cargasMapa = await simularGoogleMaps(pagina);
  return { pagina, altas, series, cambiosRampa, altasUrbanas, cargasMapa };
}

async function abrirEmpresa(t, navegador, origen, ancho, modulos, integrada, salidas) {
  const panel = await prepararPanel(t, navegador, origen, ancho, modulos, integrada, salidas);
  await panel.pagina.goto(origen + '/despacho');
  await panel.pagina.getByRole('button', { name: accionProgramar }).click();
  return panel;
}

test('la línea programa cada modalidad desde Despacho', async t => {
  const cacheDir = await mkdtemp(join(tmpdir(), 'butaca-salidas-'));
  const vite = await createServer({
    root: fileURLToPath(new URL('../', import.meta.url)), cacheDir, logLevel: 'error',
    server: { host: '127.0.0.1', port: 0, hmr: false },
    define: {
      'import.meta.env.VITE_API_URL': JSON.stringify(api),
      'import.meta.env.VITE_GOOGLE_MAPS_API_KEY': JSON.stringify('clave-de-prueba'),
    },
  });
  t.after(async () => { await vite.close(); await rm(cacheDir, { recursive: true, force: true }); });
  await vite.listen();
  const origen = 'http://127.0.0.1:' + vite.httpServer.address().port;
  const navegador = await chromium.launch();
  t.after(() => navegador.close());

  for (const [ancho, modulo] of [[1366, 'boleteria'], [390, 'urbano']]) {
    await t.test('agenda única y catálogo en el menú de una línea con ' + modulo, async t => {
      const { pagina } = await prepararPanel(t, navegador, origen, ancho, [modulo]);
      await pagina.goto(origen + '/empresa/salidas');
      await pagina.waitForURL(origen + '/despacho');
      const agenda = pagina.getByRole('region', { name: 'Agenda de salidas' });
      const programar = pagina.getByRole('button', { name: accionProgramar });
      await agenda.waitFor();
      await programar.waitFor();
      if (ancho === 1366) {
        const periodo = agenda.getByRole('group', { name: 'Período' });
        const restablecer = agenda.getByRole('button', { name: 'Restablecer filtros' });
        assert.equal(await periodo.getByRole('button', { name: 'Hoy' }).getAttribute('aria-pressed'), 'true');
        assert.equal(await restablecer.count(), 0);
        await periodo.getByRole('button', { name: '7 días' }).click();
        await restablecer.click();
        assert.equal(await periodo.getByRole('button', { name: 'Hoy' }).getAttribute('aria-pressed'), 'true');
      }
      const menu = pagina.getByRole(ancho === 390 ? 'navigation' : 'complementary', { name: 'Menú principal' });
      if (ancho === 390) {
        await menu.getByRole('button', { name: 'Ventas', exact: true }).click();
        await pagina.getByRole('menuitem', { name: /Rutas/ }).click();
      } else {
        await menu.locator('[data-guia="nav-/empresa/rutas"]').click();
      }
      await pagina.waitForURL(origen + '/empresa/rutas');
      await pagina.getByRole('button', { name: 'Lugares de embarque', exact: true }).waitFor();
      assert.equal(await agenda.count(), 0);
      assert.equal(await programar.count(), 0);
      await menu.getByRole('button', { name: 'Despacho', exact: true }).click();
      await pagina.waitForURL(origen + '/despacho');
      await programar.click();
      await pagina.getByRole('dialog', { name: 'Programar salidas' }).waitFor();
    });
  }

  await t.test('el fiscal programa desde la misma agenda', async t => {
    const { pagina } = await prepararPanel(t, navegador, origen, 1366, ['urbano', 'flota'], false, [], 'fiscal');
    await pagina.goto(origen + '/despacho');
    await pagina.getByRole('region', { name: 'Agenda de salidas' }).waitFor();
    await pagina.getByRole('button', { name: accionProgramar }).click();
    const dialogo = pagina.getByRole('dialog', { name: 'Programar salidas' });
    await dialogo.getByRole('option', { name: urbana.nombre }).waitFor({ state: 'attached' });
    assert.equal(await dialogo.getByRole('button', { name: 'Crear ruta urbana' }).count(), 0);
  });

  await t.test('la agenda de boletería integrada mantiene la programación externa', async t => {
    const { pagina } = await prepararPanel(t, navegador, origen, 1366, ['boleteria'], true);
    await pagina.goto(origen + '/despacho');
    await pagina.getByRole('region', { name: 'Agenda de salidas' }).waitFor();
    assert.equal(await pagina.getByRole('button', { name: accionProgramar }).count(), 0);
  });

  for (const [ancho, modulos, cantidad, integrada] of [
    [1366, ['urbano', 'boleteria', 'flota'], 4, false],
    [390, ['urbano'], 1, false],
    [1366, ['urbano', 'boleteria', 'flota'], 1, true],
  ]) {
    await t.test('programar una urbana existente con módulos ' + modulos.join(', ') + (integrada ? ' y boletería externa' : ''), async t => {
      const { pagina, altas, series } = await abrirEmpresa(t, navegador, origen, ancho, modulos, integrada);
      const dialogo = pagina.getByRole('dialog', { name: 'Programar salidas' });
      const tipos = dialogo.getByRole('group', { name: 'Tipo de salida' });
      await t.waitFor(async () => assert.equal(await tipos.getByRole('button').count(), cantidad));
      await tipos.getByRole('button', { name: 'Urbana', exact: true }).click();
      const ruta = dialogo.getByRole('combobox', { name: 'Ruta', exact: true });
      await ruta.getByRole('option', { name: urbana.nombre }).waitFor({ state: 'attached' });
      assert.equal(await ruta.inputValue(), urbana.documentId);
      await dialogo.getByText('La Concordia', { exact: true }).waitFor();
      assert.equal(await dialogo.getByRole('button', { name: 'Rampa', exact: true }).count(), 0);
      await dialogo.getByRole('radio', { name: 'Una vez' }).click();
      await dialogo.getByLabel('Fecha', { exact: true }).fill('2027-02-04');
      await dialogo.getByLabel('Salida: hora 1').fill('09:30');
      if (cantidad === 1) {
        await dialogo.getByRole('button', { name: 'Crear ruta urbana', exact: true }).click();
        await pagina.getByRole('dialog', { name: 'Nueva ruta urbana' }).getByRole('button', { name: 'Cerrar' }).click();
        assert.equal(await ruta.inputValue(), urbana.documentId);
        assert.equal(await dialogo.getByLabel('Salida: hora 1').inputValue(), '09:30');
      }
      const bus = integrada ? buses[1] : buses[0];
      await dialogo.getByLabel('Unidad de la salida').selectOption(bus.documentId);
      if (!bus.choferAsignado) await dialogo.getByText(/sin conductor.*habilitar el turno/).waitFor();
      await dialogo.getByRole('spinbutton', { name: /Duración del turno/ }).fill('8');
      await dialogo.getByText(/Cierre automático.*(?:17:30|5:30)/).waitFor();
      await dialogo.getByRole('button', { name: 'Programar 1 salida', exact: true }).click();
      const ficha = pagina.getByRole('region', { name: 'Agenda de salidas' }).getByRole('article').filter({ hasText: urbana.nombre });
      await ficha.getByText('Urbana', { exact: true }).waitFor();
      await ficha.getByText('NFC o QR', { exact: true }).waitFor();
      assert.equal(series[0].unidadId, bus.documentId);
      assert.equal(series[0].duracionTurnoMin, 480);
      assert.equal(Object.hasOwn(series[0], 'choferId'), false);
      if (bus.choferAsignado) await ficha.getByText(bus.choferAsignado.nombre, { exact: true }).waitFor();
      else assert.equal(await ficha.getByRole('link', { name: 'Asignar conductor' }).getAttribute('href'), '/despacho?tab=conductores&unidad=' + bus.documentId);
      assert.equal(await ficha.getByText(/^llega /).count(), 0);
      assert.equal(altas.length, 0);
      assert.deepEqual(series.map(s => s.salidas), [[{ rutaUrbanaId: urbana.documentId, fechaHoraSalida: '2027-02-04T13:30:00.000Z' }]]);
    });
  }

  await t.test('un cruce de horarios muestra la salida ocupada y permite guardar sin asignar unidad', async t => {
    const [bus] = buses;
    const primera = {
      documentId: 'turno-1633', ruta: { ...urbana, tipoViaje: 'urbano' },
      unidad: bus, chofer: bus.choferAsignado, estado: 'programada',
      fechaHoraSalida: '2027-02-01T20:33:00.000Z', venceTurnoEn: '2027-02-02T04:00:00.000Z',
    };
    const { pagina, series } = await abrirEmpresa(t, navegador, origen, 390, ['urbano', 'flota'], false, [primera]);
    await pagina.route(api + '/api/empresa/salidas/serie', r => {
      const datos = r.request().postDataJSON();
      if (!datos.unidadId) return r.fallback();
      return r.fulfill({ status: 400, json: { error: { message: 'serie_invalida', details: {
        fechaHoraSalida: datos.salidas[0].fechaHoraSalida, motivo: 'unidad_ocupada', detalles: { conflicto: {
          fechaHoraSalida: primera.fechaHoraSalida, hasta: primera.venceTurnoEn, ruta: urbana.nombre,
        } },
      } } } });
    });
    const dialogo = pagina.getByRole('dialog', { name: 'Programar salidas' });
    const unidad = dialogo.getByLabel('Unidad de la salida');
    await unidad.selectOption(bus.documentId);
    await dialogo.getByLabel('Salida: hora 1').fill('16:36');
    const programar = dialogo.getByRole('button', { name: 'Programar 1 salida', exact: true });
    await programar.click();
    const error = dialogo.getByRole('alert').filter({ hasText: 'Horario ocupado hasta' });
    await error.waitFor();
    assert.match(await error.innerText(), /(?:16|4):33/);
    assert.match(await error.innerText(), /(?:16|4):36/);
    await unidad.selectOption('');
    await error.waitFor({ state: 'hidden' });
    await programar.click();
    await dialogo.waitFor({ state: 'hidden' });
    const agenda = pagina.getByRole('region', { name: 'Agenda de salidas' });
    await agenda.getByText('Sin bus', { exact: true }).last().waitFor();
    assert.equal(series.length, 1);
    assert.equal(series[0].unidadId, undefined);
  });

  await t.test('reasignar una salida a una buseta sin conductor avisa y abre su asignación en Despacho', async t => {
    const [anterior, nueva] = buses;
    const salida = {
      documentId: 'salida-reasignada', ruta: rutaNacional, fechaHoraSalida: '2027-02-01T15:30:00.000Z',
      estado: 'programada', vendidos: 0, unidad: anterior, chofer: anterior.choferAsignado,
    };
    const { pagina } = await abrirEmpresa(t, navegador, origen, 1366, ['boleteria', 'flota'], false, [salida]);
    const solicitudes = [];
    await pagina.route(api + '/api/empresa/salidas/' + salida.documentId + '/buses', r => r.fulfill({ json: { data: {
      origen: rutaNacional.origen, destino: rutaNacional.destino, vendidos: 0,
      buses: buses.map(b => ({ ...b, puestos: 30, actual: b === anterior, puede: true })),
    } } }));
    await pagina.route(api + '/api/empresa/salidas/' + salida.documentId + '/asignacion', async r => {
      const solicitud = r.request();
      solicitudes.push({ metodo: solicitud.method(), body: solicitud.postDataJSON() });
      salida.unidad = buses.find(b => b.documentId === solicitud.postDataJSON().unidadId);
      salida.chofer = salida.unidad?.choferAsignado ?? null;
      await r.fulfill({ json: { data: salida } });
    });
    await pagina.getByRole('dialog', { name: 'Programar salidas' }).getByRole('button', { name: 'Cancelar' }).click();
    const ficha = pagina.getByRole('region', { name: 'Agenda de salidas' }).getByRole('article');
    await ficha.getByText(anterior.choferAsignado.nombre, { exact: true }).waitFor();
    await ficha.getByRole('button', { name: /Bus U-01/ }).click();
    const asignacion = pagina.getByRole('dialog', { name: 'Asignar unidad' });
    await asignacion.getByRole('radio', { name: /U-02/ }).click();
    await asignacion.getByRole('status').filter({ hasText: /U-02 está sin conductor.*iniciar el turno/ }).waitFor();
    await asignacion.getByRole('button', { name: 'Guardar cambios' }).click();
    await ficha.getByText('Sin conductor', { exact: true }).waitFor();
    assert.deepEqual(solicitudes, [{ metodo: 'PUT', body: { unidadId: nueva.documentId } }]);
    assert.equal(await ficha.getByText(anterior.choferAsignado.nombre, { exact: true }).count(), 0);
    await ficha.getByRole('link', { name: 'Asignar conductor' }).click();
    await pagina.waitForURL(origen + '/despacho?tab=conductores&unidad=' + nueva.documentId);
    const conductor = pagina.getByRole('combobox', { name: 'Conductor asignado' });
    await conductor.waitFor();
    assert.equal(await conductor.inputValue(), '');
  });

  await t.test('una ruta urbana reutiliza sus paradas guardadas con sus coordenadas y el orden elegido', async t => {
    const { pagina, altasUrbanas } = await abrirEmpresa(t, navegador, origen, 390, ['urbano']);
    const agenda = pagina.getByRole('dialog', {name:'Programar salidas'});
    await agenda.getByRole('button', {name:'Crear ruta urbana'}).click();
    const editor = pagina.getByRole('dialog', {name:'Nueva ruta urbana'});
    await editor.getByLabel('Nombre de la ruta').fill('Centro');
    await editor.getByLabel('Tarifa única (Bs)').fill('18');
    for (const nombre of ['Plaza mayor','Mercado municipal']) await elegirLugar(pagina, editor, 'Agregar parada del catálogo', nombre);
    await editor.getByRole('button', {name:'Guardar ruta', exact:true}).click();
    await agenda.getByText('Plaza mayor', {exact:true}).waitFor();
    assert.deepEqual(altasUrbanas[0].paradas.map(p => [p.orden,p.lugarId,p.nombre,p.lat,p.lng]), [
      [1,7,'Plaza mayor',8.62,-70.21],[2,8,'Mercado municipal',8.62 + 0.01,-70.21],
    ]);
  });

  await t.test('el editor conserva las paradas entre tours y extraurbanas y pide el terminal al cambiar de modalidad', async t => {
    const { pagina } = await prepararPanel(t, navegador, origen, 1366);
    await pagina.goto(origen + '/empresa/salidas?tab=rutas');
    await pagina.waitForURL(origen + '/empresa/rutas');
    // La misma regla se aplica a una ruta ya guardada y a una recién creada.
    for (const editar of [true, false]) {
      if (editar) await pagina.getByRole('button', { name: 'Editar', exact: true }).first().click();
      else await pagina.getByRole('button', { name: /Nueva ruta/ }).click();
      const editor = pagina.getByRole('dialog');
      const tipos = editor.getByRole('group', { name: 'Tipo de ruta' });
      if (!editar) {
        const ciudad = editor.getByPlaceholder('Escoge la ciudad');
        for (const [i, nombre] of ['Mérida', 'Maracay'].entries()) {
          await ciudad.nth(i).fill(nombre);
          await editor.getByRole('option', { name: nombre }).click();
        }
      }
      await elegirLugar(pagina, editor, 'Terminal de salida', 'Terminal de Mérida');
      await tipos.getByRole('button', { name: 'Tours', exact: true }).click();
      const parada = editor.getByRole('button', { name: 'Parada de salida', exact: true });
      assert.match(await parada.innerText(), /Elegir parada/);
      await elegirLugar(pagina, editor, 'Parada de salida', 'Parque Bolívar');
      const regreso = editor.getByRole('button', { name: 'Parada de salida de la vuelta' });
      if (await regreso.count()) await elegirLugar(pagina, editor, 'Parada de salida de la vuelta', 'Plaza del Sol');
      await tipos.getByRole('button', { name: 'Extraurbana', exact: true }).click();
      assert.match(await parada.innerText(), /Parque Bolívar/);
      if (await regreso.count()) assert.match(await regreso.innerText(), /Plaza del Sol/);
      await tipos.getByRole('button', { name: 'Nacional', exact: true }).click();
      assert.match(await editor.getByRole('button', { name: 'Terminal de salida', exact: true }).innerText(), /Elegir terminal/);
      const terminalVuelta = editor.getByRole('button', { name: 'Terminal de salida de la vuelta' });
      if (await terminalVuelta.count()) assert.match(await terminalVuelta.innerText(), /Elegir terminal/);
      await editor.getByRole('button', { name: 'Cancelar', exact: true }).click();
    }
  });

  for (const ancho of [1366, 390]) await t.test('ubica el terminal de la vuelta en el borrador de ruta a ' + ancho + ' px', async t => {
    const { pagina, altas, cargasMapa } = await prepararPanel(t, navegador, origen, ancho);
    const errores = [];
    const consultasDireccion = [];
    pagina.on('pageerror', e => errores.push(e.message));
    pagina.on('request', solicitud => {
      if (new URL(solicitud.url()).pathname === '/api/lugares/en') consultasDireccion.push(solicitud.url());
    });
    await pagina.route(api + '/api/empresa/lugares', ruta => {
      if (ruta.request().method() === 'POST' && ruta.request().postDataJSON().lat === 8.59) {
        return ruta.fulfill({ status: 400, json: { error: { message: 'lugar_lejos_de_ciudad' } } });
      }
      return ruta.fallback();
    });
    await pagina.goto(origen + '/empresa/rutas');
    await pagina.getByRole('button', { name: /Nueva ruta/ }).click();
    const editor = pagina.getByRole('dialog', { name: 'Nueva ruta nacional' });
    const mapa = editor.locator('[data-mapa-google=listo]');
    await mapa.waitFor();
    const instancia = await mapa.getAttribute('data-instancia-mapa');
    for (const [campo, ciudad] of [['Ciudad de origen', 'Mérida'], ['Ciudad de destino', 'Maracay']]) {
      await editor.getByRole('combobox', { name: campo }).fill(ciudad);
      await editor.getByRole('option', { name: ciudad }).click();
    }
    await elegirLugar(pagina, editor, 'Terminal de salida', 'Terminal de Mérida');
    const codigo = editor.getByLabel('Código (opcional)', { exact: true });
    const precio = editor.getByLabel('Todos los puestos: precio de ida');
    await codigo.fill('205');
    await precio.fill('17');
    const etiqueta = 'Terminal de salida de la vuelta';
    const selector = editor.getByRole('button', { name: etiqueta, exact: true });
    const alta = editor.getByRole('region', { name: 'Nuevo lugar de embarque' });
    const abrirAlta = async () => {
      await selector.click();
      await pagina.getByRole('dialog', { name: etiqueta, exact: true }).getByRole('button', { name: 'Crear terminal' }).click();
      await alta.waitFor();
      assert.equal(await pagina.getByRole('dialog').count(), 1);
      assert.equal(await mapa.getAttribute('data-instancia-mapa'), instancia);
    };
    await abrirAlta();
    await alta.getByRole('button', { name: 'Volver a la ruta' }).click();
    await t.waitFor(async () => assert(await selector.evaluate(el => el === document.activeElement)));
    assert.equal(await codigo.inputValue(), '205');
    assert.equal(await precio.inputValue(), '17');
    await abrirAlta();
    await t.waitFor(async () => assert.deepEqual(JSON.parse(await mapa.getAttribute('data-centro')), { lat: 10.24, lng: -67.59 }));
    const nombre = alta.getByLabel('Nombre del terminal');
    await nombre.fill('Terminal de la vuelta');
    const guardar = alta.getByRole('button', { name: 'Guardar lugar' });
    await marcarPuntoEnMapa(mapa, [8.59, -71.14]);
    await guardar.click();
    await alta.getByRole('alert').filter({ hasText: 'El punto marcado está lejos' }).waitFor();
    assert.equal(await nombre.inputValue(), 'Terminal de la vuelta');
    await marcarPuntoEnMapa(mapa, [10.24123, -67.59321]);
    await alta.getByText('Ubicación marcada', { exact: true }).waitFor();
    await guardar.click();
    await alta.waitFor({ state: 'hidden' });
    assert.match(await selector.innerText(), /Terminal de la vuelta/);
    assert.equal(await codigo.inputValue(), '205');
    assert.equal(await precio.inputValue(), '17');
    assert.equal(altas.length, 0);
    await editor.getByRole('button', { name: 'Guardar ruta', exact: true }).click();
    await editor.waitFor({ state: 'hidden' });
    assert.equal(altas[0].origenLugarId, 1);
    assert.equal(altas[0].destinoLugarId, 9);
    assert.deepEqual(altas[0].destinoLugar, { nombre: 'Terminal de la vuelta', lat: 10.24123, lng: -67.59321 });
    assert.equal(cargasMapa.length, 1);
    assert.deepEqual(consultasDireccion, []);
    assert.deepEqual(errores, []);
  });

  await t.test('completar una ruta nacional antigua y programar el regreso desde su terminal', async t => {
    const { pagina, altas, series, cambiosRampa } = await abrirEmpresa(t, navegador, origen, 390);
    const modal = pagina.getByRole('dialog', { name: 'Programar salidas' });
    await modal.getByRole('button', { name: 'Nacional', exact: true }).click();
    assert.equal(await modal.getByRole('spinbutton', { name: /Duración del turno/ }).count(), 0);
    await modal.getByRole('radio', { name: 'Una vez' }).click();
    await modal.getByLabel('Fecha', { exact: true }).fill('2027-02-06');
    await modal.getByLabel('Salida: hora 1').fill('11:15');
    const programar = modal.getByRole('button', { name: 'Programar 1 salida', exact: true });
    assert(await programar.isDisabled());
    await modal.getByLabel(/Sin pasajeros/).check();
    assert(await programar.isEnabled(), 'el traslado vacío sigue disponible');
    await modal.getByLabel(/Sin pasajeros/).uncheck();
    await modal.getByRole('button', { name: 'Definir punto de salida' }).click();
    const editor = pagina.getByRole('dialog', { name: 'Editar ruta nacional' });
    await elegirLugar(pagina, editor, 'Terminal de salida', 'Terminal de Mérida');
    await editor.getByRole('button', { name: 'Solo ida' }).click();
    assert(await editor.getByRole('button', { name: 'Guardar cambios' }).isDisabled());
    await elegirLugar(pagina, editor, 'Terminal de salida de la vuelta', 'Terminal Central de Maracay');
    await editor.getByRole('button', { name: 'Guardar cambios' }).click();
    await modal.getByText('Terminal de Mérida', { exact: true }).waitFor();
    await modal.getByRole('radio', { name: 'Maracay → Mérida' }).click();
    await modal.getByText('Terminal Central de Maracay', { exact: true }).waitFor();
    assert.equal(await modal.getByLabel('Salida: hora 1').inputValue(), '11:15');
    await modal.getByRole('button', {name: 'Rampa', exact: true}).click();
    const elegirRampa = pagina.getByRole('dialog', {name: 'Elegir rampa'});
    assert.equal(await elegirRampa.getByText('Andén de ida').count(), 0);
    await pagina.keyboard.press('Escape');
    await elegirRampa.waitFor({state:'hidden'});
    assert.equal(await modal.getByLabel('Salida: hora 1').inputValue(), '11:15');
    await modal.getByRole('button', {name:'Rampa', exact:true}).click();
    await elegirRampa.getByRole('button', {name: 'Crear rampa'}).click();
    const crearRampa = pagina.getByRole('dialog', { name: 'Nueva rampa' });
    await crearRampa.getByLabel('Nombre de la rampa').fill('Andén 4');
    await crearRampa.getByRole('button', {name: 'Guardar rampa'}).click();
    await modal.getByText('Andén 4', {exact: true}).waitFor();
    await programar.click();
    const ficha = pagina.getByRole('article').filter({ hasText: 'Maracay → Mérida' });
    await ficha.getByText('Terminal Central de Maracay', { exact: true }).waitFor();
    assert.equal(altas.length, 0);
    assert.equal(series[0].salidas[0].rutaId, 'ruta-regreso');
    assert.equal(series[0].rampaId, 20);
    await ficha.getByRole('button', {name:'Cambiar rampa · Andén 4'}).click();
    const cambio = pagina.getByRole('dialog', {name:'Rampa de esta salida'});
    await cambio.getByRole('button', {name:'Rampa', exact:true}).click();
    await elegirRampa.getByRole('button', {name:'Andén 6'}).click();
    await cambio.getByRole('button', {name:'Guardar cambio'}).click();
    await ficha.getByRole('button', {name:'Cambiar rampa · Andén 6'}).waitFor();
    assert.deepEqual(cambiosRampa, [{id:'salida-1', rampaId:13}]);
  });

  for (const [modalidad, tipo, crear, titulo, ancho] of [
    ['Tour', 'tours', 'Crear ruta de tour', 'Nuevo tour', 1366],
    ['Extraurbana', 'extraurbano', 'Crear ruta extraurbana', 'Nueva ruta extraurbana', 390],
  ]) {
    await t.test(modalidad + ' desde el programador sin una ruta previa de ese tipo', async t => {
      const { pagina, altas, series } = await abrirEmpresa(t, navegador, origen, ancho);
      const programar = pagina.getByRole('dialog', { name: 'Programar salidas' });
      const tipos = programar.getByRole('group', { name: 'Tipo de salida' });
      await tipos.getByRole('button', { name: modalidad, exact: true }).click();
      await programar.getByRole('button', { name: crear, exact: true }).click();
      const editor = pagina.getByRole('dialog', { name: titulo });
      const ciudad = editor.getByPlaceholder('Escoge la ciudad');
      for (const [i, nombre] of ['Barinas', 'Socopó'].entries()) {
        await ciudad.nth(i).fill(nombre);
        await editor.getByRole('option', { name: nombre }).click();
      }
      await editor.getByRole('button', { name: /Ida y vuelta/ }).click();
      await editor.getByLabel('Horas', { exact: true }).fill('1');
      const guardar = editor.getByRole('button', { name: 'Guardar ruta', exact: true });
      if (tipo === 'tours') {
        assert.equal(await editor.getByRole('group', { name: 'Tarifa a bordo' }).count(), 0);
        await editor.getByLabel('Todos los puestos: precio de ida').fill('12.50');
      } else {
        assert.equal(await editor.getByLabel('Todos los puestos: precio de ida').count(), 0);
        await editor.getByRole('button', { name: /Agregar parada/ }).click();
        await elegirLugar(pagina, editor, 'Parada 1', 'Barinitas');
        await editor.getByRole('group', { name: 'Tarifa a bordo' }).getByRole('button', { name: 'Corto y largo' }).click();
        await editor.getByLabel('Pasaje corto (Bs)', { exact: true }).fill('15');
        assert(await guardar.isDisabled(), 'la tarifa por distancia requiere ambos importes');
        await editor.getByLabel('Pasaje largo (Bs)', { exact: true }).fill('25.50');
      }
      assert(await guardar.isDisabled(), 'se requiere la parada de embarque');
      if (tipo === 'tours') {
        await editor.getByRole('button', {name:'Parada de salida', exact:true}).click();
        await pagina.getByRole('dialog', {name:'Parada de salida', exact:true}).getByRole('button', {name:'Crear parada'}).click();
        const alta = editor.getByRole('region', {name:'Nuevo lugar de embarque'});
        await alta.getByLabel('Nombre de la parada').fill('Plaza del tour');
        await alta.getByRole('button', {name:'Guardar lugar'}).click();
      } else {
        await elegirLugar(pagina, editor, 'Parada de salida', 'Plaza Bolívar');
      }
      const nombreParada = tipo === 'tours' ? 'Plaza del tour' : 'Plaza Bolívar';
      await guardar.click();
      const ruta = programar.getByRole('combobox', { name: 'Ruta', exact: true });
      await ruta.waitFor();
      assert.equal(altas.length, 1);
      assert.equal(altas[0].tipoViaje, tipo);
      assert.equal(altas[0].origenLugarId, tipo === 'tours' ? 9 : 5);
      assert.deepEqual(altas[0].origenLugar, { nombre: nombreParada, lat: null, lng: null });
      assert.equal(altas[0].destinoLugar, null);
      await programar.getByText(nombreParada, { exact: true }).waitFor();
      assert.deepEqual(altas[0].tarifas, tipo === 'tours' ? [{ claseServicio: 'estandar', precioUsd: 12.5 }] : []);
      if (tipo === 'extraurbano') {
        assert.deepEqual([altas[0].tarifaBs, altas[0].tarifaLargaBs], [15, 25.5]);
        assert.deepEqual(altas[0].paradas, [{ nombre: 'Barinitas', lugarId: 6, ciudad: 'Barinas', orden: 1 }]);
      }
      await t.waitFor(async () => assert.equal(await ruta.inputValue(), 'ruta-2'));
      assert.equal(await tipos.getByRole('button', { name: modalidad }).getAttribute('aria-pressed'), 'true');
      assert.equal(await ruta.locator('option[value="ruta-nacional"]').count(), 0);
      await tipos.getByRole('button', { name: 'Nacional' }).click();
      await ruta.locator('option[value="ruta-nacional"]').waitFor({ state: 'attached' });
      assert.equal(await ruta.locator('option[value="ruta-2"]').count(), 0);
      await tipos.getByRole('button', { name: modalidad }).click();
      await ruta.selectOption('ruta-2');
      assert.equal(await programar.getByRole('radio', { name: 'Una vez' }).getAttribute('aria-checked'), 'true');
      await programar.getByLabel('Fecha', { exact: true }).fill('2027-02-04');
      await programar.getByLabel('Salida: hora 1').fill('09:30');
      await programar.getByRole('button', { name: crear, exact: true }).click();
      await editor.getByRole('button', { name: 'Cancelar', exact: true }).click();
      assert.equal(await ruta.inputValue(), 'ruta-2');
      assert.equal(await programar.getByLabel('Fecha', { exact: true }).inputValue(), '2027-02-04');
      assert.equal(await programar.getByLabel('Salida: hora 1').inputValue(), '09:30');
      await programar.getByRole('button', { name: 'Programar 1 salida', exact: true }).click();
      const ficha = pagina.getByRole('region', { name: 'Agenda de salidas' }).getByRole('article').filter({ hasText: 'Barinas → Socopó' });
      await ficha.getByText(modalidad, { exact: true }).waitFor();
      await ficha.getByText(nombreParada, { exact: true }).waitFor();
      if (tipo === 'extraurbano') await ficha.getByText('NFC o QR', { exact: true }).waitFor();
      assert.equal(series.length, 1);
      assert.deepEqual(series[0].salidas, [{ rutaId: 'ruta-2', fechaHoraSalida: '2027-02-04T13:30:00.000Z' }]);
      if (tipo === 'tours') {
        const menu = pagina.getByRole('complementary', {name:'Menú principal'});
        const pestana = nombre => pagina.locator('header').getByRole('button', {name:nombre, exact:true});
        await menu.locator('[data-guia="nav-/empresa/rutas"]').click();
        await pagina.getByRole('row').filter({hasText:nombreParada}).waitFor();
        await pestana('Lugares de embarque').click();
        await pagina.getByRole('row').filter({hasText:nombreParada}).getByRole('button', {name:'Editar'}).click();
        const editar = pagina.getByRole('dialog', {name:'Editar lugar'});
        await editar.getByLabel('Nombre de la parada').fill('Plaza nueva del tour');
        await editar.getByRole('button', {name:'Guardar lugar'}).click();
        await editar.waitFor({state:'hidden'});
        await pestana('Rutas').click();
        await pagina.getByRole('row').filter({hasText:'Plaza nueva del tour'}).waitFor();
        await menu.getByRole('button', {name:'Despacho', exact:true}).click();
        await pagina.getByRole('group', {name:'Período'}).getByRole('button', {name:'7 días'}).click();
        await ficha.getByText(nombreParada, {exact:true}).waitFor();
      }
    });
  }
});
