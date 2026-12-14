import type { TarifaUrbana, TipoPasaje } from '../urbano';
/** Funciones por recurso — el único lugar que conoce las rutas del backend. */
import { api, API_URL } from './client';
import type {
  Alerta,
  Arqueo,
  BoletoPublico,
  CierreTurno,
  CauchoDto,
  DiagramaCauchos,
  KmUnidad,
  MovimientoRepuesto,
  PlanUnidad,
  RepuestoDto,
  TableroMantenimiento,
  Manifiesto,
  MapaAsientos,
  MetodoPago,
  OrdenMantenimientoDto,
  PaginaMisPasajes,
  PasajeroEmision,
  PuntoEmbarqueDto,
  RespuestaValidacion,
  ReservaCreada,
  ResultadoEmision,
  ResumenMantenimiento,
  SalidaDto,
  SeguimientoNacional,
  TasasVigentes,
  TipoSalida,
  TipoViaje,
  TurnoDto,
  UnidadDto,
  UsuarioSesion,
} from './types';

// ── Público ──────────────────────────────────────────────────────────────────
export const getTasas = () => api<TasasVigentes>('/api/tasas/vigentes');

export const getLineas = () =>
  api<import('./types').LineaDto[]>(
    '/api/lineas?filters[activa][$eq]=true&sort=nombre&pagination[pageSize]=100'
  );

export const getSalidas = (params?: {
  origen?: string;
  destino?: string;
  tipoViaje?: TipoSalida;
  desde?: string;
  hasta?: string;
  lineaSlug?: string;
  estados?: string[];
  unidadId?: string;
  orden?: string;
  /** Tope de resultados (el API corta en 100). */
  limite?: number;
}) => {
  const q = new URLSearchParams({
    'populate[ruta]': 'true',
    'populate[unidad]': 'true',
    'populate[linea]': 'true',
    sort: params?.orden ?? 'fechaHoraSalida',
    'pagination[pageSize]': String(params?.limite ?? 50),
  });
  (params?.estados ?? ['programada', 'abordando']).forEach((e, i) => q.set(`filters[estado][$in][${i}]`, e));
  if (params?.unidadId) q.set('filters[unidad][documentId][$eq]', params.unidadId);
  if (params?.lineaSlug) q.set('filters[linea][slug][$eq]', params.lineaSlug);
  if (params?.origen) q.set('filters[ruta][origen][$eq]', params.origen);
  if (params?.destino) q.set('filters[ruta][destino][$eq]', params.destino);
  if (params?.tipoViaje) q.set('filters[ruta][tipoViaje][$eq]', params.tipoViaje);
  if (params?.desde) q.set('filters[fechaHoraSalida][$gte]', params.desde);
  if (params?.hasta) q.set('filters[fechaHoraSalida][$lte]', params.hasta);
  return api<SalidaDto[]>(`/api/salidas?${q}`);
};

export const getSalida = (documentId: string) =>
  api<SalidaDto>(`/api/salidas/${documentId}?populate[ruta]=true&populate[unidad]=true`);

export const getSeguimientoNacional = (rutaId: string, salidaId: string, firma: string, signal?: AbortSignal) =>
  api<SeguimientoNacional>(`/api/seguimiento/${[rutaId, salidaId, firma].map(encodeURIComponent).join('/')}`, { auth: false, signal });

export const getOcupacionSalidas = (ids: string[]) =>
  api<Record<string, number>>(`/api/salidas/ocupacion?ids=${ids.join(',')}`);

export const getMapaAsientos = (salidaId: string) =>
  api<MapaAsientos>(`/api/salidas/${salidaId}/mapa-asientos`);

export const crearReserva = (salidaId: string, asientos: string[]) =>
  api<ReservaCreada>('/api/reservas', { method: 'POST', body: { salidaId, asientos } });

export const liberarReserva = (token: string) =>
  api<{ liberada: boolean }>(`/api/reservas/${token}`, { method: 'DELETE' });

export const emitirBoletos = (payload: {
  reservaToken: string;
  pasajeros: PasajeroEmision[];
  /** Pago Móvil sin cuenta: banco, teléfono y cédula de quien pagó (con ellos y la referencia se recupera el boleto). */
  pago: { metodoPago: MetodoPago; monedaPago: 'USD' | 'BS' | 'COP'; referencia?: string; bancoPagador?: string; telefonoPagador?: string; documentoPagador?: string };
  /** Con wallet sin saldo suficiente: la recarga a Butaca que el pasajero reporta en la misma compra. */
  recarga?: { referencia: string; banco?: string };
  turnoId?: string | null;
}) => api<ResultadoEmision>('/api/boletos/emitir', { method: 'POST', body: payload });

/** La captura de la transferencia de una compra web, para todos sus boletos. */
export const adjuntarComprobante = (qrIds: string[], archivo: File) => {
  const fd = new FormData();
  fd.append('qrIds', qrIds.join(','));
  fd.append('comprobante', archivo);
  return api<{ adjuntado: number }>('/api/boletos/comprobante', { method: 'POST', body: fd, auth: false });
};

/** Recuperar boletos sin cuenta: los cuatro datos del Pago Móvil (referencia, banco, teléfono y cédula de quien pagó). */
export interface BoletoRecuperado {
  /** null si se compró con una cuenta: se ve ingresando a ella */
  qrId: string | null;
  deCuenta?: boolean;
  folio: string;
  asientoId: string;
  estado: string;
  estadoPago: string;
  pasajeroNombre: string;
  salida?: {
    fechaHoraSalida?: string;
    ruta?: { origen?: string; destino?: string; tipoViaje: TipoViaje; puntoEmbarque?: PuntoEmbarqueDto } | null;
    linea?: { nombre?: string };
  } | null;
}
export const recuperarBoletos = (datos: { referencia: string; banco: string; telefono: string; documento: string }) =>
  api<BoletoRecuperado[]>('/api/boletos/recuperar', { method: 'POST', body: datos, auth: false });

export const getBoletoPorCodigo = (qrId: string) =>
  api<BoletoPublico>(`/api/boletos/codigo/${qrId}`);

// ── Auth (users-permissions) ─────────────────────────────────────────────────
export const login = (identifier: string, password: string) =>
  api<{ jwt: string; user: UsuarioSesion }>('/api/auth/local', {
    method: 'POST',
    body: { identifier, password },
    auth: false,
  });

export const getMe = () => api<UsuarioSesion>('/api/sesion');

export const registrarCliente = (datos: { username: string; email: string; password: string }) =>
  api<{ jwt: string; user: UsuarioSesion }>('/api/auth/local/register', {
    method: 'POST',
    body: datos,
    auth: false,
  });

// ── Cuenta del cliente ───────────────────────────────────────────────────────
export const getMisBoletos = () => api<import('./types').BoletoMio[]>('/api/mis-boletos');
export const getMisPasajes = (pagina: number, tipo?: TipoSalida, signal?: AbortSignal) => {
  const params = new URLSearchParams({ pagina: String(pagina) });
  if (tipo) params.set('tipo', tipo);
  return api<PaginaMisPasajes>(`/api/mis-pasajes?${params}`, { signal });
};
export const getMetodosPago = () =>
  api<import('./types').MetodoPagoCliente[]>('/api/metodos-pago');
export const guardarMetodoPago = (m: Partial<import('./types').MetodoPagoCliente>) =>
  api<{ documentId: string }>('/api/metodos-pago', { method: 'POST', body: m });
export const eliminarMetodoPago = (documentId: string) =>
  api<{ eliminado: boolean }>(`/api/metodos-pago/${documentId}`, { method: 'DELETE' });

// ── Cajero ───────────────────────────────────────────────────────────────────
export const getMisVentas = (fecha?: string) =>
  api<import('./types').VentasCajero>(`/api/boletos/mis-ventas${fecha ? `?fecha=${fecha}` : ''}`);
export const getMisTurnos = () => api<import('./types').TurnoMio[]>('/api/turnos/mios');

// ── POS ──────────────────────────────────────────────────────────────────────
export const crearTaquilla = (datos: { nombre: string; serieFolio: string; terminal?: string }) =>
  api<{ documentId: string; nombre: string; serieFolio: string }>('/api/taquillas', {
    method: 'POST',
    body: { data: { ...datos, activa: true } },
  });
export const getTaquillas = () => api<{ documentId: string; nombre: string; serieFolio: string; terminal: string }[]>(
  '/api/taquillas?filters[activa][$eq]=true'
);
export const abrirTurno = (taquillaId: string) =>
  api<TurnoDto>('/api/turnos/abrir', { method: 'POST', body: { taquillaId } });
export const getTurnoActual = () => api<TurnoDto | null>('/api/turnos/actual');
export const getArqueo = (turnoId: string) => api<Arqueo>(`/api/turnos/${turnoId}/arqueo`);
export const cerrarTurno = (turnoId: string) =>
  api<{ cierre: CierreTurno }>(`/api/turnos/${turnoId}/cerrar`, { method: 'POST' });
export const getBoletosPorVerificar = () =>
  api<import('./types').BoletoPorVerificar[]>('/api/boletos/por-verificar');
export const verificarPago = (boletoId: string, aprobar: boolean, nota?: string) =>
  api<{ estadoPago: string }>(`/api/boletos/${boletoId}/verificar-pago`, {
    method: 'POST',
    body: { aprobar, nota },
  });
export const anularBoleto = (
  boletoId: string,
  motivo: string,
  supervisor?: { identifier: string; password: string }
) => api<{ folio: string; estado: string; estadoPago?: string; devueltoBs?: number }>(`/api/boletos/${boletoId}/anular`, {
  method: 'POST',
  body: { motivo, supervisor },
});

// ── Chófer ───────────────────────────────────────────────────────────────────
export const validarQr = (payload: {
  qr?: string;
  qrId?: string; // validación manual (sin QR legible)
  salidaId: string;
  dispositivoId?: string;
  escaneadoEn?: string;
  idempotencyKey?: string;
}) => api<RespuestaValidacion>('/api/abordaje/validar', { method: 'POST', body: payload });

export const sincronizarValidaciones = (validaciones: object[]) =>
  api<{ resultados: { idempotencyKey: string; resultado: string; folio: string | null }[] }>(
    '/api/abordaje/sincronizar',
    { method: 'POST', body: { validaciones } }
  );

export const getClavePublica = () =>
  api<{ algoritmo: string; pem: string }>('/api/abordaje/clave-publica');

export const getManifiesto = (salidaId: string) =>
  api<Manifiesto>(`/api/salidas/${salidaId}/manifiesto`);

export const cerrarAbordaje = (salidaId: string, kmActual?: number) =>
  api<{ reporte: object }>(`/api/salidas/${salidaId}/cerrar-abordaje`, {
    method: 'POST',
    body: { kmActual },
  });

// ── Flota ────────────────────────────────────────────────────────────────────
export async function getUnidades(lineaSlug?: string) {
  const consulta = new URLSearchParams({
    'populate[choferAsignado]': 'true', 'populate[documentos]': 'true',
    sort: 'numero', 'pagination[pageSize]': '100',
  });
  if (lineaSlug) consulta.set('filters[linea][slug][$eq]', lineaSlug);
  const unidades: UnidadDto[] = [];
  for (let pagina = 1; ; pagina++) {
    consulta.set('pagination[page]', String(pagina));
    const datos = await api<UnidadDto[]>(`/api/unidades?${consulta}`);
    unidades.push(...datos);
    if (datos.length < 100) return unidades;
  }
}
export const getUnidad = (documentId: string) =>
  api<UnidadDto>(`/api/unidades/${documentId}?populate[choferAsignado]=true&populate[documentos]=true`);
export const getCauchos = (unidadId: string) => api<DiagramaCauchos>(`/api/unidades/${unidadId}/cauchos`);
export const getAlertas = (unidadId: string) => api<Alerta[]>(`/api/unidades/${unidadId}/alertas`);
export const getResumenMantenimiento = (unidadId: string) =>
  api<ResumenMantenimiento>(`/api/unidades/${unidadId}/resumen-mantenimiento`);
export const getOrdenes = (unidadDocumentId: string) =>
  api<OrdenMantenimientoDto[]>(
    `/api/ordenes-mantenimiento?filters[unidad][documentId][$eq]=${unidadDocumentId}&sort=fecha:desc&pagination[pageSize]=25`
  );
export const actualizarEstadoUnidad = (documentId: string, estado: string) =>
  api<UnidadDto>(`/api/unidades/${documentId}`, { method: 'PUT', body: { data: { estado } } });
export const rotarCauchos = (movimientos: { cauchoId: string; posicionNueva: string }[]) =>
  api<{ rotado: boolean }>('/api/cauchos/rotar', { method: 'POST', body: { movimientos } });
export const reemplazarCaucho = (
  cauchoId: string,
  datos: { serialNuevo: string; marca?: string; medida?: string; profundidadNuevaMm?: number }
) => api<{ caucho: string; posicion: string }>(`/api/cauchos/${cauchoId}/reemplazar`, {
  method: 'POST',
  body: datos,
});
export const instalarCaucho = (datos: { unidad: string; posicion: string; serial: string; marca?: string; medida?: string; profundidadMm?: number; profundidadNuevaMm?: number }) =>
  api<CauchoDto>('/api/cauchos', { method: 'POST', body: { data: datos } });
export const medirCaucho = (cauchoId: string, profundidadMm: number) =>
  api<CauchoDto>(`/api/cauchos/${cauchoId}/medicion`, { method: 'POST', body: { profundidadMm } });
export const desmontarCaucho = (cauchoId: string, destino: 'en_deposito' | 'desechado', profundidadMm?: number) =>
  api<{ ok: boolean }>(`/api/cauchos/${cauchoId}/desmontar`, { method: 'POST', body: { destino, profundidadMm } });
export const montarCaucho = (cauchoId: string, unidad: string, posicion: string) =>
  api<CauchoDto>(`/api/cauchos/${cauchoId}/montar`, { method: 'POST', body: { unidad, posicion } });
export const reencaucharCaucho = (cauchoId: string) =>
  api<CauchoDto>(`/api/cauchos/${cauchoId}/reencauchar`, { method: 'POST', body: {} });
export const configurarEjes = (unidadId: string, ejes: { numero: number; nombre: string; tipo: string; porLado: number }[]) =>
  api<UnidadDto>(`/api/unidades/${unidadId}`, { method: 'PUT', body: { data: { configuracionEjes: { ejes } } } });

// ── Mantenimiento: km, plan, órdenes, inventario ─────────────────────────────
export const getKmUnidad = (unidadId: string, dias = 30) => api<KmUnidad>(`/api/unidades/${unidadId}/km?dias=${dias}`);
export const anotarTablero = (unidadId: string, km: number, corregir = false) =>
  api<{ ok: boolean; kilometraje: number; ajusteKm: number }>(`/api/unidades/${unidadId}/kilometraje`, { method: 'POST', body: { km, corregir } });
export const getPlan = (unidadId: string) => api<PlanUnidad>(`/api/unidades/${unidadId}/plan`);
export const aplicarPlanBase = (unidadId: string) => api<{ creados: number }>(`/api/unidades/${unidadId}/plan-base`, { method: 'POST' });
export interface DatosItem {
  unidad?: string;
  nombre?: string;
  categoria?: string;
  controlPor?: 'kilometraje' | 'fecha' | 'ambos';
  intervaloKm?: number | null;
  intervaloDias?: number | null;
  ultimoKm?: number | null;
  ultimaFecha?: string | null;
  activo?: boolean;
}
export const crearItem = (datos: DatosItem) => api('/api/items-mantenimiento', { method: 'POST', body: { data: datos } });
export const actualizarItem = (itemId: string, datos: DatosItem) => api(`/api/items-mantenimiento/${itemId}`, { method: 'PUT', body: { data: datos } });
export const borrarItem = (itemId: string) => api(`/api/items-mantenimiento/${itemId}`, { method: 'DELETE' });
export const actualizarAceite = (unidadId: string, datos: { intervaloAceiteKm?: number; kmUltimoCambioAceite?: number }) =>
  api<UnidadDto>(`/api/unidades/${unidadId}`, { method: 'PUT', body: { data: datos } });
export interface DatosOrden {
  unidad?: string;
  fecha?: string;
  fechaFin?: string;
  tipo?: 'preventivo' | 'correctivo';
  intervencion?: string;
  detalle?: string;
  km?: number;
  tallerTipo?: 'propio' | 'externo';
  taller?: string;
  costoManoObraUsd?: number;
  estado?: 'abierta' | 'cerrada';
  enTaller?: boolean;
  servicios?: string[];
  repuestos?: { repuesto: string; cantidad: number }[];
}
export const crearOrden = (datos: DatosOrden) => api<OrdenMantenimientoDto>('/api/ordenes-mantenimiento', { method: 'POST', body: { data: datos } });
export const cerrarOrden = (ordenId: string, datos: DatosOrden) =>
  api<OrdenMantenimientoDto>(`/api/ordenes-mantenimiento/${ordenId}/cerrar`, { method: 'POST', body: datos });
export const getOrdenesLinea = (estado?: 'abierta' | 'cerrada') =>
  api<OrdenMantenimientoDto[]>(`/api/ordenes-mantenimiento?sort=fecha:desc&pagination[pageSize]=50${estado ? `&filters[estado][$eq]=${estado}` : ''}`);
export const getTableroMantenimiento = () => api<TableroMantenimiento>('/api/mantenimiento/tablero');
export const getRepuestos = (q?: string) => api<RepuestoDto[]>(`/api/repuestos${q ? `?q=${encodeURIComponent(q)}` : ''}`);
export const crearRepuesto = (datos: { codigo?: string; nombre: string; categoria?: string; unidadMedida?: string; stockMinimo?: number; stockInicial?: number; costoUnitarioUsd?: number; ubicacion?: string }) =>
  api<RepuestoDto>('/api/repuestos', { method: 'POST', body: datos });
export const actualizarRepuesto = (id: string, datos: Partial<{ codigo: string; nombre: string; categoria: string; unidadMedida: string; stockMinimo: number; ubicacion: string; activo: boolean }>) =>
  api<RepuestoDto>(`/api/repuestos/${id}`, { method: 'PUT', body: datos });
export const entradaRepuesto = (id: string, datos: { cantidad: number; costoUnitarioUsd: number; proveedor?: string; nota?: string }) =>
  api<RepuestoDto>(`/api/repuestos/${id}/entrada`, { method: 'POST', body: datos });
export const ajusteRepuesto = (id: string, datos: { stockReal: number; nota: string }) =>
  api<RepuestoDto>(`/api/repuestos/${id}/ajuste`, { method: 'POST', body: datos });
export const getMovimientosRepuesto = (id: string) => api<MovimientoRepuesto[]>(`/api/repuestos/${id}/movimientos`);


// ── Módulo Empresa ───────────────────────────────────────────────────────────
export interface DashboardEmpresa {
  periodo: {
    desde: string;
    hasta: string;
    boletos: number;
    ventasUsd: number;
    comisionUsd: number;
    pasajesAbordo: number;
    cobradoBs: number;
    comisionBs: number;
    porDia: { fecha: string; boletos: number; ventasUsd: number; pasajesAbordo: number; cobradoBs: number }[];
  };
  porVerificar: number;
  proximasSalidas: {
    documentId: string;
    fechaHoraSalida: string;
    tipoViaje?: TipoSalida;
    nombreRuta?: string | null;
    sinPasajeros?: boolean;
    cobroABordo?: boolean;
    destino?: string;
    unidad?: string;
    rampa?: string;
    estado: string;
    ocupacion: { vendidos: number; total: number };
  }[];
  liquidacionesPendientes: { documentId: string; fecha: string; comisionUsd: number; boletos: number }[];
}
export const getDashboardEmpresa = (dias: 7 | 30) => api<DashboardEmpresa>(`/api/empresa/dashboard?dias=${dias}`);

interface DesgloseAbordo {
  clave: string;
  pasajes: number;
  cobradoBs: number;
}

export interface ReportesEmpresa {
  desde: string;
  hasta: string;
  aBordo?: {
    pasajes: number;
    urbanos: number;
    extraurbanos: number;
    cobradoBs: number;
    lineaBs: number;
    conductorBs: number;
    propietarioBs: number;
    comisionBs: number;
    porDia: DesgloseAbordo[];
    porMetodo: DesgloseAbordo[];
    porConductor: (DesgloseAbordo & { conductorId: number | null })[];
  };
  totales: { boletos: number; anulados: number; totalUsd: number; comisionUsd: number };
  porDia: { clave: string; boletos: number; totalUsd: number }[];
  porCanal: { clave: string; boletos: number; totalUsd: number }[];
  porMetodo: { clave: string; boletos: number; totalUsd: number }[];
  porCajero: { clave: string; boletos: number; totalUsd: number }[];
  liquidaciones: { documentId: string; fecha: string; boletos: number; ventasUsd: number; comisionUsd: number; estado: string }[];
}
export const getReportesEmpresa = (desde?: string, hasta?: string) => {
  const q = new URLSearchParams();
  if (desde) q.set('desde', desde);
  if (hasta) q.set('hasta', hasta);
  return api<ReportesEmpresa>(`/api/empresa/reportes?${q}`);
};

export interface UsuarioEmpresa {
  id: number;
  username: string;
  email: string;
  nombreCorto?: string;
  rol?: string;
  rolNombre?: string;
  taquilla?: string | null;
  taquillaId?: string | null;
  cedula?: string | null;
  bloqueado: boolean;
}
type RolPersonalLinea = 'cajero' | 'chofer' | 'colector' | 'fiscal' | 'empresa' | 'propietario' | 'editor_rutas';
export const getUsuariosEmpresa = () => api<UsuarioEmpresa[]>('/api/empresa/usuarios');
export const crearUsuarioEmpresa = (datos: {
  username: string;
  password: string;
  nombreCorto: string;
  rol: RolPersonalLinea;
  taquillaId?: string;
  cedula?: string;
  email?: string;
}) => api<{ id: number }>('/api/empresa/usuarios', { method: 'POST', body: datos });
export const actualizarUsuarioEmpresa = (
  id: number,
  datos: {
    nombreCorto?: string;
    password?: string;
    rol?: RolPersonalLinea;
    taquillaId?: string | null;
    cedula?: string;
  }
) => api<{ id: number; actualizado: boolean }>(`/api/empresa/usuarios/${id}`, { method: 'PUT', body: datos });
export const bloquearUsuarioEmpresa = (id: number, bloqueado: boolean) =>
  api<{ id: number; bloqueado: boolean }>(`/api/empresa/usuarios/${id}/bloquear`, {
    method: 'PUT',
    body: { bloqueado },
  });

export const programarSalida = (datos: {
  rutaId: string;
  /** Opcional: sin bus la salida no se vende hasta asignarle uno. */
  unidadId?: string;
  fechaHoraSalida: string;
  rampa?: string;
  rampaId?: number | null;
  duracionTurnoMin?: number | null;
  /** Regreso vacío u otro viaje sin pasajeros: no sale a la venta. */
  sinPasajeros?: boolean;
}) => api<{ documentId: string }>('/api/empresa/salidas', { method: 'POST', body: datos });

export type SalidaParaSerie = ({ rutaId: string; rutaUrbanaId?: never } | { rutaUrbanaId: string; rutaId?: never }) &
  { fechaHoraSalida: string; sinPasajeros?: boolean; rampaId?: number | null };

/** Varias salidas de una vez (todo o nada); si se elige unidad, se aplica a toda la serie. */
export const programarSerie = (datos: {
  salidas: SalidaParaSerie[];
  embarqueLugarId?: number;
  unidadId?: string;
  rampa?: string;
  rampaId?: number | null;
  duracionTurnoMin?: number | null;
  sinPasajeros?: boolean;
}) => api<{ serieId: string; creadas: number; documentIds: string[] }>('/api/empresa/salidas/serie', { method: 'POST', body: datos });

export const actualizarRampaSalida = (documentId: string, rampaId: number | null) =>
  api<SalidaDto>(`/api/salidas/${documentId}`, { method: 'PUT', body: { data: { rampaId } } });

export const cambiarDuracionTurno = (documentId: string, duracionTurnoMin: number | null) =>
  api<{ duracionTurnoMin: number | null; venceTurnoEn: string | null }>(
    `/api/empresa/salidas/${encodeURIComponent(documentId)}/duracion-turno`, { method: 'PUT', body: { duracionTurnoMin } },
  );

/** La misma unidad a varias salidas: las que no se pueden vuelven con el motivo, las demás quedan. */
export const reasignarVarias = (documentIds: string[], cambios: { unidadId: string | null }) =>
  api<{ asignadas: string[]; fallidas: { documentId: string; motivo: string; detalles: Record<string, unknown> }[] }>('/api/empresa/salidas/asignacion', { method: 'PUT', body: { documentIds, ...cambios } });

/** Ventas de una salida en vivo (solo la línea). */
export interface VentasSalida {
  capacidad: number;
  resumen: { vendidos: number; porVerificar: number; cobradoUsd: number; comprando: number; apartados: number };
  enProceso: { canal: string | null; asientos: string[]; quien: string | null; desde: string | null; expira: string | null }[];
  boletos: {
    documentId: string;
    folio: string | null;
    asiento: string | null;
    piso: number | null;
    clase: string | null;
    pasajero: string | null;
    documento: string | null;
    canal: string | null;
    estado: string | null;
    estadoPago: string | null;
    metodoPago: string | null;
    totalUsd: number;
    vendidoEn: string | null;
  }[];
}
export const getVentasSalida = (documentId: string) => api<VentasSalida>(`/api/empresa/salidas/${documentId}/ventas`);

/** Un bus frente a una salida: dónde estará a esa hora y si puede hacerla (si no, por qué). */
export interface BusParaSalida {
  choferAsignado: { documentId: string; nombre: string } | null;
  documentId: string;
  numero: string;
  marcaModelo: string | null;
  puestos: number;
  estado: string;
  ubicacion: string | null;
  /** Desde cuándo está allí (la llegada de su último viaje), o null si es su ubicación registrada. */
  desde: string | null;
  actual: boolean;
  puede: boolean;
  motivo: string | null;
  detalles: Record<string, unknown>;
}
export const getBusesParaSalida = (documentId: string) =>
  api<{ origen: string; destino: string; vendidos: number; buses: BusParaSalida[] }>(`/api/empresa/salidas/${documentId}/buses`);

/** Cambia el bus de una salida (`null` lo quita). */
export const reasignarSalida = (documentId: string, cambios: { unidadId: string | null }) =>
  api<SalidaDto>(`/api/empresa/salidas/${documentId}/asignacion`, { method: 'PUT', body: cambios });

/** Ciudades comunes a todas las líneas: el origen y el destino de las rutas salen de aquí. */
export interface Ciudad {
  id: number;
  nombre: string;
  estado: string | null;
  /** Centro de la ciudad en el mapa (null si aún no se ubicó). */
  lat?: number | null;
  lng?: number | null;
}
/** Un sitio del mapa con la ciudad del catálogo a la que pertenece (null = lejos de todas; `cercana` sugiere). */
export interface LugarMapa {
  nombre: string | null;
  detalle: string;
  lat: number;
  lng: number;
  ciudad: string | null;
  cercana?: string | null;
}
/** `zona` = [oeste, sur, este, norte]: busca solo dentro (rutas urbanas, la ciudad en pantalla). */
export const buscarLugares = (q: string, zona?: [number, number, number, number] | null) =>
  api<{ lugares: LugarMapa[]; buscador: boolean }>(`/api/lugares?q=${encodeURIComponent(q)}${zona ? `&zona=${zona.map((x) => x.toFixed(4)).join(',')}` : ''}`);
export const lugarEn = (lat: number, lng: number) => api<LugarMapa>(`/api/lugares/en?lat=${lat}&lng=${lng}`);
export const getCiudades = () => api<Ciudad[]>('/api/ciudades', { auth: false });
export const crearCiudad = (c: { nombre: string; estado?: string }) => api<Ciudad>('/api/admin/ciudades', { method: 'POST', body: c });
export const editarCiudad = (id: number, c: { nombre?: string; estado?: string }) => api<Ciudad>(`/api/admin/ciudades/${id}`, { method: 'PUT', body: c });
export const borrarCiudad = (id: number) => api<{ borrada: boolean }>(`/api/admin/ciudades/${id}`, { method: 'DELETE' });

export const cancelarSalida = (documentId: string, force = false) =>
  api<{ afectados: number; reembolsosPendientes: number }>(
    `/api/empresa/salidas/${documentId}/cancelar`,
    { method: 'POST', body: { force } }
  );
type Fallida = { documentId: string; motivo: string; detalles: Record<string, unknown> };
/** Cancela esta y las siguientes de su serie; las que no se pueden (p. ej. con boletos) se informan. */
export const cancelarSiguientes = (documentId: string, force = false) =>
  api<{ canceladas: string[]; fallidas: Fallida[] }>(`/api/empresa/salidas/${documentId}/cancelar`, { method: 'POST', body: { force, alcance: 'siguientes' } });
/** Esta salida y las posteriores de su serie que no han partido. */
export const getSiguientesSerie = (documentId: string) => api<{ serieId: string | null; documentIds: string[] }>(`/api/empresa/salidas/${documentId}/siguientes`);
/** Hora nueva (de Venezuela, «HH:MM») para esta salida o esta y las siguientes. */
export const cambiarHoraSalida = (documentId: string, hora: string, alcance: 'esta' | 'siguientes') =>
  api<{ cambiadas: string[]; fallidas: Fallida[] }>(`/api/empresa/salidas/${documentId}/hora`, { method: 'PUT', body: { hora, alcance } });
export interface BusParaVarias {
  choferAsignado: { documentId: string; nombre: string } | null;
  documentId: string;
  numero: string;
  marcaModelo: string | null;
  puestos: number;
  ubicacion: string | null;
  desde: string | null;
  pueden: number;
  total: number;
  motivo: string | null;
  detalles: Record<string, unknown>;
}
export const getBusesParaVarias = (documentIds: string[]) =>
  api<{ origen: string | null; total: number; buses: BusParaVarias[] }>('/api/empresa/salidas/buses', { method: 'POST', body: { documentIds } });

export const marcarLlegada = (salidaId: string) =>
  api<{ ubicacion: string | null }>(`/api/salidas/${salidaId}/llegada`, { method: 'POST', body: {} });

export const asignarChoferUnidad = (unidadId: string, choferId: string | null) =>
  api<{ asignado: string | null }>(`/api/unidades/${unidadId}/asignar-chofer`, {
    method: 'POST',
    body: { choferId },
  });

export interface HistorialConductor {
  chofer: { nombre: string; cedula?: string | null };
  unidadesACargo: { numero: string; marcaModelo: string; estado: string }[];
  viajes: {
    documentId: string;
    fechaHoraSalida: string;
    fechaHoraLlegadaReal?: string | null;
    estado: string;
    ruta?: { origen: string; destino: string } | null;
    unidad?: { numero: string } | null;
    abordados?: number | null;
  }[];
}
export const getHistorialConductor = (userId: number) =>
  api<HistorialConductor>(`/api/empresa/usuarios/${userId}/historial`);
export const marcarEquipaje = (qrId: string, delta: number, nota?: string) =>
  api<{ piezas: number }>('/api/boletos/equipaje', { method: 'POST', body: { qrId, delta, nota } });
export const getReembolsos = () =>
  api<import('./types').BoletoReembolso[]>('/api/boletos/reembolsos');
export const marcarReembolsado = (boletoId: string) =>
  api<{ reembolsado: boolean }>(`/api/boletos/${boletoId}/reembolsar`, { method: 'POST', body: {} });

export const actualizarConfiguracionEmpresa = (datos: Record<string, unknown>) =>
  api<{ actualizada: boolean }>('/api/empresa/configuracion', { method: 'PUT', body: datos });

export const getTrayectosPasajes = (tipoViaje?: TipoViaje) => {
  const q = new URLSearchParams({ vista: 'trayectos' });
  if (tipoViaje) q.set('filters[tipoViaje][$eq]', tipoViaje);
  return api<{ origen: string | null; destino: string | null }[]>(`/api/rutas?${q}`);
};

export const getRutas = (lineaSlug?: string, tipoViaje?: TipoViaje, pagina = 1) => {
  const q = new URLSearchParams({
    'populate[tarifas]': 'true',
    'populate[paradas]': 'true',
    sort: 'codigo',
    'pagination[pageSize]': '100',
  });
  if (pagina > 1) q.set('pagination[page]', String(pagina));
  if (lineaSlug) q.set('filters[linea][slug][$eq]', lineaSlug);
  if (tipoViaje) q.set('filters[tipoViaje][$eq]', tipoViaje);
  return api<import('./types').RutaDto[]>(`/api/rutas?${q}`);
};
async function catalogoDeRutas<T>(leerPagina: (pagina: number) => Promise<T[]>): Promise<T[]> {
  const rutas: T[] = [];
  for (let pagina = 1; ; pagina++) {
    const filas = await leerPagina(pagina);
    rutas.push(...filas);
    if (filas.length < 100) return rutas;
  }
}
export const getRutasDeLinea = (slug?: string) => catalogoDeRutas(pagina => getRutas(slug, undefined, pagina));
export const guardarRuta = (documentId: string | null, data: Record<string, unknown>) =>
  documentId
    ? api<import('./types').RutaDto>(`/api/rutas/${documentId}`, { method: 'PUT', body: { data } })
    : api<import('./types').RutaDto>('/api/rutas', { method: 'POST', body: { data } });
export const eliminarRuta = (documentId: string) =>
  api<unknown>(`/api/rutas/${documentId}`, { method: 'DELETE' });

export async function getChoferes() {
  type Chofer = { documentId: string; nombre: string; cedula?: string };
  const choferes: Chofer[] = [];
  for (let pagina = 1; ; pagina++) {
    const filas = await api<Chofer[]>(`/api/choferes?sort=nombre&pagination[pageSize]=100&pagination[page]=${pagina}`);
    choferes.push(...filas);
    if (filas.length < 100) return choferes;
  }
}

export const buscarBoletos = (params: { folio?: string; fecha?: string }) => {
  const q = new URLSearchParams({
    'populate[salida][populate][ruta]': 'true',
    sort: 'createdAt:desc',
    'pagination[pageSize]': '30',
  });
  if (params.folio) q.set('filters[folio][$containsi]', params.folio);
  if (params.fecha) {
    q.set('filters[createdAt][$gte]', `${params.fecha}T00:00:00.000Z`);
    q.set('filters[createdAt][$lte]', `${params.fecha}T23:59:59.999Z`);
  }
  return api<import('./types').BoletoAdmin[]>(`/api/boletos?${q}`);
};

// ── Plataforma (superadmin) ──────────────────────────────────────────────────
export interface AdminEmpresaResumen {
  documentId: string;
  nombre: string;
  slug: string;
  comisionPct: number;
  activa: boolean;
  boletosHoy: number;
  ventasUsdHoy: number;
  comisionUsdHoy: number;
  pendienteUsd: number;
}
export interface AdminDashboard {
  empresas: number;
  empresasActivas: number;
  boletosHoy: number;
  ventasUsdHoy: number;
  comisionUsdHoy: number;
  comisionPendienteUsd: number;
  porEmpresa: AdminEmpresaResumen[];
}
export interface AdminEmpresa {
  documentId: string;
  nombre: string;
  slug: string;
  rif?: string | null;
  razonSocial?: string | null;
  terminalBase?: string | null;
  telefono?: string | null;
  comisionPct: number;
  activa: boolean;
  usuarios: number;
  logoUrl?: string | null;
  creadaEn: string;
}
export interface AdminLiquidacion {
  documentId: string;
  fecha: string;
  linea?: { nombre: string; slug: string } | null;
  boletos: number;
  anulados: number;
  ventasUsd: number;
  comisionUsd: number;
  comisionPct: number;
  /** `retenida`: Butaca ya se quedó la comisión en cada cobro (desde 2026-10-24); no es una deuda. */
  estado: 'pendiente' | 'cobrada' | 'retenida';
  cobradaEn?: string | null;
  notaCobro?: string | null;
}
export interface AdminEvento {
  id: number;
  tipo: string;
  fecha: string;
  linea?: string | null;
  usuario?: string | null;
  entidad?: string | null;
  entidadId?: string | null;
  monto?: number | null;
  moneda?: string | null;
  datos?: Record<string, unknown> | null;
}
export interface AdminTasas {
  vigentes: TasasVigentes;
  historial: { moneda: string; valor: number; fuente: string; vigenteDesde: string; registradaPor?: string | null }[];
}

export const getAdminDashboard = () => api<AdminDashboard>('/api/admin/dashboard');
export const getAdminEmpresas = () => api<AdminEmpresa[]>('/api/admin/empresas');
const editoresRutasUrl = (lineaId: string) => `/api/admin/empresas/${encodeURIComponent(lineaId)}/editores-rutas`;
export const getEditoresRutas = (lineaId: string) => api<UsuarioEmpresa[]>(editoresRutasUrl(lineaId));
export const crearEditorRutas = (lineaId: string, datos: { nombreCorto: string; username: string; password: string }) =>
  api<{ id: number }>(editoresRutasUrl(lineaId), { method: 'POST', body: datos });
export const cambiarAccesoEditorRutas = (lineaId: string, id: number, bloqueado: boolean) =>
  api<{ id: number; bloqueado: boolean }>(`${editoresRutasUrl(lineaId)}/${id}/acceso`, { method: 'PUT', body: { bloqueado } });

/** Pasajero registrado visto desde Plataforma (solo lectura). */
export interface AdminPasajero {
  documentId: string;
  username: string;
  nombreCorto?: string | null;
  email?: string | null;
  telefono?: string | null;
  documento?: string | null;
  confirmado: boolean;
  bloqueado: boolean;
  registradoEn: string | null;
  saldoBs: number;
  recargadoBs: number;
  recargasPendientes: number;
  pasajesUrbanos: number;
  boletos: number;
  ultimoMovimiento: string | null;
}
export interface AdminPasajeroFicha extends Omit<AdminPasajero, 'saldoBs' | 'recargadoBs' | 'recargasPendientes' | 'pasajesUrbanos' | 'boletos' | 'ultimoMovimiento'> {
  wallet: { saldoBs: number; movimientos: MovimientoWallet[] };
  boletos: (import('./types').BoletoMio & { compradoEn: string | null })[];
}
export const getAdminPasajeros = (buscar?: string) =>
  api<AdminPasajero[]>(`/api/admin/pasajeros${buscar ? `?buscar=${encodeURIComponent(buscar)}` : ''}`);
export const getAdminPasajero = (documentId: string) => api<AdminPasajeroFicha>(`/api/admin/pasajeros/${documentId}`);
export const crearEmpresa = (datos: {
  nombre: string;
  rif?: string;
  razonSocial?: string;
  terminalBase?: string;
  telefono?: string;
  logoId?: number;
  admin: { username: string; password: string; nombreCorto?: string };
}) => api<{ documentId: string; slug: string; contrato: null }>('/api/admin/empresas', { method: 'POST', body: datos });
export const actualizarEmpresa = (documentId: string, datos: Record<string, unknown>) =>
  api<{ actualizada: boolean }>(`/api/admin/empresas/${documentId}`, { method: 'PUT', body: datos });
export const getAdminLiquidaciones = (estado: string) =>
  api<AdminLiquidacion[]>(`/api/admin/liquidaciones?estado=${estado}`);
export const cobrarLiquidacion = (documentId: string, nota?: string) =>
  api<{ cobrada: boolean }>(`/api/admin/liquidaciones/${documentId}/cobrar`, { method: 'PUT', body: { nota } });
export const getAdminEventos = (params?: { tipo?: string; linea?: string }) => {
  const q = new URLSearchParams();
  if (params?.tipo) q.set('tipo', params.tipo);
  if (params?.linea) q.set('linea', params.linea);
  return api<AdminEvento[]>(`/api/admin/eventos?${q}`);
};
export const getAdminTasas = () => api<AdminTasas>('/api/admin/tasas');
export const setTasaManual = (moneda: 'BS' | 'COP', valor: number) =>
  api<{ registrada: boolean }>('/api/admin/tasas', { method: 'POST', body: { moneda, valor } });
export const refrescarBcv = () =>
  api<{ actualizada: boolean; valor?: number }>('/api/admin/tasas/refrescar-bcv', { method: 'POST', body: {} });

export const accesoPlataforma = (identifier: string, password: string, codigo?: string) =>
  api<{ requiere2fa?: true; jwt?: string; usuario?: UsuarioSesion }>('/api/plataforma/acceso', {
    method: 'POST',
    body: { identifier, password, codigo },
    auth: false,
  });
export const getSeguridad = () => api<{ totpHabilitado: boolean }>('/api/admin/seguridad');
export const generar2fa = () =>
  api<{ secreto: string; otpauthUri: string }>('/api/admin/seguridad/2fa/generar', { method: 'POST', body: {} });
export const activar2fa = (codigo: string) =>
  api<{ totpHabilitado: boolean }>('/api/admin/seguridad/2fa/activar', { method: 'POST', body: { codigo } });
export const desactivar2fa = (codigo: string) =>
  api<{ totpHabilitado: boolean }>('/api/admin/seguridad/2fa/desactivar', { method: 'POST', body: { codigo } });

/** Sube un archivo (`POST /api/upload`) y devuelve su id y su url. */
export const subirArchivo = async (archivo: File): Promise<{ id: number; url: string }> => {
  const fd = new FormData();
  fd.append('files', archivo);
  const jwt = (await import('../../stores/auth')).useAuth.getState().jwt;
  const res = await fetch(`${API_URL}/api/upload`, {
    method: 'POST',
    headers: jwt ? { Authorization: `Bearer ${jwt}` } : undefined,
    body: fd,
  });
  if (!res.ok) throw new Error('upload_fallo');
  const [f] = await res.json();
  return { id: f.id, url: f.url };
};

// ── Tasas de la empresa (administrador y cajero) ─────────────────────────────
export interface TasaLineaDetalle {
  valor: number;
  propia: boolean;
  fuente?: string | null;
  vigenteDesde?: string | null;
  plataforma: number;
}
export const getTasasLinea = () =>
  api<{ bs: TasaLineaDetalle; cop: TasaLineaDetalle }>('/api/empresa/tasas');
export const fijarTasaLinea = (moneda: 'BS' | 'COP', valor: number) =>
  api<{ registrada: boolean }>('/api/empresa/tasas', { method: 'POST', body: { moneda, valor } });
export const usarTasaPlataforma = (moneda: 'BS' | 'COP') =>
  api<{ propia: boolean }>(`/api/empresa/tasas/${moneda}`, { method: 'DELETE' });

// ── Wallet (pasajes urbanos) ─────────────────────────────────────────────────
export interface MovimientoWallet {
  documentId: string;
  tipo: string;
  estado: 'pendiente' | 'confirmado' | 'rechazado';
  montoBs: number;
  direccion: 'entrada' | 'salida';
  referencia?: string | null;
  contraparte?: string | null;
  unidad?: string | null;
  fecha: string;
  nota?: string | null;
}
export const getWallet = () =>
  api<{ saldoBs: number; saldoPendienteDispersionBs?: number; movimientos: MovimientoWallet[] }>('/api/wallet');
/** Con `comprobante` (captura del pago) va como multipart; sin él, JSON. */
export const reportarRecarga = (montoBs: number, referencia: string, banco?: string, comprobante?: File | null) => {
  let body: unknown = { montoBs, referencia, banco };
  if (comprobante) {
    const fd = new FormData();
    fd.append('montoBs', String(montoBs));
    fd.append('referencia', referencia);
    if (banco) fd.append('banco', banco);
    fd.append('comprobante', comprobante);
    body = fd;
  }
  return api<{ movimientoId: string; estado: string }>('/api/wallet/recargas', { method: 'POST', body });
};
/** A dónde transfiere el pasajero para recargar: lo fija el superadmin; `null` si aún no lo publicó. */
export interface PagoMovilPlataforma {
  banco: string;
  telefono: string;
  documento: string;
  titular: string | null;
  nota: string | null;
}
export const getPagoMovilPlataforma = () => api<PagoMovilPlataforma | null>('/api/ajustes/pago-movil', { auth: false });
export const fijarPagoMovilPlataforma = (datos: { banco: string; telefono: string; documento: string; titular?: string; nota?: string }) =>
  api<PagoMovilPlataforma>('/api/admin/ajustes/pago-movil', { method: 'PUT', body: datos });

/** Todas las cuentas de Butaca a las que se paga: recargas de wallet y pasajes sin cuenta. */
export interface DatosPagoPlataforma {
  pagoMovil: PagoMovilPlataforma | null;
  zelle: { correo: string; titular: string | null } | null;
  transferencia: { banco: string; cuenta: string; titular: string; documento: string | null } | null;
}
export const getDatosPago = () => api<DatosPagoPlataforma>('/api/ajustes/datos-pago', { auth: false });
export const fijarOtrasCuentas = (datos: { zelle?: { correo: string; titular?: string } | null; transferencia?: { banco: string; cuenta: string; titular: string; documento?: string } | null }) =>
  api<Omit<DatosPagoPlataforma, 'pagoMovil'>>('/api/admin/ajustes/otras-cuentas', { method: 'PUT', body: datos });

/** Una compra sin cuenta por verificar: todos sus boletos comparten salida y referencia. */
export interface CompraPorVerificar {
  clave: string;
  referencia: string | null;
  metodoPago: string | null;
  moneda: string | null;
  monto: number;
  montoBs: number;
  comprobanteUrl: string | null;
  creadoEn: string | null;
  linea: string | null;
  ruta: string | null;
  salida: string | null;
  conCuenta: boolean;
  contacto: { nombre: string | null; documento: string | null; telefono: string | null };
  boletos: { documentId: string; folio: string; asientoId: string; pasajero: string | null }[];
}
export const getComprasPorVerificar = () => api<CompraPorVerificar[]>('/api/admin/pagos-boletos');
export const verificarCompra = (boletos: string[], aprobar: boolean, nota?: string) =>
  api<{ ok: boolean; estadoPago: string }>('/api/admin/pagos-boletos/verificar', { method: 'POST', body: { boletos, aprobar, nota } });
export interface ReembolsoPlataforma {
  documentId: string;
  folio: string;
  linea: string | null;
  ruta: string | null;
  salida: string | null;
  anuladoEn: string | null;
  pasajeroNombre: string | null;
  pasajeroDocumento: string | null;
  pasajeroTelefono: string | null;
  metodoPago: string | null;
  monedaPago: string | null;
  montoCobrado: number;
  referenciaPago: string | null;
  /** false: se anuló antes de que Butaca confirmara el pago; revisar el banco antes de devolver. */
  pagoConfirmado: boolean;
}
/** Lo cobrado en caja de un turno que la línea deposita a Butaca, por moneda. */
export interface DepositoTaquilla {
  documentId: string;
  linea: string | null;
  turno: { documentId: string | null; cerradoEn: string | null; taquilla: string | null; cajero: string | null };
  moneda: 'BS' | 'USD' | 'COP';
  monto: number;
  montoBs: number;
  comisionBs: number;
  netoBs: number;
  boletos: number;
  /** `anulado`: sus boletos se anularon antes de reportarlo; no hay nada que depositar. */
  estado: 'pendiente' | 'reportado' | 'verificado' | 'rechazado' | 'anulado';
  referencia: string | null;
  banco: string | null;
  comprobanteUrl: string | null;
  reportadoEn: string | null;
  verificadoEn: string | null;
  nota: string | null;
}
export const getDepositos = () => api<DepositoTaquilla[]>('/api/depositos');
export const reportarDeposito = (documentId: string, referencia: string, banco?: string, archivo?: File | null) => {
  const fd = new FormData();
  fd.append('referencia', referencia);
  if (banco) fd.append('banco', banco);
  if (archivo) fd.append('comprobante', archivo);
  return api<{ estado: string }>(`/api/depositos/${documentId}/reportar`, { method: 'POST', body: fd });
};
export const getDepositosAdmin = () => api<DepositoTaquilla[]>('/api/admin/depositos');
export const verificarDeposito = (documentId: string, aprobar: boolean, nota?: string) =>
  api<{ estado: string }>(`/api/admin/depositos/${documentId}/verificar`, { method: 'POST', body: { aprobar, nota } });

export const getReembolsosPlataforma = () => api<ReembolsoPlataforma[]>('/api/admin/reembolsos');
export const marcarReembolsoPlataforma = (documentId: string, referencia?: string) =>
  api<{ reembolsado: boolean }>(`/api/admin/reembolsos/${documentId}/reembolsar`, { method: 'POST', body: { referencia } });

export interface TarjetaNfc {
  codigoPublico: string;
  titular: { documentId: string; nombre: string } | null;
  saldoBs: number | null;
}
export interface FichaTarjetaNfc extends TarjetaNfc {
  puedeVerChip: boolean;
}
export interface PagoRecargaNfc {
  montoBs: number;
  referencia: string;
  banco?: string;
}
const inventarioNfc = '/api/admin/tarjetas-nfc';
const rutaTarjetaNfc = (codigoPublico: string) => `${inventarioNfc}/${encodeURIComponent(codigoPublico)}`;
export const getTarjetaNfc = (codigoPublico: string) => api<FichaTarjetaNfc>(rutaTarjetaNfc(codigoPublico));
export interface TarjetaInventarioNfc {
  codigoPublico: string;
  creadaEn: string;
  titular: TarjetaNfc['titular'];
  puedeVerChip: boolean;
}
export interface PaginaInventarioNfc {
  tarjetas: TarjetaInventarioNfc[];
  total: number;
  pagina: number;
  porPagina: number;
}
export const getInventarioNfc = (filtros: { pagina: number; porPagina?: number; busqueda?: string }, signal?: AbortSignal) => {
  const consulta = new URLSearchParams({ pagina: String(filtros.pagina) });
  if (filtros.porPagina !== undefined) consulta.set('porPagina', String(filtros.porPagina));
  if (filtros.busqueda) consulta.set('busqueda', filtros.busqueda);
  return api<PaginaInventarioNfc>(`${inventarioNfc}?${consulta}`, { signal });
};
export const getChipTarjetaNfc = (codigoPublico: string, signal?: AbortSignal) =>
  api<{ codigoInterno: string }>(`${rutaTarjetaNfc(codigoPublico)}/chip`, { signal });
export const consultarChipNfc = (codigoInterno: string, signal?: AbortSignal) =>
  api<TarjetaNfc>(`${inventarioNfc}/lecturas/consultar`, { method: 'POST', body: { codigoInterno }, signal });
export interface TarjetaNfcEmitida {
  codigoPublico: string;
  codigoInterno: string;
}
export interface SolicitudLoteNfc {
  solicitudId: string;
  cantidad: number;
}
export interface LoteNfc extends SolicitudLoteNfc {
  tarjetas: TarjetaNfcEmitida[];
}
export interface LoteNfcReciente extends SolicitudLoteNfc {
  creadoEn: string;
  individual?: true;
}
export const solicitarLoteNfc = (solicitud: SolicitudLoteNfc) =>
  api<LoteNfc>(`${inventarioNfc}/lotes`, { method: 'POST', body: solicitud });
export const getLotesNfc = () => api<LoteNfcReciente[]>(`${inventarioNfc}/lotes/recientes`);
/** Recuperación de solicitudes individuales iniciadas antes de la emisión por lotes. */
export const solicitarTarjetaNfc = (solicitudId: string) =>
  api<TarjetaNfcEmitida>(`${inventarioNfc}/solicitar`, { method: 'POST', body: { solicitudId } });
export const vincularTarjetaNfc = (codigoPublico: string, pasajeroId: string) =>
  api<TarjetaNfc>(`${rutaTarjetaNfc(codigoPublico)}/vincular`, { method: 'POST', body: { pasajeroId } });
export const recargarTarjetaNfc = (codigoPublico: string, pago: PagoRecargaNfc) =>
  api<{ movimientoId: string; saldoBs: number }>(`${rutaTarjetaNfc(codigoPublico)}/recargas`, { method: 'POST', body: pago });

export interface RecargaPendiente {
  documentId: string;
  montoBs: number;
  /** Boletos de una compra con wallet que esperan esta recarga para cobrarse. */
  boletos?: { folio: string; asientoId: string; ruta: string | null; salida: string | null }[];
  referencia?: string | null;
  banco?: string | null;
  /** Captura del pago que subió el pasajero, relativa al API (`/uploads/…`). */
  comprobanteUrl?: string | null;
  fecha: string;
  pasajero?: string | null;
  telefono?: string | null;
}
export const getRecargasPendientes = () =>
  api<RecargaPendiente[]>('/api/admin/wallet/recargas');
export const verificarRecarga = (movimientoId: string, aprobar: boolean, nota?: string) =>
  api<{ estado: string }>(`/api/admin/wallet/recargas/${movimientoId}/verificar`, {
    method: 'POST',
    body: { aprobar, nota },
  });
/** El chequeo nocturno del ledger: la suma da cero, no hay movimientos huérfanos y lo cortado no cambió. */
export interface ChequeoLedger {
  fecha: string;
  hasta: number;
  cuentas: number;
  sumaTotalBs: number;
  huerfanos: number;
  descuadres: { cuentaId: number; antesBs: number; ahoraBs: number }[];
  ok: boolean;
}
export interface Conciliacion {
  custodiaEsperadaBs: number;
  porTipo: Record<string, number>;
  recargasPendientes: number;
  cuentas: { documentId: string; tipo: string; nombre: string; saldoBs: number }[];
  ultimoChequeo: ChequeoLedger | null;
}
export const getConciliacion = () => api<Conciliacion>('/api/admin/wallet/conciliacion');
export const correrChequeoLedger = () => api<ChequeoLedger>('/api/admin/wallet/chequeo', { method: 'POST' });

// ── Pasaje urbano ────────────────────────────────────────────────────────────
export interface UnidadUrbana {
  unidad: { documentId: string; numero: string };
  linea: { nombre: string };
  /** `null` = la unidad no tiene ruta urbana guardada: no cobra. */
  ruta: TarifaUrbana & {
    tipoViaje?: 'urbano' | 'extraurbano';
    documentId?: string;
    nombre: string;
    tarifaBs: number;
    /** Con tramos, el pasajero elige desde qué parada hasta cuál va. */
    tramos: import('../urbano').Tramo[];
    /** La ruta da la vuelta y regresa al origen. */
    circuito?: boolean;
    /** El cartel del parabrisas: por dónde pasa la buseta. */
    letreros?: string[];
    paradas: { orden: number; nombre: string; lat: number | null; lng: number | null }[];
    /** Parada más cercana a la buseta ahora: la propuesta para subirse. */
    paradaSugerida: number | null;
  } | null;
  enServicio: boolean;
  turnoId?: string | null;
}
export const getUnidadUrbana = (documentId: string) =>
  api<UnidadUrbana>(`/api/urbano/unidad/${documentId}`);
export interface ParadaTramo {
  orden: number;
  nombre: string;
}
/**
 * `clave`: una por INTENTO de pago, la misma en cada reintento de ese intento.
 * Si la respuesta se pierde (sin señal) y se reintenta, el servidor devuelve
 * el mismo pago (`repetido`) en vez de cobrar otra vez.
 */
export interface ReciboUrbano {
  pagado: boolean; pagoId?: string; repetido?: boolean; tipoPasaje?: TipoPasaje | null; medio?: 'qr' | 'nfc';
  cantidad?: number; totalBs?: number;
  tarifaBs: number; ruta: string; unidad: string; linea: string; desde: ParadaTramo | null; hasta: ParadaTramo | null;
  hora: string; saldoBs: number; saldoActualizado?: boolean;
}
export async function pagarPasajeUrbano(unidadId: string, clave: string, seleccion: { montoEsperadoBs: number; cantidad?: number; terminal?: string; turnoId?: string; rutaId?: string; tipoPasaje?: TipoPasaje; desdeOrden?: number; hastaOrden?: number }) {
  const controlador = new AbortController();
  const espera = setTimeout(() => controlador.abort(), 15_000);
  try {
    return await api<ReciboUrbano>('/api/urbano/pagar', {
      method: 'POST', body: { unidadId, idempotencyKey: clave, ...seleccion }, signal: controlador.signal,
    });
  } finally {
    clearTimeout(espera);
  }
}
export interface CobrosUrbanos extends TarifaUrbana {
  unidad: string;
  ruta: string | null;
  tarifaBs: number;
  porTramos?: boolean;
  pagos: { documentId: string; hora: string; pasajero: string; tipoPasaje?: TipoPasaje | null; medio?: 'nfc' | 'qr'; montoBs: number; cantidad?: number; desde?: ParadaTramo | null; hasta?: ParadaTramo | null }[];
  totalHoy: number;
  recaudoHoyBs: number;
}
export async function getUnidadesColector(lineaSlug: string, signal?: AbortSignal) {
  type UnidadColector = Pick<UnidadDto, 'documentId' | 'numero' | 'marcaModelo'>;
  const unidades: UnidadColector[] = [];
  const q = new URLSearchParams({ 'filters[linea][slug][$eq]': lineaSlug, sort: 'numero', 'pagination[pageSize]': '100' });
  for (let pagina = 1; ; pagina++) {
    q.set('pagination[page]', String(pagina));
    const lote = await api<UnidadColector[]>(`/api/unidades?${q}`, { signal });
    unidades.push(...lote);
    if (lote.length < 100) return unidades;
  }
}
export const getCobrosUrbanos = (unidad: string) =>
  api<CobrosUrbanos>(`/api/urbano/cobros?unidad=${unidad}`);
export interface MapaRutaUrbana extends TarifaUrbana {
  puntoEmbarque?: PuntoEmbarqueDto;
  nombre: string;
  linea: string;
  tarifaBs: number;
  tramos?: import('../urbano').Tramo[];
  letreros?: string[];
  recorrido: [number, number][];
  /** Dónde para la buseta: la primera es el origen y la última el destino. */
  paradas?: { nombre: string; orden: number; lat: number; lng: number }[];
}
/** Ruta urbana en el listado público: lo que ve quien espera en la parada. */
export interface RutaUrbanaPublica extends TarifaUrbana {
  puntoEmbarque?: PuntoEmbarqueDto;
  documentId: string;
  nombre: string;
  linea: string | null;
  tarifaBs: number;
  /** Con tramos: el pasaje más caro (tarifaBs es el más barato). */
  tarifaHastaBs?: number;
  porTramos?: boolean;
  /** El cartel del parabrisas. */
  letreros?: string[];
  origen: string | null;
  destino: string | null;
  paradas: number;
  busetasEnCamino: number;
}

export async function getCatalogoRutasUrbanas(conSesion: boolean, signal?: AbortSignal) {
  const rutas: RutaUrbanaPublica[] = [];
  const q = new URLSearchParams({ vista: 'catalogo' });
  type PaginaUrbana = { rutas: RutaUrbanaPublica[]; siguienteCursor: number | null };
  while (true) {
    const pagina = await api<PaginaUrbana | RutaUrbanaPublica[]>(`/api/urbano/rutas?${q}`, { auth: conSesion, signal });
    if (Array.isArray(pagina)) return pagina;
    rutas.push(...pagina.rutas);
    if (pagina.siguienteCursor === null) break;
    q.set('cursor', String(pagina.siguienteCursor));
  }
  return rutas.sort((a, b) => b.busetasEnCamino - a.busetasEnCamino || a.nombre.localeCompare(b.nombre, 'es'));
}

export const getMapaRutaUrbana = (rutaId: string, signal?: AbortSignal) =>
  api<MapaRutaUrbana>(`/api/urbano/rutas/${rutaId}/mapa`, { signal });

export interface BusetaCercana {
  numero: string;
  ruta: string;
  rutaId: string;
  distanciaMaximaMetros: number;
  parada?: string;
}

export const getBusetasCercanas = (punto: { lat: number; lng: number }, rutaId: string, paradaOrden?: number, signal?: AbortSignal) =>
  api<BusetaCercana[]>('/api/urbano/busetas-cercanas', {
    method: 'POST', body: { ...punto, rutaId, paradaOrden }, signal,
  });

// Rutas urbanas (empresa)
/** Parada de una ruta urbana: la primera es el origen y la última el destino. */
export interface ParadaUrbana {
  lugarId?: number | null;
  nombre: string;
  orden: number;
  lat: number;
  lng: number;
  /** Solo en el editor: precio del tramo que termina aquí (si esta parada es un corte de tarifa). */
  cortePrecioBs?: string;
  /** Solo en el editor: cómo va el tramo de esta parada a la siguiente (puntos de paso o a mano). */
  tramo?: TramoTrazado;
}
/** Parada común de la línea: con nombre, se reusa en varias rutas. */
export interface ParadaComun {
  id: number;
  nombre: string;
  lat: number;
  lng: number;
}
export const getParadasComunes = () => api<ParadaComun[]>('/api/empresa/paradas-urbanas');
export const crearParadaComun = (p: { nombre: string; lat: number; lng: number }) => api<ParadaComun>('/api/empresa/paradas-urbanas', { method: 'POST', body: p });
export const editarParadaComun = (id: number, p: { nombre?: string; lat?: number; lng?: number }) => api<ParadaComun>(`/api/empresa/paradas-urbanas/${id}`, { method: 'PUT', body: p });
export const borrarParadaComun = (id: number) => api<{ borrada: boolean }>(`/api/empresa/paradas-urbanas/${id}`, { method: 'DELETE' });

/** Un tramo del recorrido entre dos paradas: por las calles pasando por los puntos de paso, o dibujado a mano. */
export interface TramoTrazado {
  modo: 'calles' | 'mano';
  puntos: [number, number][];
}
export interface RutaUrbanaDto extends TarifaUrbana {
  puntoEmbarque?: PuntoEmbarqueDto;
  id: number;
  documentId: string;
  nombre: string;
  tarifaBs: number;
  /** Cortes históricos entre paradas. */
  tramos?: import('../urbano').Tramo[];
  /** Sale y vuelve al mismo punto: el recorrido cierra de la última parada al origen. */
  circuito?: boolean;
  /** El cartel del parabrisas («5ta Avenida», «Centro», «Directo»…). */
  letreros?: string[];
  activa: boolean;
  /** Trazo sobre las calles (lo calcula el editor entre paradas). */
  recorrido?: [number, number][] | null;
  /** Cómo se arma cada tramo: `desde` es el orden de la parada donde empieza. */
  trazado?: (TramoTrazado & { desde: number })[];
  paradas?: ParadaUrbana[];
}
/** Catálogo de etiquetas de rutas de la línea («5ta Avenida», «Centro», «Directo»). */
export const getEtiquetasRutas = () => api<string[]>('/api/empresa/etiquetas-rutas');
export const guardarEtiquetaRuta = (texto: string) => api<string[]>('/api/empresa/etiquetas-rutas', { method: 'POST', body: { texto } });
export const borrarEtiquetaRuta = (texto: string) => api<string[]>(`/api/empresa/etiquetas-rutas/${encodeURIComponent(texto)}`, { method: 'DELETE' });
export const getRutasUrbanas = () => catalogoDeRutas(pagina =>
  api<RutaUrbanaDto[]>(`/api/rutas-urbanas?populate[paradas]=true&sort=nombre&pagination[pageSize]=100&pagination[page]=${pagina}`)
);
export const guardarRutaUrbana = (documentId: string | null, data: Record<string, unknown>) =>
  documentId
    ? api<RutaUrbanaDto>(`/api/rutas-urbanas/${documentId}`, { method: 'PUT', body: { data } })
    : api<RutaUrbanaDto>('/api/rutas-urbanas', { method: 'POST', body: { data } });
export const eliminarRutaUrbana = (documentId: string) =>
  api<unknown>(`/api/rutas-urbanas/${documentId}`, { method: 'DELETE' });

// Servicio urbano por unidad (empresa)
export interface ServicioUrbanoUnidad {
  /** Catálogo: las rutas que esta unidad PUEDE hacer. */
  rutasUrbanaIds: string[];
  /** El turno es del CONDUCTOR: quién maneja, qué ruta hace y desde cuándo. */
  turnoEnCurso: {
    documentId: string;
    conductor: string;
    ruta: string | null;
    rutaId: string | null;
    abiertoEn: string;
    modo: 'urbano' | 'largo';
  } | null;
  /** La unidad quedó marcada en servicio sin turno que lo respalde. */
  desincronizada: boolean;
  repartoUrbano: { lineaPct: number; propietarioPct: number; conductorPct: number };
  propietarioUsuarioId: number | null;
}
/** Destraba un turno que quedó abierto y limpia las banderas de la unidad. */
export const cerrarTurnoDeUnidad = (unidadId: string) =>
  api<{ cerrado: boolean }>(`/api/unidades/${unidadId}/cerrar-turno`, { method: 'POST' });
export const getServicioUrbano = (unidadId: string) =>
  api<ServicioUrbanoUnidad>(`/api/unidades/${unidadId}/servicio-urbano`);
type RepartoUnidad = Pick<ServicioUrbanoUnidad, 'repartoUrbano' | 'propietarioUsuarioId'>;
export const getRepartoUnidad = (unidadId: string) => api<RepartoUnidad>(`/api/unidades/${unidadId}/reparto-abordo`);
export const guardarRepartoUnidad = (unidadId: string, reparto: RepartoUnidad) =>
  api<{ guardado: boolean }>(`/api/unidades/${unidadId}/reparto-abordo`, { method: 'PUT', body: reparto });
export const guardarServicioUrbano = (
  unidadId: string,
  datos: {
    rutasUrbanaIds: string[];
    repartoUrbano?: { lineaPct: number; propietarioPct: number; conductorPct: number };
    propietarioUsuarioId?: number | null;
  }
) => api<{ guardado: boolean }>(`/api/unidades/${unidadId}/servicio-urbano`, { method: 'POST', body: datos });

// ── Etiquetas físicas de equipaje por unidad ─────────────────────────────────
export interface ResumenEtiquetas {
  total: number;
  libres: number;
  usadas: number;
  rangos: string[];
}
export const getResumenEtiquetas = (unidadId: string) =>
  api<ResumenEtiquetas>(`/api/unidades/${unidadId}/etiquetas/resumen`);
export const cargarEtiquetas = (
  unidadId: string,
  datos: { prefijo: string; desde: number; hasta: number }
) =>
  api<{ creadas: number; repetidas: number }>(`/api/unidades/${unidadId}/etiquetas`, {
    method: 'POST',
    body: datos,
  });

// ── Cobro de la pieza de equipaje extra (wallet del pasajero) ────────────────
export interface CobroEquipaje {
  codigo: string;
  montoBs: number;
  estado: 'pendiente' | 'pagada' | 'vencido';
  pasajero: string | null;
  asientoId: string | null;
  linea: string | null;
  unidad: string | null;
  viaje: string | null;
}
/** Público: el pasajero escanea el QR del conductor y ve qué le cobran. */
export const getCobroEquipaje = (token: string) =>
  api<CobroEquipaje>(`/api/equipaje/cobro/${token}`);
export const pagarCobroEquipaje = (token: string) =>
  api<{ montoBs: number; saldoBs: number; repetido: boolean }>(
    `/api/equipaje/cobro/${token}/pagar`,
    { method: 'POST' }
  );

// ── Bodega de equipaje de una salida ─────────────────────────────────────────
export interface PiezaBodega {
  documentId: string;
  codigo: string;
  origenEtiqueta: 'empresa' | 'app';
  esExtra: boolean;
  cobroBs: number;
  estadoCobro: 'incluida' | 'cobrada' | 'pendiente' | 'exonerada';
  estado: 'a_bordo' | 'entregada' | 'no_reclamada';
  fragil: boolean;
  nota: string | null;
  entregadaEn: string | null;
  pasajero: string | null;
  asientoId: string | null;
  bajaEn: string | null;
}
export const getBodega = (salidaId: string) =>
  api<{
    piezas: PiezaBodega[];
    resumen: {
      total: number;
      aBordo: number;
      entregadas: number;
      extrasPendientes: number;
      montoPendienteBs: number;
    };
  }>(`/api/salidas/${salidaId}/bodega`);

// ── Cobro wallet por QR fijo de taquilla ─────────────────────────────────────
export interface ResumenCobro {
  lineaNombre: string;
  taquillaNombre: string;
  terminal?: string | null;
  origen?: string | null;
  destino?: string | null;
  fechaHoraSalida: string;
  unidadNumero?: string | null;
  asientos: string[];
  pasajeros: { asientoId: string; nombre: string }[];
  totalUsd: number;
  totalBs: number;
  tasaBcv: number;
}
export interface CobroTaquilla {
  documentId: string;
  estado: 'pendiente' | 'pagando' | 'pagado' | 'cancelado' | 'expirado';
  expiraEn: string;
  totalBs: number;
  resultado?: { boletos: unknown[]; resumen: ResumenCobro } | null;
}
export const crearCobroTaquilla = (datos: {
  reservaToken: string;
  pasajeros: { asientoId: string; nombre: string; documento?: string }[];
  turnoId: string;
}) =>
  api<{ documentId: string; totalBs: number; expiraEn: string }>('/api/cobros-taquilla', {
    method: 'POST',
    body: datos,
  });
export const getCobroTaquilla = (documentId: string) =>
  api<CobroTaquilla>(`/api/cobros-taquilla/${documentId}`);
export const cancelarCobroTaquilla = (documentId: string) =>
  api<{ cancelado: boolean }>(`/api/cobros-taquilla/${documentId}/cancelar`, { method: 'POST' });
export const getCobroDeTaquilla = (taquillaId: string) =>
  api<{
    taquilla: { nombre: string; terminal?: string | null; linea: string };
    cobro: { documentId: string; estado: string; expiraEn: string; resumen: ResumenCobro; totalBs: number } | null;
  }>(`/api/cobros-taquilla/taquilla/${taquillaId}`, { auth: false });
export const pagarCobroTaquilla = (documentId: string) =>
  api<{
    pagado: boolean;
    folios: string[];
    boletos: { folio: string; qrId: string; asientoId: string; pasajeroNombre: string }[];
    totalBs: number;
    saldoBs: number;
  }>(`/api/cobros-taquilla/${documentId}/pagar`, { method: 'POST' });

// Retiros
export const solicitarRetiro = (montoBs: number, datosPago: string) =>
  api<{ movimientoId: string }>('/api/wallet/retiros', { method: 'POST', body: { montoBs, datosPago } });
export const getWalletLinea = () => api<{ saldoBs: number; disponibleBs?: number; movimientos: MovimientoWallet[] }>('/api/empresa/wallet');
export interface RepartoConductor {
  lineaId: number; linea: string; conductorId: number | null; conductor: string | null;
  urbanos: number; extraurbanos: number; cobradoBs: number; conductorBs: number;
  lineaBs: number; propietarioBs: number; comisionBs: number;
}
export const getRepartosAbordo = (ambito: 'empresa' | 'admin') =>
  api<RepartoConductor[]>(`/api/${ambito}/wallet/repartos-abordo`);
/** Cuenta bancaria o pago móvil de la línea para recibir retiros; se guarda una vez. */
export interface CuentaRetiro {
  id: string;
  tipo: 'pago_movil' | 'transferencia';
  alias: string | null;
  banco: string;
  numero: string;
  titular: string;
  documento: string | null;
  predeterminada: boolean;
}
export const getCuentasRetiro = () => api<CuentaRetiro[]>('/api/empresa/cuentas-retiro');
export const guardarCuentaRetiro = (c: Partial<CuentaRetiro> & { tipo: CuentaRetiro['tipo']; banco: string; numero: string; titular: string }) =>
  api<CuentaRetiro>('/api/empresa/cuentas-retiro', { method: 'POST', body: c });
export const eliminarCuentaRetiro = (id: string) => api<{ eliminado: boolean }>(`/api/empresa/cuentas-retiro/${id}`, { method: 'DELETE' });
export const retiroLinea = (montoBs: number, cuentaId: string) =>
  api<{ movimientoId: string }>('/api/empresa/wallet/retiros', { method: 'POST', body: { montoBs, cuentaId } });
export interface RetiroPendiente {
  documentId: string;
  montoBs: number;
  titular?: string | null;
  tipoTitular?: string | null;
  datosPago?: string | null;
  fecha: string;
}
export const getRetirosPendientes = () => api<RetiroPendiente[]>('/api/admin/wallet/retiros');
export const resolverRetiro = (movimientoId: string, aprobar: boolean, referencia?: string) =>
  api<{ resuelto: boolean }>(`/api/admin/wallet/retiros/${movimientoId}/resolver`, {
    method: 'POST',
    body: { aprobar, referencia },
  });

// ── Contratos y módulos — viven en el servidor nuevo (Nest) ──────────────────
export type ClaveModulo = 'flota' | 'mantenimiento' | 'boleteria' | 'taquilla' | 'equipaje' | 'urbano';
export interface ModuloCatalogo {
  clave: ClaveModulo;
  nombre: string;
  descripcion: string;
  depende: ClaveModulo[];
  cobro: 'comision' | 'por_bus' | 'ninguno';
}
/** Cómo se vende la plataforma: un plan preajusta los módulos y su forma de cobro. */
export type ClavePlan = 'mantenimiento' | 'venta' | 'completo' | 'personalizado';
export interface PlanCatalogo {
  clave: Exclude<ClavePlan, 'personalizado'>;
  nombre: string;
  descripcion: string;
  modulos: ClaveModulo[];
  cobro: 'por_bus' | 'comision';
}
export type EstadoContrato = 'vigente' | 'por_vencer' | 'vencido';
export interface Contrato {
  documentId: string;
  linea: { documentId: string; nombre: string; slug: string };
  central?: { documentId: string; nombre: string } | null;
  politicaReparto?: import('./organizacion').PoliticaReparto | null;
  version: number;
  plan: ClavePlan;
  modulos: ClaveModulo[];
  comisionPct: number;
  montoBusUsd: number;
  diasGracia: number;
  vigenteDesde: string;
  vigenteHasta: string | null;
  /** Plazo en meses; `venceEn` es el último día en que rige (inclusive). Sin plazo = indefinido. */
  plazoMeses: number | null;
  venceEn: string | null;
  estado: EstadoContrato;
  diasRestantes: number | null;
  notas: string | null;
  creadoEn: string;
}
export interface ResumenContratoLinea {
  linea: { documentId: string; nombre: string; slug: string; activa: boolean };
  contrato: Contrato | null;
  central?: { documentId: string; nombre: string } | null;
  excepcionReparto?: (import('./organizacion').PoliticaReparto & { contratoId: string }) | null;
}
/** Lo que ve el personal de una línea: `sinContrato` y `vencido` = nada abierto. */
export interface MiContrato {
  sinContrato: boolean;
  /** La boletería de la línea carga rutas y salidas por la API: el panel queda en solo lectura. */
  integracionActiva?: boolean;
  vencido: boolean;
  modulos: ClaveModulo[];
  contrato: Contrato | null;
}
export const getCatalogoModulos = () => api<ModuloCatalogo[]>('/api/admin/contratos/modulos');
export const getCatalogoPlanes = () => api<PlanCatalogo[]>('/api/admin/contratos/planes');
export const getAdminContratos = () => api<ResumenContratoLinea[]>('/api/admin/contratos');
export const getHistorialContratos = (lineaId: string) => api<Contrato[]>(`/api/admin/contratos/linea/${lineaId}`);
export const crearContrato = (datos: {
  lineaId?: string;
  centralId?: string;
  plan?: ClavePlan;
  modulos: ClaveModulo[];
  comisionPct: number;
  montoBusUsd: number;
  diasGracia: number;
  vigenteDesde?: string;
  plazoMeses?: number | null;
  notas?: string;
  politicaReparto?: import('./organizacion').PoliticaReparto;
}) => api<Contrato>('/api/admin/contratos', { method: 'POST', body: datos });
export const getMiContrato = () => api<MiContrato>('/api/contratos/mio');

// ── Facturas por bus ────────────────────────────────────────────────────────
export type EstadoFactura = 'pendiente' | 'por_verificar' | 'pagada' | 'vencida';
export interface Factura {
  documentId: string;
  linea: { documentId: string; nombre: string; slug: string };
  central?: { documentId: string; nombre: string } | null;
  contratoDocumentId: string;
  periodo: string;
  buses: number;
  montoBusUsd: number;
  montoUsd: number;
  tasaBs: number;
  montoBs: number;
  estado: EstadoFactura;
  emitidaEn: string;
  venceEn: string;
  referencia: string | null;
  banco: string | null;
  pagoReportadoEn: string | null;
  verificadaEn: string | null;
  notaRechazo: string | null;
  detalle: { documentId: string; numero: string; placa: string | null; estado: string; linea?: string }[] | null;
}
export const getAdminFacturas = (params?: { estado?: string; linea?: string }) => {
  const q = new URLSearchParams();
  if (params?.estado) q.set('estado', params.estado);
  if (params?.linea) q.set('linea', params.linea);
  return api<Factura[]>(`/api/admin/facturas?${q}`);
};
export const generarFacturas = (periodo?: string) =>
  api<{ periodo: string; generadas: Factura[]; omitidas: number }>('/api/admin/facturas/generar', {
    method: 'POST',
    body: periodo ? { periodo } : {},
  });
export const vencerFacturas = () =>
  api<{ vencidas: number }>('/api/admin/facturas/vencer', { method: 'POST', body: {} });
export const verificarFactura = (documentId: string, aprobada: boolean, nota?: string) =>
  api<Factura>(`/api/admin/facturas/${documentId}/verificar`, { method: 'POST', body: { aprobada, nota } });
export const getMisFacturas = (titular: 'empresa' | 'central' = 'empresa') => api<Factura[]>(`/api/${titular}/facturas`);
export const reportarPagoFactura = (documentId: string, referencia: string, banco?: string, titular: 'empresa' | 'central' = 'empresa') =>
  api<Factura>(`/api/${titular}/facturas/${documentId}/pagar`, { method: 'POST', body: { referencia, banco } });

// ── Rastreo de la flota (Mantenimiento y Urbano) ─────────────────────────────
export interface UnidadEnVivo {
  documentId: string;
  numero: string;
  placa: string | null;
  estado: string | null;
  chofer: string | null;
  posicion: { lat: number; lng: number; hora: string | null; haceSeg: number | null; viva: boolean } | null;
  jornada: { modo: 'urbano' | 'largo' | 'jornada'; abiertoEn: string | null } | null;
  /** La ruta urbana que hace (o la primera de su catálogo), para dibujarla de fondo. */
  ruta: { documentId: string; nombre: string } | null;
}
export interface Recorrido {
  unidad: string;
  desde: string;
  hasta: string;
  total: number;
  puntos: { lat: number; lng: number; hora: string; velocidadKmh: number | null }[];
}
export const getFlotaEnVivo = () => api<UnidadEnVivo[]>('/api/empresa/flota-en-vivo');
export const getRecorrido = (unidadId: string, desde?: string, hasta?: string) => {
  const q = new URLSearchParams();
  if (desde) q.set('desde', desde);
  if (hasta) q.set('hasta', hasta);
  return api<Recorrido>(`/api/unidades/${unidadId}/recorrido${q.size ? `?${q}` : ''}`);
};

// ── Integraciones (API externa de la boletería de la línea) ──────────────────
export interface Integracion {
  documentId: string;
  linea: { documentId: string; nombre: string };
  nombre: string;
  clavePrefijo: string;
  webhookUrl: string | null;
  webhookConfigurado: boolean;
  activa: boolean;
  ultimoUsoEn: string | null;
  claveRotadaEn: string | null;
  creadaEn: string | null;
}
/** Solo al crear o rotar: la clave y el secreto se muestran UNA vez. */
export type IntegracionConSecretos = Integracion & { clave?: string; webhookSecreto?: string };
export interface EntregaWebhook {
  documentId: string;
  tipo: string;
  entidadId: string | null;
  estado: 'pendiente' | 'entregado' | 'fallido';
  intentos: number;
  ultimoStatus: number | null;
  ultimoError: string | null;
  proximoIntentoEn: string | null;
  entregadoEn: string | null;
  creadoEn: string | null;
}
export const getIntegraciones = () => api<Integracion[]>('/api/admin/integraciones');
export const crearIntegracion = (datos: { lineaId: string; nombre: string; webhookUrl?: string }) =>
  api<IntegracionConSecretos>('/api/admin/integraciones', { method: 'POST', body: datos });
export const actualizarIntegracion = (id: string, datos: { nombre?: string; webhookUrl?: string | null; activa?: boolean }) =>
  api<IntegracionConSecretos>(`/api/admin/integraciones/${id}`, { method: 'PUT', body: datos });
export const rotarClaveIntegracion = (id: string) => api<IntegracionConSecretos>(`/api/admin/integraciones/${id}/rotar-clave`, { method: 'POST', body: {} });
export const rotarSecretoIntegracion = (id: string) => api<IntegracionConSecretos>(`/api/admin/integraciones/${id}/rotar-secreto`, { method: 'POST', body: {} });
export const getEntregasIntegracion = (id: string, estado?: string) => api<EntregaWebhook[]>(`/api/admin/integraciones/${id}/entregas${estado ? `?estado=${estado}` : ''}`);
export const reintentarEntrega = (id: string, eventoId: string) => api<{ ok: boolean }>(`/api/admin/integraciones/${id}/entregas/${eventoId}/reintentar`, { method: 'POST', body: {} });
export const probarWebhook = (id: string) => api<{ documentId: string }>(`/api/admin/integraciones/${id}/probar`, { method: 'POST', body: {} });

// ── Conectores (Solo boletería: Butaca consume la API de la línea) ──────────
export interface Conector {
  documentId: string;
  linea: { documentId: string; nombre: string };
  tipo: string;
  nombre: string;
  activo: boolean;
  ultimaSyncEn: string | null;
  ultimoError: string | null;
  creadoEn: string | null;
}
export interface ResultadoSync {
  rutas: number;
  unidades: number;
  salidasNuevas: number;
  salidasActualizadas: number;
}
export const getConectores = () => api<Conector[]>('/api/admin/conectores');
export const crearConector = (datos: { lineaId: string; tipo: string; nombre: string; config: unknown }) =>
  api<Conector>('/api/admin/conectores', { method: 'POST', body: datos });
export const actualizarConector = (id: string, datos: { activo?: boolean; nombre?: string; config?: unknown }) =>
  api<Conector>(`/api/admin/conectores/${id}`, { method: 'PUT', body: datos });
export const sincronizarConector = (id: string) => api<ResultadoSync>(`/api/admin/conectores/${id}/sincronizar`, { method: 'POST', body: {} });

// ── Avisos de ruta (guías de rutas que todavía no se venden) ─────────────────
export const avisarRuta = (datos: { origen: string; destino: string; telefono: string; nombre?: string }) =>
  api<{ ok: boolean }>('/api/avisos-ruta', { method: 'POST', body: datos });
export interface DemandaRutas {
  total: number;
  rutas: { origen: string; destino: string; avisos: number; pendientes: number; ultimaSemana: number; ultimo: string }[];
}
export const getDemandaRutas = () => api<DemandaRutas>('/api/admin/avisos-ruta');
export const getTelefonosRuta = (origen: string, destino: string) =>
  api<{ id: number; telefono: string; nombre: string | null; creado: string; avisadoEn: string | null }[]>(
    `/api/admin/avisos-ruta/telefonos?origen=${encodeURIComponent(origen)}&destino=${encodeURIComponent(destino)}`
  );
export const marcarAvisados = (origen: string, destino: string) =>
  api<{ avisados: number }>('/api/admin/avisos-ruta/avisados', { method: 'POST', body: { origen, destino } });

// ── Visitas desde Instagram ──────────────────────────────────────────────────
export interface VisitasOrigen {
  origen: string;
  hoy: number;
  semana: number;
  mes: number;
  dias: { dia: string; visitas: number }[];
}
export const getVisitas = () => api<VisitasOrigen[]>('/api/admin/visitas');

export interface TurnoDeUnidad {
  documentId: string;
  estado: 'abierto' | 'cerrado';
  tipoViaje: string;
  abiertoEn: string | null;
  cerradoEn: string | null;
  venceEn?: string | null;
  conductor: string | null;
  unidad: string | null;
  ruta: string | null;
  rutaId?: string | null;
  km: number;
  vueltas?: number;
  pasajeros?: number;
  cierre: { pasajeros: number; cobradoBs: number; motivo?: string } | null;
}
export interface TotalesTurnos {
  turnos: number; activos: number; pasajeros: number; cobradoBs: number; abonoConductorBs: number;
  km: number; vueltas: number; minutos: number;
}
export interface MetricasDeTurno {
  lugaresPago: { conGps: number; sinGps: number; puntos: { lat: number; lng: number; nombre: string | null; pagos: number; qr: number; tarjeta: number }[] };
  vueltas: { inicio: string; fin: string; segundos: number }[];
  promedioSegundos: number | null;
  recorridoRuta: { lat: number; lng: number }[];
}
export interface RegistroTurno {
  turno: TurnoDeUnidad;
  pasajeros: { nombre: string | null; hora: string | null; tipo: 'cobro' | 'validacion'; boleto: string | null; medio: string | null; montoBs: number | null; cantidad?: number }[];
  recorrido: { total: number; puntos: { lat: number; lng: number; hora: string }[] };
  resumen?: TotalesTurnos;
  metricas?: MetricasDeTurno | null;
}
export interface FiltroTurnos { dia?: string; desde?: string; hasta?: string; rutaId?: string; unidadId?: string }
function parametrosTurnos(filtro: FiltroTurnos, pagina?: number) {
  const q = new URLSearchParams();
  if (filtro.dia) q.set('dia', filtro.dia);
  if (filtro.desde) q.set('desde', filtro.desde);
  if (filtro.hasta) q.set('hasta', filtro.hasta);
  if (filtro.rutaId) q.set('rutaId', filtro.rutaId);
  if (filtro.unidadId) q.set('unidadId', filtro.unidadId);
  if (pagina !== undefined) q.set('pagina', String(pagina));
  return q;
}
export const getTurnosEmpresa = (filtro: FiltroTurnos, pagina: number) =>
  api<TurnoDeUnidad[]>(`/api/empresa/turnos-conductor?${parametrosTurnos(filtro, pagina)}`);
export const getResumenTurnos = (filtro: FiltroTurnos) =>
  api<{ totales: TotalesTurnos; rutas: (TotalesTurnos & { rutaId: string | null; ruta: string | null })[] }>(
    `/api/empresa/turnos-conductor/resumen?${parametrosTurnos(filtro)}`,
  );
export const getMetricasRutaTurnos = (rutaId: string, filtro: FiltroTurnos) =>
  api<MetricasDeTurno & { totales: TotalesTurnos; vueltasMedidas: number }>(
    `/api/empresa/turnos-conductor/rutas/${encodeURIComponent(rutaId)}?${parametrosTurnos(filtro)}`,
  );
export const getRegistroTurno = (id: string) => api<RegistroTurno>(`/api/turnos-conductor/${encodeURIComponent(id)}/registro`);
