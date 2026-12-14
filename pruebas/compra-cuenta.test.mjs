import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { createServer } from 'vite';

const api = 'http://api.butaca.test';
const reloj = '2030-04-02T10:00:00-04:00';
const horaSalida = '2030-04-02T16:00:00-04:00';
const jwt = 'prueba.' + Buffer.from('{"exp":4102444800}').toString('base64url') + '.prueba';
const pasajero = { id: 81, documentId: 'cliente-prueba', username: 'viajera', nombreCorto: 'Ana Prueba', role: { type: 'cliente' } };
const empresas = { nacional: 'Línea Nacional de Prueba', extraurbano: 'Línea Regional de Prueba', tours: 'Excursiones de Prueba' };
const embarques = { nacional: 'Terminal de Genaro Méndez', extraurbano: 'Parada del Hospital Central', tours: 'Entrada al Parque Metropolitano' };
const piso = { numero: 1, nombre: 'Ejecutivo', claseServicio: 'ejecutivo', layout: { izquierda: 1, derecha: 1 }, filas: ['A'], asientoInicial: 1 };
const tasas = { bcv: 100, cop: 4000, vigenteDesde: reloj, serverTime: reloj };

// Los tres servicios comparten origen y destino. Solo el tipo de viaje permite separarlos.
const salidas = Object.entries(empresas).map(([tipoViaje, nombre], i) => ({
  documentId: 'salida-' + tipoViaje, fechaHoraSalida: horaSalida, fechaHoraLlegada: '2030-04-02T19:00:00-04:00',
  rampa: 'Rampa 2', estado: 'programada', preciosUsd: { ejecutivo: 10 },
  ruta: { id: i + 1, documentId: 'ruta-' + tipoViaje, codigo: 'R-' + i, nombre: 'Ruta ' + tipoViaje, tipoViaje,
    puntoEmbarque: { tipo: tipoViaje === 'nacional' ? 'terminal' : 'parada', nombre: embarques[tipoViaje], lat: 7.76, lng: -72.22 },
    origen: 'San Cristóbal', destino: 'Mérida', duracionMin: 180, distanciaKm: 200 },
  linea: { documentId: 'linea-' + tipoViaje, slug: tipoViaje, nombre },
  unidad: { documentId: 'unidad-' + tipoViaje, numero: 'U-' + i, marcaModelo: 'Autobús', configuracionAsientos: { pisos: [piso] } },
}));
const tour = salidas.find(s => s.ruta.tipoViaje === 'tours');
const tourPosterior = { ...tour, ruta: { ...tour.ruta, puntoEmbarque: undefined }, documentId: 'excursion-del-ocho', fechaHoraSalida: '2030-04-08T16:00:00-04:00',
  fechaHoraLlegada: '2030-04-08T19:00:00-04:00', linea: { ...tour.linea, nombre: 'Excursiones de la Sierra' } };
const otroDestino = { ...tour, documentId: 'excursion-a-valencia', fechaHoraSalida: '2030-04-04T16:00:00-04:00',
  fechaHoraLlegada: '2030-04-04T19:00:00-04:00', ruta: { ...tour.ruta, documentId: 'otra-ruta', destino: 'Valencia' } };
const nacionalPosterior = { ...salidas[0], documentId: 'nacional-del-diez', fechaHoraSalida: '2030-04-10T16:00:00-04:00',
  fechaHoraLlegada: '2030-04-10T19:00:00-04:00' };
const calendario = [...salidas, otroDestino, tourPosterior, nacionalPosterior];
const rutaUrbana = { documentId: 'circuito-prueba', nombre: 'Circuito del Mercado', linea: 'Busetas de Prueba',
  origen: 'Centro', destino: 'Mercado', paradas: 4, busetasEnCamino: 1, tarifaBs: 12, porTramos: false };
const segundaUrbana = { ...rutaUrbana, documentId: 'circuito-del-parque', nombre: 'Circuito del Parque',
  origen: 'El Valle', destino: 'Jardín Botánico' };

async function abrirCuenta(t, navegador, origen, ancho, rutasAdicionales = []) {
  const pagina = await navegador.newPage({ viewport: { width: ancho, height: 850 }, timezoneId: 'America/Caracas', serviceWorkers: 'block' });
  t.after(() => pagina.close());
  pagina.setDefaultTimeout(8000);
  await pagina.clock.setFixedTime(new Date(reloj));
  await pagina.addInitScript(({ jwt, pasajero }) => {
    localStorage.setItem('bel-auth', JSON.stringify({ state: { jwt, usuario: pasajero }, version: 0 }));
    sessionStorage.setItem('bel-aviso-instalar-cerrado', '1');
  }, { jwt, pasajero });

  const consultas = [], reservas = [], emisiones = [], inesperadas = [];
  let boleto;
  await pagina.route('**/*', async (interceptada) => {
    const peticion = interceptada.request();
    const url = new URL(peticion.url());
    if (!url.pathname.startsWith('/api/')) return url.origin === origen ? interceptada.continue() : interceptada.abort();
    const ruta = url.pathname;
    const metodo = peticion.method();
    const respuesta = (data) => interceptada.fulfill({ json: { data } });
    const parametros = url.searchParams;
    if (url.origin === api && metodo === 'GET') {
      if (ruta === '/api/tasas/vigentes') return respuesta(tasas);
      if (ruta === '/api/wallet') return respuesta({ saldoBs: 2000, movimientos: [] });
      if (ruta === '/api/mis-boletos') return respuesta(boleto ? [boleto] : []);
      if (ruta === '/api/mis-pasajes') return respuesta({ boletos: boleto ? [boleto] : [], abordo: [], siguientePagina: null });
      if (ruta === '/api/ajustes/datos-pago') return respuesta({});
      if (ruta === '/api/urbano/rutas') {
        if (parametros.get('vista') !== 'catalogo') return respuesta([rutaUrbana]);
        if (!parametros.has('cursor')) return respuesta({ rutas: [rutaUrbana], siguienteCursor: 817 });
        if (parametros.get('cursor') === '817') return respuesta({ rutas: [segundaUrbana], siguienteCursor: null });
      }
      if (ruta === '/api/rutas' || ruta === '/api/salidas') {
        const esSalida = ruta === '/api/salidas';
        const tipo = parametros.get(esSalida ? 'filters[ruta][tipoViaje][$eq]' : 'filters[tipoViaje][$eq]');
        consultas.push({ ruta, tipo });
        const porTipo = calendario.filter(s => !tipo || s.ruta.tipoViaje === tipo);
        if (!esSalida) {
          const rutas = [...porTipo.map(s => s.ruta), ...rutasAdicionales.filter(r => !tipo || r.tipoViaje === tipo)];
          if (parametros.get('vista') === 'trayectos') {
            const pares = rutas.map(({ origen, destino }) => ({ origen, destino }));
            return respuesta([...new Map(pares.map(par => [JSON.stringify(par), par])).values()]);
          }
          return respuesta([...new Map(rutas.map(r => [r.documentId, r])).values()]);
        }
        const desde = parametros.get('filters[fechaHoraSalida][$gte]');
        const hasta = parametros.get('filters[fechaHoraSalida][$lte]');
        const origen = parametros.get('filters[ruta][origen][$eq]');
        const destino = parametros.get('filters[ruta][destino][$eq]');
        const filtradas = porTipo.filter(s => (!origen || s.ruta.origen === origen) && (!destino || s.ruta.destino === destino) &&
          (!desde || Date.parse(s.fechaHoraSalida) >= Date.parse(desde)) && (!hasta || Date.parse(s.fechaHoraSalida) <= Date.parse(hasta)));
        return respuesta(filtradas.slice(0, Number(parametros.get('pagination[pageSize]') ?? 50)));
      }
      if (ruta === '/api/salidas/ocupacion') return respuesta(Object.fromEntries((parametros.get('ids') ?? '').split(',').map(id => [id, 1])));
      const salida = calendario.find(s => ruta === '/api/salidas/' + s.documentId + '/mapa-asientos');
      if (salida) return respuesta({
        salida, pisos: [{ ...piso, totalAsientos: 2, filas: [{ fila: 'A',
          izquierda: [{ id: '01', estado: 'ocupado' }], derecha: [{ id: '02', estado: 'libre' }] }] }],
        preciosUsd: salida.preciosUsd, recargosUsd: { tasaTerminal: 0, seguro: 0 },
        resumen: { total: 2, libres: 1, ocupados: 1, reservados: 0 }, tasas, serverTime: reloj,
      });
      if (boleto && ruta === '/api/boletos/codigo/' + boleto.qrId && peticion.headers().authorization === 'Bearer ' + jwt) return respuesta(boleto);
    }
    if (url.origin === api && metodo === 'POST' && peticion.headers().authorization === 'Bearer ' + jwt) {
      if (ruta === '/api/reservas') {
        reservas.push(peticion.postDataJSON());
        return respuesta({ ok: true, token: 'reserva-prueba', expiraEn: '2030-04-02T10:10:00-04:00', ttlSegundos: 600, serverTime: reloj });
      }
      if (ruta === '/api/boletos/emitir') {
        const cuerpo = peticion.postDataJSON();
        emisiones.push(cuerpo);
        const salida = calendario.find(s => s.documentId === reservas.at(-1)?.salidaId);
        const [viajero] = cuerpo.pasajeros;
        boleto = { documentId: 'boleto-prueba', folio: 'QA-00021', qrId: 'qr-prueba', qr: 'qr-firmado-de-prueba',
          estado: 'emitido', estadoPago: 'verificado', asientoId: viajero.asientoId, piso: 1, claseServicio: 'ejecutivo',
          pasajeroNombre: viajero.nombre, pasajeroDocumento: viajero.documento, equipajePiezas: 1, totalUsd: 10,
          monedaPago: 'BS', montoCobrado: 1000, linea: salida.linea, salida };
        return respuesta({ ok: true, boletos: [boleto], resumen: { cantidad: 1, totalUsd: 10 } });
      }
    }
    inesperadas.push(metodo + ' ' + ruta);
    return interceptada.fulfill({ status: 404, json: { error: { message: 'ruta_no_simulada' } } });
  });
  t.after(() => assert.deepEqual(inesperadas, [], 'todas las peticiones API deben pertenecer a este escenario'));
  await pagina.goto(origen + '/cuenta');
  return { pagina, consultas, reservas, emisiones };
}

const modalidades = p => p.getByRole('group', { name: 'Tipo de viaje' });
const modalidad = (p, nombre) => modalidades(p).getByRole('button', { name: nombre, exact: true });
const resultado = (p, empresa) => p.getByRole('button', { name: new RegExp(empresa) });
const campoTrayecto = (p, nombre) => p.getByRole('combobox', { name: nombre, exact: true });
const opcionTrayecto = (p, nombre) => p.getByRole('option', { name: nombre, exact: true });
async function elegirCiudad(pagina, campo, ciudad) {
  await campoTrayecto(pagina, campo).click();
  const origen = campo === 'Desde' || campo === 'Origen';
  await pagina.getByLabel(origen ? 'Buscar origen' : 'Buscar destino', { exact: true }).fill(ciudad);
  await opcionTrayecto(pagina, ciudad).click();
}
const otraFecha = p => p.getByRole('button', { name: /^Otra fecha/i });
const dialogoFechas = p => p.getByRole('dialog', { name: 'Fecha del viaje' });
const dia = (dialogo, fecha) => dialogo.getByRole('button', { name: new RegExp('\\b' + fecha + '\\b', 'i') });

test('comprar desde la cuenta del pasajero', async (t) => {
  const cacheDir = await mkdtemp(join(tmpdir(), 'butaca-compra-cuenta-'));
  const servidor = await createServer({
    root: fileURLToPath(new URL('../', import.meta.url)), cacheDir, server: { host: '127.0.0.1', port: 0, hmr: false },
    define: { 'import.meta.env.VITE_API_URL': JSON.stringify(api) }, logLevel: 'error',
  });
  t.after(async () => { await servidor.close(); await rm(cacheDir, { recursive: true, force: true }); });
  await servidor.listen();
  const origen = 'http://127.0.0.1:' + servidor.httpServer.address().port;
  const navegador = await chromium.launch();
  t.after(() => navegador.close());

  for (const ancho of [320, 1440]) {
    await t.test('abre la cámara en un toque desde el menú del pasajero a ' + ancho + ' px', async t => {
      const { pagina } = await abrirCuenta(t, navegador, origen, ancho);
      const menu = pagina.getByRole(ancho === 320 ? 'navigation' : 'complementary', { name: 'Menú principal' });
      const acceso = menu.getByRole('button', { name: 'Pagar pasaje', exact: true });
      await acceso.waitFor();
      if (ancho === 320) {
        const caja = await acceso.boundingBox();
        assert(Math.abs(caja.x + caja.width / 2 - ancho / 2) < 2, 'el acceso QR queda en el centro de la barra');
        assert(await menu.evaluate(el => el.scrollWidth <= el.clientWidth), 'el menú cabe sin desplazarse');
      }
      await pagina.evaluate(() => {
        window.solicitudesDeCamara = 0;
        navigator.mediaDevices.getUserMedia = async ({ video }) => {
          if (video) window.solicitudesDeCamara++;
          throw new DOMException('Permiso de prueba denegado', 'NotAllowedError');
        };
      });
      await acceso.click();
      await pagina.waitForURL(origen + '/pagar');
      await pagina.waitForFunction(() => window.solicitudesDeCamara > 0);
      assert.equal(await acceso.getAttribute('aria-current'), 'page');
      const saldo = pagina.getByRole('link', { name: /Mi saldo Bs 2\.000,00/i });
      await saldo.waitFor();
      assert.equal(await saldo.getAttribute('href'), '/cuenta/saldo');
      const reintentar = pagina.getByRole('button', { name: /volver a abrir la cámara/i });
      await reintentar.waitFor();
      if (ancho === 320) {
        await pagina.setViewportSize({ width: 320, height: 480 });
        const [balance, boton, barra] = await Promise.all([saldo.boundingBox(), reintentar.boundingBox(), menu.boundingBox()]);
        assert(Math.abs(balance.x + balance.width / 2 - 160) < 2, 'el saldo queda centrado');
        assert(boton.y + boton.height < barra.y, 'el reintento queda por encima del menú inferior');
        assert(await pagina.evaluate(() => document.scrollingElement.scrollHeight <= innerHeight), 'la pantalla cabe sin scroll');
      }
      const intentos = await pagina.evaluate(() => window.solicitudesDeCamara);
      await reintentar.click();
      await pagina.waitForFunction(previos => window.solicitudesDeCamara > previos, intentos);
    });
  }

  await t.test('el saldo y la cámara activa caben por encima de la barra con distintas alturas', async t => {
    const { pagina } = await abrirCuenta(t, navegador, origen, 360);
    await pagina.evaluate(() => {
      navigator.mediaDevices.getUserMedia = async () => {
        const canvas = document.createElement('canvas');
        canvas.getContext('2d').fillRect(0, 0, canvas.width, canvas.height);
        return canvas.captureStream(12);
      };
    });
    const menu = pagina.getByRole('navigation', { name: 'Menú principal' });
    await menu.getByRole('button', { name: 'Pagar pasaje' }).click();
    const camara = pagina.locator('main video');
    await camara.waitFor();
    const saldo = pagina.getByRole('link', { name: /Mi saldo Bs 2\.000,00/i });
    await saldo.waitFor();

    for (const [width, height] of [[390, 760], [360, 540], [667, 320]]) {
      await pagina.setViewportSize({ width, height });
      const [balance, visor, barra] = await Promise.all([saldo.boundingBox(), camara.boundingBox(), menu.boundingBox()]);
      assert(Math.abs(balance.x + balance.width / 2 - width / 2) < 2);
      assert(balance.y + balance.height <= visor.y);
      assert(visor.height > 0 && visor.y + visor.height < barra.y, 'toda la cámara queda encima del menú');
      assert(await pagina.evaluate(() => document.scrollingElement.scrollHeight <= innerHeight));
    }
  });

  await t.test('Mi saldo reúne los métodos de pago y los comparte con la recarga', async t => {
    const { pagina } = await abrirCuenta(t, navegador, origen, 1440);
    let metodos = [];
    const guardados = [];
    await pagina.route(api + '/api/ajustes/pago-movil', r => r.fulfill({ json: { data: { banco: 'Banesco', telefono: '04145550000', documento: 'J123456789' } } }));
    await pagina.route(url => url.origin === api && /^\/api\/metodos-pago(?:\/|$)/.test(url.pathname), r => {
      switch (r.request().method()) {
        case 'POST': {
          const metodo = { ...r.request().postDataJSON(), documentId: 'metodo-prueba' };
          guardados.push(r.request().postDataJSON());
          metodos = [metodo];
          return r.fulfill({ json: { data: { documentId: metodo.documentId } } });
        }
        case 'DELETE':
          metodos = [];
          return r.fulfill({ json: { data: { eliminado: true } } });
        default:
          return r.fulfill({ json: { data: metodos } });
      }
    });

    const menu = pagina.getByRole('complementary', { name: 'Menú principal' });
    assert.equal(await menu.getByRole('button', { name: 'Métodos de pago', exact: true }).count(), 0);
    await menu.getByRole('button', { name: 'Mi saldo', exact: true }).click();
    const panel = pagina.getByRole('region', { name: 'Métodos de pago', exact: true });
    await panel.getByText('Aún no has guardado un método de pago.').waitFor();

    await pagina.setViewportSize({ width: 360, height: 740 });
    await pagina.getByRole('button', { name: 'Recargar saldo', exact: true }).click();
    const recarga = pagina.getByRole('dialog', { name: 'Recargar saldo' });
    await recarga.getByRole('button', { name: 'Ir a métodos de pago' }).click();
    await recarga.waitFor({ state: 'hidden' });
    assert(await panel.evaluate(el => el === document.activeElement));
    assert.equal(new URL(pagina.url()).pathname, '/cuenta/saldo');

    await panel.getByRole('button', { name: 'Agregar método de pago' }).click();
    const alias = panel.getByLabel(/Alias/);
    await alias.fill('Pago móvil personal');
    await panel.getByLabel('Banco', { exact: true }).fill('Banesco');
    await panel.getByLabel('Teléfono asociado').fill('04145550123');
    await panel.getByRole('button', { name: 'Guardar', exact: true }).click();
    await panel.getByRole('rowheader', { name: /^Pago móvil personal/ }).waitFor();
    assert.equal(guardados[0].predeterminado, true);

    await panel.getByRole('button', { name: 'Editar' }).click();
    await alias.fill('Mi Pago Móvil');
    await panel.getByRole('button', { name: 'Guardar', exact: true }).click();
    await panel.getByRole('rowheader', { name: /^Mi Pago Móvil/ }).waitFor();
    assert.equal(guardados[1].documentId, 'metodo-prueba');

    await pagina.getByRole('button', { name: 'Recargar saldo', exact: true }).click();
    const desde = recarga.getByRole('combobox', { name: 'Pagaste desde' });
    assert.equal(await desde.inputValue(), 'metodo-prueba');
    await recarga.getByRole('button', { name: 'Cancelar', exact: true }).click();
    await panel.getByRole('button', { name: 'Eliminar' }).click();
    await panel.getByText('Aún no has guardado un método de pago.').waitFor();
    assert(await pagina.evaluate(() => document.documentElement.scrollWidth <= innerWidth));

    await pagina.goto(origen + '/cuenta/metodos');
    await pagina.waitForURL(origen + '/cuenta/saldo#metodos-de-pago');
    await panel.waitFor();
  });

  await t.test('Mis pasajes reúne boletos y cobros a bordo y permite filtrar por tipo', async t => {
    const { pagina } = await abrirCuenta(t, navegador, origen, 320);
    const boletos = salidas.map(salida => ({
      salida, qrId: salida.documentId, folio: 'Folio ' + salida.ruta.tipoViaje,
      estado: 'emitido', estadoPago: 'verificado', pasajeroNombre: 'Ana', asientoId: '01', linea: salida.linea,
    }));
    const urbano = { documentId: 'urbano-tarjeta', tipoViaje: 'urbano', medio: 'nfc', ruta: 'Barrio Obrero',
      fecha: reloj, unidad: '23', linea: 'Busetas de Prueba', montoBs: 200, origen: 'Centro', destino: 'Terminal',
      lugarPago: { lat: 7.76, lng: -72.23, paradaCercana: 'Plaza Sucre' } };
    const extraurbano = { ...urbano, documentId: 'extraurbano-qr', tipoViaje: 'extraurbano', medio: 'qr', ruta: 'La Fría', lugarPago: null, cantidad: 3, montoBs: 600 };
    const anterior = { ...urbano, documentId: 'urbano-anterior', ruta: 'Ruta anterior', lugarPago: null };

    await pagina.route(api + '/api/mis-pasajes?*', r => {
      const params = new URL(r.request().url()).searchParams;
      const tipo = params.get('tipo');
      if (params.get('pagina') === '2') return r.fulfill({ json: { data: {
        boletos: [], abordo: [anterior], siguientePagina: null,
      } } });
      return r.fulfill({ json: { data: {
        boletos: boletos.filter(b => !tipo || b.salida.ruta.tipoViaje === tipo),
        abordo: [urbano, extraurbano].filter(p => !tipo || p.tipoViaje === tipo),
        siguientePagina: !tipo || tipo === 'urbano' ? 2 : null,
      } } });
    });
    await pagina.getByRole('navigation', { name: 'Menú principal' }).getByRole('button', { name: 'Mis pasajes' }).click();
    await pagina.getByRole('heading', { name: 'Mis pasajes', exact: true }).waitFor();
    const filtros = pagina.getByRole('group', { name: 'Tipo de pasaje' });
    const abordo = pagina.getByRole('table', { name: 'Pasajes a bordo' });
    const electronicos = pagina.getByRole('table', { name: 'Próximos viajes' });
    await abordo.getByText('Tarjeta Butaca', { exact: true }).waitFor();
    await abordo.getByRole('row').filter({ hasText: 'La Fría' }).getByText('3 pasajes', { exact: true }).waitFor();
    await pagina.getByRole('heading', { name: 'Pasajes a bordo 4', exact: true }).waitFor();
    const lugarPago = abordo.getByRole('link', { name: 'Cerca de Plaza Sucre' });
    assert.equal(await lugarPago.getAttribute('href'), 'https://www.google.com/maps/search/?api=1&query=7.76,-72.23');
    assert.equal(await abordo.getByText(/Bs 200|Importe/).count(), 0);
    assert.equal(await electronicos.getByRole('link', { name: /Ver boleto/ }).count(), 3);
    assert(await pagina.evaluate(() => document.documentElement.scrollWidth <= innerWidth));

    await filtros.getByRole('button', { name: 'Urbanos', exact: true }).click();
    await abordo.getByRole('rowheader', { name: /^Barrio Obrero/ }).waitFor();
    assert.equal(await abordo.getByRole('rowheader', { name: /^La Fría/ }).count(), 0);
    assert.equal(await electronicos.count(), 0);
    await pagina.getByRole('button', { name: 'Ver más pasajes' }).click();
    await abordo.getByRole('rowheader', { name: /^Ruta anterior/ }).waitFor();
    await abordo.getByText('Sin ubicación registrada', { exact: true }).waitFor();
    assert.equal(await abordo.getByRole('rowheader', { name: /^Barrio Obrero/ }).count(), 1);

    await filtros.getByRole('button', { name: 'Extraurbanos', exact: true }).click();
    await abordo.getByRole('rowheader', { name: /^La Fría/ }).waitFor();
    await electronicos.getByRole('link', { name: /Ver boleto Folio extraurbano/ }).waitFor();
    assert.equal(await abordo.getByText('Lugar de pago', { exact: true }).count(), 0);
    assert.equal(await abordo.getByRole('rowheader', { name: /^Barrio Obrero/ }).count(), 0);
    for (const [nombre, tipo] of [['Nacionales', 'nacional'], ['Tours', 'tours']]) {
      await filtros.getByRole('button', { name: nombre, exact: true }).click();
      await electronicos.getByRole('link', { name: new RegExp('Ver boleto Folio ' + tipo) }).waitFor();
      assert.equal(await electronicos.getByRole('link', { name: /Ver boleto/ }).count(), 1);
      assert.equal(await abordo.count(), 0);
    }
  });

  await t.test('en móvil separa las salidas por modalidad y lleva al escáner de la buseta', async t => {
    const { pagina, consultas, reservas, emisiones } = await abrirCuenta(t, navegador, origen, 390);
    await modalidades(pagina).waitFor();
    for (const nombre of ['Urbano', 'Extraurbano', 'Nacional', 'Tours']) {
      const boton = modalidad(pagina, nombre);
      const caja = await boton.boundingBox();
      assert(caja && caja.width > 0 && caja.x >= 0 && caja.x + caja.width <= 390, nombre + ' debe verse en el teléfono');
    }
    assert.equal(await modalidad(pagina, 'Nacional').getAttribute('aria-pressed'), 'true');
    for (const [nombre, tipo] of [['Nacional', 'nacional'], ['Extraurbano', 'extraurbano'], ['Tours', 'tours']]) {
      await modalidad(pagina, nombre).click();
      const tarjeta = resultado(pagina, empresas[tipo]);
      await tarjeta.getByText(embarques[tipo], { exact: true }).waitFor();
      assert.match(await tarjeta.innerText(), tipo === 'nacional' ? /Terminal de salida/ : /Parada de salida/);
      assert.equal(await modalidad(pagina, nombre).getAttribute('aria-pressed'), 'true');
      for (const [otro, empresa] of Object.entries(empresas)) {
        if (otro !== tipo) assert.equal(await resultado(pagina, empresa).count(), 0);
      }
      for (const ruta of ['/api/rutas', '/api/salidas']) {
        assert(consultas.some(c => c.ruta === ruta && c.tipo === tipo), 'el catálogo debe filtrar ' + ruta + ' por ' + tipo);
      }
    }
    const fechas = dialogoFechas(pagina);
    const sinSalidas = pagina.getByRole('heading', { name: 'No hay salidas para esta búsqueda' });
    const verPosterior = pagina.getByRole('button', { name: /^Ver salidas del / });
    await elegirCiudad(pagina, 'Desde', 'San Cristóbal');
    await elegirCiudad(pagina, 'Hasta', 'Mérida');
    await otraFecha(pagina).click();
    await dia(fechas, '3 de abril de 2030').click();
    await fechas.waitFor({ state: 'hidden' });
    await sinSalidas.waitFor();
    await verPosterior.click();
    await resultado(pagina, tourPosterior.linea.nombre).getByText('Por confirmar', { exact: true }).waitFor();
    assert.match(await otraFecha(pagina).innerText(), /8.*abr/i);
    assert.equal(await modalidad(pagina, 'Tours').getAttribute('aria-pressed'), 'true');
    await otraFecha(pagina).click();
    const [proxima] = await Promise.all([
      pagina.waitForResponse(res => {
        const url = new URL(res.url());
        return url.pathname === '/api/salidas' && url.searchParams.get('filters[fechaHoraSalida][$gte]')?.startsWith('2030-04-10');
      }),
      dia(fechas, '9 de abril de 2030').click(),
    ]);
    assert.deepEqual((await proxima.json()).data, [], 'la salida nacional del 10 no corresponde al filtro de Tours');
    await sinSalidas.waitFor();
    assert.equal(await verPosterior.count(), 0);
    assert.equal(await resultado(pagina, empresas.tours).count(), 0);
    await modalidad(pagina, 'Urbano').click();
    await pagina.getByRole('heading', { name: rutaUrbana.nombre }).waitFor();
    await elegirCiudad(pagina, 'Desde', segundaUrbana.origen);
    await elegirCiudad(pagina, 'Hasta', segundaUrbana.destino);
    await pagina.getByRole('heading', { name: segundaUrbana.nombre }).waitFor();
    const tarjetaUrbana = pagina.getByRole('listitem').filter({ hasText: segundaUrbana.nombre });
    assert.equal(await tarjetaUrbana.locator('dt').first().innerText(), 'Desde');
    assert.equal(await tarjetaUrbana.locator('dd').first().innerText(), 'El Valle');
    assert.equal(await pagina.getByRole('heading', { name: rutaUrbana.nombre }).count(), 0);
    assert.equal(await pagina.getByRole('button', { name: /Ver puestos/i }).count(), 0);
    assert.equal(await pagina.getByRole('heading', { name: 'Pagar al subir', exact: true }).count(), 0);
    const menu = pagina.getByRole('navigation', { name: 'Menú principal' });
    const escanear = menu.getByRole('button', { name: 'Pagar pasaje', exact: true });
    await escanear.click();
    await pagina.waitForURL(origen + '/pagar');
    await pagina.getByRole('heading', { name: 'Pagar pasaje' }).waitFor();
    await pagina.goBack();
    await modalidades(pagina).waitFor();
    assert.equal(await modalidad(pagina, 'Urbano').getAttribute('aria-pressed'), 'true');
    assert.deepEqual(reservas, []);
    assert.deepEqual(emisiones, []);
  });

  await t.test('busca en todo el catálogo y actualiza los destinos al cambiar de origen', async t => {
    const rutas = Array.from({ length: 220 }, (_, i) => ({
      ...salidas[0].ruta, documentId: 'ruta-grande-' + i, origen: 'Terminal ' + i, destino: 'Parada ' + i,
    }));
    rutas.push({ ...salidas[0].ruta, documentId: 'ruta-de-oriente', origen: 'Zaraza', destino: 'Cumaná' });
    const { pagina } = await abrirCuenta(t, navegador, origen, 320, rutas);
    await resultado(pagina, empresas.nacional).waitFor();
    const desde = campoTrayecto(pagina, 'Desde'), hasta = campoTrayecto(pagina, 'Hasta');
    const lista = pagina.getByRole('listbox');
    const buscarOrigen = pagina.getByLabel('Buscar origen', { exact: true });
    const buscarDestino = pagina.getByLabel('Buscar destino', { exact: true });

    await desde.focus();
    await pagina.keyboard.press('Enter');
    await buscarOrigen.waitFor();
    assert(await buscarOrigen.evaluate(el => el === document.activeElement));
    const marco = await lista.boundingBox();
    assert(marco && marco.x >= 0 && marco.x + marco.width <= 320 && marco.height < 850, 'la lista cabe en el teléfono');
    await pagina.keyboard.press('End');
    await opcionTrayecto(pagina, 'Zaraza').waitFor();
    assert.equal(await buscarOrigen.getAttribute('aria-activedescendant'), await opcionTrayecto(pagina, 'Zaraza').getAttribute('id'));
    await buscarOrigen.fill('CRISTOBAL');
    await opcionTrayecto(pagina, 'San Cristóbal').waitFor();
    await pagina.keyboard.press('ArrowDown');
    await pagina.keyboard.press('Enter');
    await lista.waitFor({ state: 'hidden' });
    assert.match(await desde.innerText(), /San Cristóbal/);
    await elegirCiudad(pagina, 'Hasta', 'Mérida');

    await desde.click();
    await buscarOrigen.fill('ciudad inexistente');
    await pagina.getByRole('dialog').getByRole('status').filter({ hasText: /sin coincidencias/i }).waitFor();
    assert.equal(await lista.getByRole('option').count(), 0);
    await pagina.keyboard.press('Escape');
    await lista.waitFor({ state: 'hidden' });
    assert(await desde.evaluate(el => el === document.activeElement));
    assert.match(await desde.innerText(), /San Cristóbal/);
    assert.match(await hasta.innerText(), /Mérida/);

    await desde.click();
    await buscarOrigen.fill('zara');
    await opcionTrayecto(pagina, 'Zaraza').click();
    assert.match(await hasta.innerText(), /Todos los destinos/);
    await hasta.click();
    assert.equal(await opcionTrayecto(pagina, 'Mérida').count(), 0);
    await buscarDestino.fill('cumANA');
    await opcionTrayecto(pagina, 'Cumaná').click();
    assert.match(await hasta.innerText(), /Cumaná/);
    await elegirCiudad(pagina, 'Desde', 'Todos los orígenes');
    assert.match(await desde.innerText(), /Todos los orígenes/);
    assert.match(await hasta.innerText(), /Todos los destinos/);
  });

  await t.test('en el catálogo público cada selector actualiza su filtro en la URL', async t => {
    const { pagina } = await abrirCuenta(t, navegador, origen, 1440);
    const inicial = new URL('/salidas', origen);
    inicial.search = new URLSearchParams({ origen: 'San Cristóbal', destino: 'Mérida', fecha: '2030-04-02' });
    await pagina.goto(inicial.href);
    const desde = campoTrayecto(pagina, 'Origen'), hasta = campoTrayecto(pagina, 'Destino');
    assert.match(await hasta.innerText(), /Mérida/);
    await hasta.click();
    await pagina.getByLabel('Buscar destino', { exact: true }).fill('valen');
    await opcionTrayecto(pagina, 'Valencia').click();
    await pagina.waitForURL(url => url.searchParams.get('destino') === 'Valencia');
    assert.equal(new URL(pagina.url()).searchParams.get('origen'), 'San Cristóbal');
    await elegirCiudad(pagina, 'Origen', 'Todos los orígenes');
    await pagina.waitForURL(url => !url.searchParams.has('origen'));
    assert.match(await hasta.innerText(), /Valencia/);
    assert.equal(new URL(pagina.url()).searchParams.get('fecha'), '2030-04-02');
    await pagina.goBack();
    assert.match(await desde.innerText(), /San Cristóbal/);
    assert.match(await hasta.innerText(), /Valencia/);
  });

  await t.test('el calendario permite explorar y cancelar con teclado o elegir una fecha en el teléfono', async t => {
    const { pagina } = await abrirCuenta(t, navegador, origen, 1440);
    const abrir = otraFecha(pagina);
    const modal = dialogoFechas(pagina);
    await abrir.focus();
    await pagina.keyboard.press('Enter');
    await modal.waitFor();
    assert(await dia(modal, '1 de abril de 2030').isDisabled(), 'ayer no se puede elegir');
    const hoy = dia(modal, '2 de abril de 2030');
    assert(await hoy.evaluate(el => el === document.activeElement));
    await pagina.keyboard.press('ArrowLeft');
    assert(await hoy.evaluate(el => el === document.activeElement), 'la navegación se detiene en la fecha mínima');
    await pagina.keyboard.press('ArrowRight');
    assert(await dia(modal, '3 de abril de 2030').evaluate(el => el === document.activeElement));
    await pagina.keyboard.press('Escape');
    await modal.waitFor({ state: 'hidden' });
    assert(await abrir.evaluate(el => el === document.activeElement));
    assert.equal(await pagina.getByRole('button', { name: /^Hoy\b/ }).getAttribute('aria-pressed'), 'true');

    await pagina.setViewportSize({ width: 320, height: 568 });
    await abrir.click();
    const siguiente = modal.getByRole('button', { name: /mes siguiente/i });
    await siguiente.click();
    const primeroDeMayo = dia(modal, '1 de mayo de 2030');
    await primeroDeMayo.waitFor();
    const marco = await modal.boundingBox();
    assert(marco.x >= 0 && marco.x + marco.width <= 320, 'el calendario cabe en el teléfono');
    assert(await modal.evaluate(el => el.scrollWidth <= el.clientWidth), 'el mes se puede leer sin desplazamiento horizontal');
    await primeroDeMayo.click();
    await modal.waitFor({ state: 'hidden' });
    assert.match(await abrir.innerText(), /1.*may/i);
    await abrir.click();
    assert(await primeroDeMayo.evaluate(el => el === document.activeElement), 'al volver a abrir se muestra la fecha elegida');
    await modal.getByRole('combobox', { name: 'Año', exact: true }).selectOption('2032');
    await modal.getByRole('combobox', { name: 'Mes', exact: true }).selectOption('2');
    await dia(modal, '29 de febrero de 2032').focus();
    await pagina.keyboard.press('Enter');
    await modal.waitFor({ state: 'hidden' });
    assert.match(await abrir.innerText(), /29.*feb/i);
  });

  for (const [etiqueta, tipo, ancho] of [['Nacional', 'nacional', 1440], ['Tours', 'tours', 1180]]) {
    await t.test('en escritorio compra ' + etiqueta + ' y emite su boleto con el saldo de la cuenta', async t => {
      const { pagina, reservas, emisiones } = await abrirCuenta(t, navegador, origen, ancho);
      await modalidad(pagina, etiqueta).click();
      await resultado(pagina, empresas[tipo]).click();
      const puesto = nombre => pagina.getByRole('button', { name: nombre, exact: true });
      assert(await puesto('Puesto 01 (ocupado)').isDisabled());
      await puesto('Puesto 02').click();
      const botonPago = puesto('Pagar boleto');
      if (ancho === 1440) {
        const asiento = await puesto('Puesto 02 (seleccionado)').boundingBox();
        const confirmar = await botonPago.boundingBox();
        assert(confirmar.x > asiento.x + asiento.width, 'el resumen de la selección aprovecha la columna lateral');
      }
      await botonPago.click();
      await pagina.waitForURL(origen + '/checkout');
      await pagina.getByRole('heading', { name: 'Datos de los pasajeros' }).waitFor();
      await pagina.getByText(etiqueta, { exact: true }).waitFor();
      await pagina.getByRole('article', { name: 'Boleto electrónico' }).getByText(embarques[tipo], { exact: true }).waitFor();
      assert.deepEqual(reservas, [{ salidaId: 'salida-' + tipo, asientos: ['02'] }]);
      const nombre = pagina.getByLabel('Nombre y apellido', { exact: true });
      assert.equal(await nombre.inputValue(), pasajero.nombreCorto);
      const resumen = await pagina.getByRole('article', { name: 'Boleto electrónico' }).boundingBox();
      const campo = await nombre.boundingBox();
      assert(resumen.x > campo.x + campo.width, 'el comprobante se ve al lado del formulario en laptop');
      const pagar = pagina.getByRole('button', { name: /Pagar .* con mi saldo/ });
      assert(await pagar.isDisabled(), 'el documento es obligatorio');
      await pagina.getByLabel('Cédula o pasaporte', { exact: true }).fill('QA-000001');
      await pagar.click();
      await pagina.waitForURL(origen + '/boleto/qr-prueba');
      await pagina.getByText('Pagado', { exact: true }).waitFor();
      await pagina.getByText(etiqueta, { exact: true }).waitFor();
      await pagina.getByRole('article', { name: 'Boleto electrónico' }).getByText(embarques[tipo], { exact: true }).waitFor();
      assert.equal(await pagina.getByRole('article').getByText(/^Rampa 2$/).count(), tipo === 'nacional' ? 1 : 0);
      assert.equal(await pagina.getByRole('link', { name: 'Ver en el mapa' }).getAttribute('href'), 'https://www.google.com/maps/search/?api=1&query=7.76,-72.22');
      await pagina.getByText('QA-00021', { exact: true }).waitFor();
      await pagina.getByText('Presenta este código al abordar', { exact: true }).waitFor();
      assert.equal(emisiones.length, 1);
      assert.deepEqual(emisiones[0].pago, { metodoPago: 'wallet', monedaPago: 'BS' });
      assert.equal(emisiones[0].reservaToken, 'reserva-prueba');
      assert.deepEqual(emisiones[0].pasajeros.map(({ asientoId, nombre, documento }) => ({ asientoId, nombre, documento })),
        [{ asientoId: '02', nombre: pasajero.nombreCorto, documento: 'QA-000001' }]);
      await pagina.getByRole('main').getByRole('button', { name: 'Mis pasajes', exact: true }).click();
      const boleto = pagina.getByRole('link', { name: /Ver boleto QA-00021/ });
      await boleto.waitFor();
      const fila = pagina.getByRole('table', { name: 'Próximos viajes' }).locator('tbody tr').first();
      await fila.getByText(embarques[tipo], { exact: true }).waitFor();
      assert.equal(await fila.evaluate(el => getComputedStyle(el).display), 'table-row');
      await pagina.setViewportSize({ width: 360, height: 780 });
      assert.equal(await fila.evaluate(el => getComputedStyle(el).display), 'grid');
      assert(await pagina.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      await boleto.click();
      await pagina.getByText('Presenta este código al abordar', { exact: true }).waitFor();
    });
  }
});
