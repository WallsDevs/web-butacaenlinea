import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { chromium } from 'playwright';
import { createServer } from 'vite';

const api = 'http://urbano.butaca.test';
const linea = { documentId: 'linea-urbana', nombre: 'Línea de prueba', slug: 'linea-urbana' };
const unidad = { documentId: 'unidad-24', numero: '24' };
const paradas = [
  { orden: 1, nombre: 'Plaza', lat: 7.77, lng: -72.24 },
  { orden: 2, nombre: 'Mercado', lat: 7.78, lng: -72.25 },
];
const rutaInicial = { documentId: 'ruta-uno', nombre: 'Centro – Mercado', activa: true,
  tarifaBs: 12, modoTarifa: 'corto_largo', tarifaCortaBs: 12, tarifaLargaBs: 32.5,
  paradas, tramos: [], recorrido: paradas.map(p => [p.lat, p.lng]), letreros: [], paradaSugerida: 1 };
const jwt = 'prueba.' + Buffer.from('{"exp":4102444800}').toString('base64url') + '.prueba';

async function abrir(t, navegador, origen, rol, ruta, alPagar) {
  const p = await navegador.newPage({ viewport: { width: rol === 'cliente' ? 390 : 1280, height: 850 }, serviceWorkers: 'block' });
  t.after(() => p.close());
  p.setDefaultTimeout(8000);
  const usuario = { id: 11, documentId: 'usuario-prueba', username: 'prueba', nombreCorto: 'Ana', role: { type: rol }, linea: rol === 'empresa' ? linea : undefined };
  await p.addInitScript(({ usuario, jwt }) => {
    localStorage.setItem('bel-auth', JSON.stringify({state: { usuario, jwt }, version: 0}));
  }, { usuario, jwt });
  const pagos = [], cambios = [];
  await p.route('**/*', async r => {
    const req = r.request(), u = new URL(req.url());
    if (u.origin !== api) return u.origin === origen ? r.continue() : r.abort();
    const responder = data => r.fulfill({json:{data}});
    if (u.pathname === '/api/urbano/unidad/' + unidad.documentId) return responder({ enServicio: true, unidad, linea, ruta });
    if (u.pathname === '/api/wallet') return responder({saldoBs: 155, movimientos: []});
    if (u.pathname === '/api/urbano/pagar' && req.method() === 'POST') {
      const body = req.postDataJSON();
      pagos.push(body);
      const interceptada = alPagar?.(r, pagos);
      if (interceptada) return interceptada;
      return responder({ pagado: true, tarifaBs: body.montoEsperadoBs, tipoPasaje: body.tipoPasaje,
        ruta: ruta.nombre, unidad: unidad.numero, linea: linea.nombre, medio: 'qr', hora: new Date().toISOString(), saldoBs: 122.5 });
    }
    if (u.pathname === '/api/contratos/mio') return responder({modulos:['urbano'], vencido:false, sinContrato:false});
    if (u.pathname === '/api/tasas/vigentes') return responder({ bcv:100, cop:4000, serverTime:new Date().toISOString() });
    if (u.pathname === '/api/rutas-urbanas') return responder([ruta]);
    if (u.pathname === '/api/rutas-urbanas/' + ruta.documentId && req.method() === 'DELETE') {
      return r.fulfill({status:409,json:{error:{message:'ruta_con_turno_abierto'}}});
    }
    if (u.pathname === '/api/rutas-urbanas/' + ruta.documentId && req.method() === 'PUT') {
      const {data} = req.postDataJSON();
      cambios.push(data);
      Object.assign(ruta, data);
      return responder(ruta);
    }
    return responder([]);
  });
  await p.goto(origen + (rol === 'empresa' ? '/empresa/salidas?tab=rutas' : '/pagar/' + unidad.documentId));
  return { p, pagos, cambios };
}

test('tarifas de las rutas urbanas', async t => {
  const cacheDir = await mkdtemp(join(tmpdir(), 'butaca-tarifas-'));
  const vite = await createServer({ root:fileURLToPath(new URL('../',import.meta.url)), cacheDir,
    define:{ 'import.meta.env.VITE_API_URL':JSON.stringify(api) }, server:{ host:'127.0.0.1',port:0,hmr:false }, logLevel:'error' });
  await vite.listen();
  t.after(async () => { await vite.close(); await rm(cacheDir, {recursive:true,force:true}); });
  const origen = 'http://127.0.0.1:' + vite.httpServer.address().port;
  const navegador = await chromium.launch({channel:'chrome'});
  t.after(() => navegador.close());

  await t.test('la empresa conserva los cortes históricos y configura dos importes independientes', async t => {
    const ruta = { ...rutaInicial, modoTarifa: undefined, tramos:[{ hastaOrden:2,precioBs:12 }], tarifaCortaBs:null, tarifaLargaBs:null };
    const {p,cambios} = await abrir(t,navegador,origen,'empresa',ruta);
    await p.getByRole('button',{name:'Editar',exact:true}).click();
    assert.equal(await p.getByRole('button',{name:'Por paradas'}).getAttribute('aria-pressed'),'true');
    await p.getByRole('button',{name:'Guardar ruta',exact:true}).click();
    await p.getByRole('button',{name:'Editar',exact:true}).click();
    assert.deepEqual(cambios[0].tramos,[{hastaOrden:2,precioBs:12}]);
    await p.setViewportSize({width:390,height:844});
    await p.getByRole('button',{name:'Corto y largo'}).click();
    const boton=p.getByRole('button',{name:'Guardar ruta',exact:true});
    assert(await boton.isDisabled());
    await p.getByLabel('Pasaje corto (Bs)').fill('14.25');
    await p.getByLabel('Pasaje largo (Bs)').fill('31.75');
    const caja = await p.getByLabel('Pasaje largo (Bs)').boundingBox();
    assert(caja && caja.x >= 0 && caja.x + caja.width <= 390);
    await boton.click();
    await p.getByRole('button',{name:'Editar',exact:true}).waitFor();
    assert.equal(cambios[1].modoTarifa,'corto_largo');
    assert.deepEqual([cambios[1].tarifaCortaBs,cambios[1].tarifaLargaBs],[14.25,31.75]);
    assert.deepEqual(cambios[1].tramos,[]);
    await p.getByText(/Corto Bs 14,25.*Largo Bs 31,75/).first().waitFor();
    p.once('dialog', d => d.accept());
    await p.getByRole('button',{name:'Eliminar',exact:true}).click();
    await p.getByRole('alert').filter({hasText:'Cierra el turno desde la ficha de la unidad'}).waitFor();
  });

  await t.test('el QR espera la elección, actualiza el precio y confirma el cobro largo', async t => {
    const ruta = {...rutaInicial};
    const {p,pagos} = await abrir(t,navegador,origen,'cliente',ruta,(r,intentos) => {
      if (intentos.length !== 1) return false;
      ruta.tarifaLargaBs = 35.75;
      return r.fulfill({status:409,json:{error:{message:'tarifa_cambiada'}}});
    });
    const pagar = p.getByRole('button',{name:/Pagar con mi saldo/});
    await pagar.waitFor();
    assert(await pagar.isDisabled());
    await p.getByRole('button',{name:/Largo.*32,50/}).click();
    await pagar.click();
    await p.getByText(/Revisa el pasaje/).waitFor();
    assert(await pagar.isDisabled());
    await p.getByRole('button',{name:/Largo.*35,75/}).click();
    await pagar.click();
    await p.getByText('Pasaje pagado').waitFor();
    await p.getByText(/Centro – Mercado · Pasaje largo/).waitFor();
    assert.deepEqual(pagos.map(x=>[x.unidadId,x.rutaId,x.tipoPasaje,x.montoEsperadoBs]),[
      ['unidad-24','ruta-uno','largo',32.5],['unidad-24','ruta-uno','largo',35.75],
    ]);
    assert.notEqual(pagos[0].idempotencyKey,pagos[1].idempotencyKey);
  });

  await t.test('el QR de una ruta anterior conserva el pago único', async t => {
    const {p,pagos} = await abrir(t,navegador,origen,'cliente',{...rutaInicial,modoTarifa:undefined,tarifaCortaBs:null,tarifaLargaBs:null});
    await p.getByRole('button',{name:/Pagar con mi saldo/}).click();
    await p.getByText('Pasaje pagado').waitFor();
    assert.equal(pagos[0].montoEsperadoBs,12);
    assert.equal(pagos[0].tipoPasaje,undefined);
  });

  await t.test('el QR de la tablet conserva turno y terminal al reintentar un cobro extraurbano', async t => {
    const ruta = {...rutaInicial, tipoViaje: 'extraurbano'};
    const {p, pagos} = await abrir(t, navegador, origen, 'cliente', ruta, (r, intentos) =>
      intentos.length === 1 && r.fulfill({status: 503, json: {error: {message: 'temporal'}}}));
    const terminal = 'c3921474-b6b4-4584-b13f-7ed865792c29';
    await p.goto(origen + '/pagar/unidad-24?turno=turno-24&terminal=' + terminal);
    await p.getByRole('button', {name: /Corto.*12,00/}).click();
    assert.equal(await p.getByRole('button', {name: /mapa/i}).count(), 0);
    await p.getByRole('button', {name: /Pagar con mi saldo/}).click();
    await p.getByRole('button', {name: 'Confirmar el mismo pago'}).waitFor();
    await p.reload();
    await p.getByRole('button', {name: 'Confirmar el mismo pago'}).click();
    await p.getByText('Pasaje pagado').waitFor();
    assert.equal(pagos.length, 2);
    assert.deepEqual(pagos[0], pagos[1]);
    assert.deepEqual([pagos[1].turnoId, pagos[1].terminal, pagos[1].montoEsperadoBs], ['turno-24', terminal, 12]);
  });

  await t.test('la empresa ve el conductor, los abordajes y el recorrido del turno desde la unidad', async t => {
    const {p} = await abrir(t, navegador, origen, 'empresa', {...rutaInicial});
    const inicio = '2026-11-25T12:00:00.000Z', fin = '2026-11-25T13:30:00.000Z';
    const turno = {documentId: 'turno-24', estado: 'cerrado', tipoViaje: 'extraurbano', unidad: '24', ruta: 'Centro – Mercado',
      conductor: 'Ana Torres', abiertoEn: inicio, cerradoEn: fin, km: 9, cierre: {pasajeros: 2, cobradoBs: 12}};
    let unidadConsultada;
    await p.route(api + '/api/unidades/unidad-24?**', r => r.fulfill({json: {data: {...unidad, kilometraje: 1200, estado: 'disponible', documentos: []}}}));
    await p.route(api + '/api/unidades/unidad-24/servicio-urbano', r => r.fulfill({json: {data: {
      rutasUrbanaIds: [], repartoUrbano: {lineaPct: 100, propietarioPct: 0, conductorPct: 0},
    }}}));
    await p.route(api + '/api/empresa/turnos-conductor?**', r => {
      unidadConsultada = new URL(r.request().url()).searchParams.get('unidadId');
      return r.fulfill({json: {data: [turno]}});
    });
    await p.route(api + '/api/turnos-conductor/turno-24/registro', r => r.fulfill({json: {data: {turno, pasajeros: [
      {nombre: 'Elena Mora', hora: inicio, tipo: 'cobro', medio: 'nfc', montoBs: 12},
      {nombre: 'Luis Rojas', hora: fin, tipo: 'validacion', boleto: 'B-24', medio: 'qr', montoBs: null},
    ], recorrido: {total: 2, puntos: paradas.map((parada, i) => ({...parada, hora: i ? fin : inicio}))}}}}));
    await p.goto(origen + '/empresa/flota/unidad-24');
    const panel = p.getByRole('region', {name: 'Turnos de la unidad'});
    await panel.getByRole('button', {name: /Centro – Mercado.*Ana Torres/}).click();
    assert.equal(unidadConsultada, 'unidad-24');
    await panel.getByRole('heading', {name: 'Abordajes (2)'}).waitFor();
    await panel.getByRole('listitem').filter({hasText: /Elena Mora.*Pago con NFC/}).waitFor();
    await panel.getByRole('listitem').filter({hasText: /Luis Rojas.*Boleto confirmado.*B-24/}).waitFor();
    const mapa = panel.getByRole('region', {name: 'Mapa del recorrido y sus paradas'});
    await mapa.waitFor();
    for (const width of [1280, 390]) {
      await p.setViewportSize({width, height: 844});
      const caja = await mapa.boundingBox();
      assert(caja && caja.width > 0 && caja.x >= 0 && caja.x + caja.width <= width);
    }
  });

  await t.test('al recargar después de un pago sin confirmar se conserva la misma operación', async t => {
    const {p,pagos} = await abrir(t,navegador,origen,'cliente',{...rutaInicial},(r,intentos) =>
      intentos.length === 1 && r.fulfill({status:503,json:{error:{message:'temporal'}}}));
    await p.getByRole('button',{name:/Corto.*12,00/}).click();
    await p.getByRole('button',{name:/Pagar con mi saldo/}).click();
    await p.getByRole('heading',{name:'Confirma tu pago'}).waitFor();
    await p.reload();
    await p.getByRole('button',{name:'Confirmar el mismo pago'}).click();
    await p.getByText('Pasaje pagado').waitFor();
    assert.equal(pagos.length,2);
    assert.deepEqual(pagos[0],pagos[1]);
    assert.equal(pagos[1].tipoPasaje,'corto');
  });

  await t.test('el manifiesto sin señal exige pago verificado y conserva el turno y el conductor al sincronizar', async t => {
    const {p} = await abrir(t, navegador, origen, 'empresa', {...rutaInicial});
    const lotes = [];
    await p.route(api + '/api/abordaje/sincronizar', r => {
      const {validaciones} = r.request().postDataJSON();
      lotes.push(validaciones);
      return r.fulfill({json: {data: {resultados: validaciones.map(v => ({
        idempotencyKey: v.idempotencyKey, resultado: lotes.length === 1 ? 'error_servidor' : 'valido',
      }))}}});
    });
    const resultados = await p.evaluate(async () => {
      const {precargarViaje, validarLocal, sincronizarOutbox} = await import('/src/features/chofer/offline.ts');
      const {useAuth} = await import('/src/stores/auth.ts');
      const titular = useAuth.getState().usuario;
      const salidaId = 'viaje-prueba', pagado = {salidaId, qrId: 'prepagado'};
      await precargarViaje(salidaId, {salida: {documentId: salidaId, turnoId: 'turno-original'},
        pasajeros: ['pendiente', 'prepagado'].map((qrId, i) => ({
          qrId, estado: 'pendiente', pagoVerificado: Boolean(i), asientoId: String(i + 1), folio: qrId,
        }))}, titular.id);
      const sinPago = (await validarLocal({salidaId, qrId: 'pendiente'})).resultado;
      const repetidos = await Promise.all([validarLocal(pagado), validarLocal(pagado)]);
      useAuth.setState({usuario: {...titular, id: titular.id + 1}});
      const otro = (await validarLocal(pagado)).resultado;
      const ajenas = await sincronizarOutbox();
      useAuth.setState({usuario: titular});
      const pendiente = await sincronizarOutbox();
      const final = await sincronizarOutbox();
      return {sinPago, repetidos: repetidos.map(r => r.resultado).sort(), otro, ajenas, pendiente, final};
    });
    assert.deepEqual(resultados, {sinPago: 'pago_pendiente', repetidos: ['duplicado', 'valido'], otro: 'turno_incorrecto',
      ajenas: {enviadas: 0, restantes: 0}, pendiente: {enviadas: 0, restantes: 1}, final: {enviadas: 1, restantes: 0}});
    assert.equal(lotes.length, 2);
    assert.deepEqual(lotes[0], lotes[1]);
    assert.equal(lotes[1][0].turnoId, 'turno-original');
  });
});
