/** Contratos TS de la API — espejo de los endpoints del backend (api/). */

// ── Tasas ────────────────────────────────────────────────────────────────────
export interface TasasVigentes {
  bcv: number;
  cop: number;
  bsPropia?: boolean;
  vigenteDesde: string | null;
  serverTime: string;
}

// ── Empresas (líneas) ────────────────────────────────────────────────────────
export interface LineaDto {
  documentId: string;
  nombre: string;
  slug: string;
  razonSocial?: string;
  rif?: string;
  terminalBase?: string;
  telefono?: string;
  tasaTerminalUsd: number;
  seguroViajeUsd: number;
  /** Equipaje del turno largo: etiquetas del talonario de la empresa o generadas por la app. */
  modoEtiquetaEquipaje?: 'empresa' | 'app';
  piezasIncluidasPorBoleto?: number;
  tarifaPiezaExtraUsd?: number;
}

// ── Salidas (listado paginado, sintaxis REST heredada) ───────────────────────
/** Parada intermedia del itinerario: donde el conductor puede dejar pasajeros. */
export interface ParadaRuta {
  lugarId?: number | null;
  nombre: string;
  ciudad?: string | null;
  orden: number;
  minutosDesdeOrigen?: number | null;
  minutosDeParada?: number | null;
}

export interface LugarRuta {
  nombre: string | null;
  lat: number | null;
  lng: number | null;
}

export interface PuntoEmbarqueDto extends LugarRuta {
  tipo: 'terminal' | 'parada';
}

export const NOMBRE_TIPO_VIAJE = { urbano: 'Urbano', nacional: 'Nacional', extraurbano: 'Extraurbano', tours: 'Tours' } as const;
export type TipoSalida = keyof typeof NOMBRE_TIPO_VIAJE;
export type TipoViaje = Exclude<TipoSalida, 'urbano'>;
export type NombreTipoViaje = (typeof NOMBRE_TIPO_VIAJE)[TipoViaje];
export const MODALIDADES = ['Urbano', NOMBRE_TIPO_VIAJE.extraurbano, NOMBRE_TIPO_VIAJE.nacional, NOMBRE_TIPO_VIAJE.tours] as const;
export type Modalidad = (typeof MODALIDADES)[number];

export interface RutaDto {
  activa?: boolean;
  /** Id numérico: sirve para enlazar la ida con su vuelta (inversaId). */
  id: number;
  documentId: string;
  codigo: string;
  nombre: string;
  tipoViaje: TipoViaje;
  tarifaBs?: number | null;
  tarifaLargaBs?: number | null;
  origen: string;
  destino: string;
  duracionMin: number;
  distanciaKm: number;
  /** Ida y vuelta: id (numérico) de la ruta de vuelta enlazada; la línea las ve como una sola. */
  inversaId?: number | null;
  idaYVuelta?: boolean;
  /** Punto de salida de este sentido, con el nombre o las coordenadas indicadas por la línea. */
  puntoEmbarque?: PuntoEmbarqueDto | null;
  origenLugarId?: number | null;
  destinoLugarId?: number | null;
  origenLugar?: LugarRuta | null;
  destinoLugar?: LugarRuta | null;
  tarifas?: { claseServicio: string; precioUsd: number }[];
  paradas?: ParadaRuta[];
}

export interface UnidadResumenDto {
  documentId: string;
  numero: string;
  marcaModelo: string;
  amenidades?: string[];
  configuracionAsientos?: ConfiguracionAsientos;
  estado?: string;
}

export interface SalidaDto {
  duracionTurnoMin?: number | null;
  venceTurnoEn?: string | null;
  enlaceSeguimiento?: string;
  rampaId?: number | null;
  embarqueLugarId?: number | null;
  documentId: string;
  fechaHoraSalida: string;
  fechaHoraLlegada: string | null;
  rampa: string;
  estado: 'programada' | 'abordando' | 'en_ruta' | 'finalizada' | 'cancelada';
  fechaHoraLlegadaReal?: string | null;
  preciosUsd: Record<string, number>;
  /** El bus viaja sin pasajeros (p. ej. regreso vacío): no se vende. */
  sinPasajeros?: boolean;
  /** Salidas programadas juntas (calendario o semanal) comparten serie. */
  serieId?: string | null;
  /** Conductor asignado; opcional hasta el momento de salir. */
  chofer?: { documentId: string; nombre: string | null } | null;
  /** Puestos del bus (0 sin bus: no se vende hasta tenerlo). */
  capacidad?: number;
  /** Puestos vendidos o apartados (solo lo ve la línea). */
  vendidos?: number;
  /** Compras en curso ahora mismo (puestos apartados pagándose). */
  comprando?: number;
  ruta?: Omit<RutaDto, 'tipoViaje'> & { tipoViaje: TipoSalida };
  unidad?: UnidadResumenDto;
  linea?: { documentId: string; nombre: string; slug: string };
  reporteSalida?: ReporteSalida | null;
}

export interface SeguimientoNacional {
  ruta: { origen: string | null; destino: string | null };
  linea: string | null;
  estado: SalidaDto['estado'] | null;
  unidad: string | null;
  saleEn: string | null;
  llegadaProgramada: string | null;
  llegadaReal: string | null;
  posicion: { lat: number; lng: number; hora: string; enVivo: boolean } | null;
}

export interface ReporteSalida {
  abordados: number;
  ausentes: number;
  piezasEquipaje: number;
  cerradoPor: string;
  hora: string;
}

// ── Configuración de asientos (unidad) ───────────────────────────────────────
export interface PisoConfig {
  numero: number;
  nombre: string;
  claseServicio: string;
  layout: { izquierda: number; derecha: number };
  filas: string[];
  asientoInicial: number;
  /** Puestos de la fila trasera corrida (sin pasillo); 0 o ausente: no hay. */
  filaTrasera?: number;
}
export interface ConfiguracionAsientos {
  pisos: PisoConfig[];
  padDigitos?: number;
}

// ── Mapa de asientos ─────────────────────────────────────────────────────────
export type EstadoAsiento = 'libre' | 'ocupado' | 'reservado';

export interface AsientoMapa {
  id: string;
  estado: EstadoAsiento;
}
export interface FilaMapa {
  fila: string;
  izquierda: AsientoMapa[];
  derecha: AsientoMapa[];
  /** Fila trasera corrida: se pinta sin pasillo. */
  completa?: boolean;
}
export interface PisoMapa {
  numero: number;
  nombre: string;
  claseServicio: string;
  layout: { izquierda: number; derecha: number };
  totalAsientos: number;
  filas: FilaMapa[];
}
export interface MapaAsientos {
  salida: {
    documentId: string;
    estado: SalidaDto['estado'];
    fechaHoraSalida: string;
    fechaHoraLlegada: string;
    rampa: string;
    ruta?: Pick<RutaDto, 'origen' | 'destino' | 'duracionMin' | 'tipoViaje' | 'puntoEmbarque'>;
    unidad?: { numero: string; marcaModelo: string; amenidades?: string[] };
    linea?: { nombre: string; slug: string };
  };
  pisos: PisoMapa[];
  resumen: { total: number; libres: number; ocupados: number; reservados: number };
  preciosUsd: Record<string, number>;
  recargosUsd: { tasaTerminal: number; seguro: number };
  tasas: { bcv: number; cop: number; vigenteDesde: string | null };
  serverTime: string;
}

// ── Reserva TTL ──────────────────────────────────────────────────────────────
export interface ReservaCreada {
  ok: true;
  token: string;
  expiraEn: string;
  ttlSegundos: number;
  serverTime: string;
  asientos: string[];
}

// ── Emisión ──────────────────────────────────────────────────────────────────
export interface PasajeroEmision {
  asientoId: string;
  nombre: string;
  documento?: string;
  telefono?: string;
  equipajePiezas?: number;
  equipajeNota?: string;
}

export type MetodoPago =
  | 'efectivo_bs'
  | 'efectivo_usd'
  | 'pago_movil'
  | 'transferencia'
  | 'punto_venta'
  | 'tarjeta_cop'
  | 'zelle'
  | 'wallet';

export type EstadoPago = 'verificado' | 'por_verificar' | 'rechazado' | 'reembolso_pendiente' | 'reembolsado';

export interface BoletoEmitido {
  documentId: string;
  folio: string;
  estadoPago: EstadoPago;
  qrId: string;
  qr: string;
  asientoId: string;
  piso: number;
  claseServicio: string;
  pasajeroNombre: string;
  pasajeroDocumento?: string;
  precioUsd: number;
  totalUsd: number;
  totalPagado: { moneda: 'USD' | 'BS' | 'COP'; monto: number; tasa: number };
}

export interface ResultadoEmision {
  ok: true;
  boletos: BoletoEmitido[];
  resumen: { cantidad: number; totalUsd: number };
}

// ── Boleto público ("Mi boleto") ─────────────────────────────────────────────
export interface BoletoPublico {
  enlaceSeguimiento?: string;
  folio: string;
  qrId: string;
  /** null si el servidor no pudo firmarlo en ese momento (el boleto existe igual) */
  qr: string | null;
  estado: 'emitido' | 'abordado' | 'no_show' | 'anulado';
  estadoPago: EstadoPago;
  asientoId: string;
  piso: number;
  claseServicio: string;
  pasajeroNombre: string;
  pasajeroDocumento?: string;
  equipajePiezas: number;
  totalUsd: number;
  monedaPago: 'USD' | 'BS' | 'COP';
  montoCobrado: number;
  linea?: { nombre: string; slug: string };
  salida: {
    documentId: string;
    fechaHoraSalida: string;
    fechaHoraLlegada: string;
    rampa: string;
    ruta?: Pick<RutaDto, 'origen' | 'destino' | 'tipoViaje' | 'puntoEmbarque'>;
    unidad?: { numero: string };
  };
}

// ── Validación de abordaje ───────────────────────────────────────────────────
export type ResultadoValidacion =
  | 'valido'
  | 'duplicado'
  | 'vencido'
  | 'anulado'
  | 'salida_incorrecta'
  | 'pago_pendiente'
  | 'turno_incorrecto'
  | 'boleto_de_la_linea'
  | 'no_encontrado';

export interface RespuestaValidacion {
  resultado: ResultadoValidacion;
  repetida: boolean;
  boleto: {
    folio: string;
    qrId: string;
    asientoId: string;
    piso: number;
    claseServicio: string;
    pasajeroNombre: string;
    pasajeroDocumento?: string;
    equipajePiezas: number;
    equipajeNota?: string;
    abordadoEn?: string;
    pagoPorVerificar?: boolean;
  } | null;
}

// ── Verificación manual de pagos (la línea confirma contra su banco) ─────────
export interface BoletoPorVerificar {
  documentId: string;
  folio: string;
  creadoEn: string;
  pasajeroNombre: string;
  pasajeroDocumento?: string;
  asientoId: string;
  metodoPago: MetodoPago;
  monedaPago: 'USD' | 'BS' | 'COP';
  montoCobrado: number;
  totalUsd: number;
  referenciaPago?: string;
  /** La captura de la transferencia que adjuntó el pasajero. */
  comprobanteUrl?: string | null;
  salida?: { fechaHoraSalida: string; destino?: string };
}

// ── Cuenta del cliente ───────────────────────────────────────────────────────
export interface BoletoMio {
  qrId: string;
  folio: string;
  estado: 'emitido' | 'abordado' | 'no_show' | 'anulado';
  estadoPago: EstadoPago;
  asientoId: string;
  pasajeroNombre: string;
  totalUsd: number;
  linea?: { nombre: string; slug: string };
  salida?: {
    fechaHoraSalida: string;
    fechaHoraLlegada: string;
    ruta?: Pick<RutaDto, 'origen' | 'destino' | 'tipoViaje' | 'puntoEmbarque'>;
    unidad?: { numero: string };
  };
}

export interface PasajeAbordoMio {
  documentId: string;
  tipoViaje: 'urbano' | 'extraurbano';
  fecha: string | null;
  ruta: string | null;
  unidad: string | null;
  linea: string | null;
  medio: 'qr' | 'nfc';
  cantidad?: number;
  origen: string | null;
  destino: string | null;
  lugarPago?: { lat: number; lng: number; paradaCercana: string | null } | null;
}

export interface PaginaMisPasajes {
  boletos: BoletoMio[];
  abordo: PasajeAbordoMio[];
  siguientePagina: number | null;
}

export interface MetodoPagoCliente {
  documentId: string;
  tipo: 'pago_movil' | 'transferencia' | 'zelle' | 'tarjeta_cop';
  alias?: string;
  banco?: string;
  telefonoPago?: string;
  titular?: string;
  documentoTitular?: string;
  predeterminado: boolean;
}

export interface VentasCajero {
  fecha: string;
  boletos: {
    documentId: string;
    folio: string;
    hora: string;
    pasajeroNombre: string;
    asientoId: string;
    destino?: string;
    metodoPago: MetodoPago;
    monedaPago: 'USD' | 'BS' | 'COP';
    montoCobrado: number;
    totalUsd: number;
    estado: string;
    estadoPago: EstadoPago;
  }[];
  resumen: { emitidos: number; anulados: number; totalUsd: number };
}

export interface TurnoMio {
  documentId: string;
  estado: 'abierto' | 'cerrado';
  abiertoEn: string;
  cerradoEn?: string;
  taquilla?: { nombre: string; serieFolio: string };
  cierre: CierreTurno | null;
}

// ── Boletos (vista de la empresa vía CRUD core tenantizado) ──────────────────
export interface BoletoAdmin {
  documentId: string;
  folio: string;
  createdAt: string;
  canal: 'web' | 'pos';
  asientoId: string;
  pasajeroNombre: string;
  pasajeroDocumento?: string;
  metodoPago: MetodoPago;
  monedaPago: 'USD' | 'BS' | 'COP';
  montoCobrado: number;
  totalUsd: number;
  estado: 'emitido' | 'abordado' | 'no_show' | 'anulado';
  estadoPago: EstadoPago;
  referenciaPago?: string;
  salida?: { fechaHoraSalida: string; ruta?: Pick<RutaDto, 'destino' | 'tipoViaje'> };
}

// ── Manifiesto ───────────────────────────────────────────────────────────────
export interface PiezaEquipaje {
  codigo: string;
  estado: 'a_bordo' | 'entregada' | 'no_reclamada';
  esExtra: boolean;
  estadoCobro: 'incluida' | 'cobrada' | 'pendiente' | 'exonerada';
}
export interface PasajeroManifiesto {
  pagoVerificado?: boolean;
  documentId?: string;
  folio: string;
  qrId: string;
  asientoId: string;
  piso: number;
  pasajeroNombre: string;
  pasajeroDocumento?: string;
  /** `descendido` = subió y ya se bajó. Distinto de `no_show`, que nunca subió. */
  estado: 'abordado' | 'pendiente' | 'no_show' | 'descendido';
  equipajePiezas: number;
  equipajeNota?: string;
  piezas?: PiezaEquipaje[];
  piezasEnBodega?: number;
  abordadoEn?: string;
  descendidoEn?: string | null;
  descendidoLugar?: { tipo: string; nombre: string | null; lat: number | null; lng: number | null } | null;
}
export interface Manifiesto {
  salida: {
    turnoId?: string | null;
    documentId: string;
    estado: SalidaDto['estado'];
    fechaHoraSalida: string;
    rampa: string;
    ruta?: {
      documentId?: string;
      origen: string;
      destino: string;
      paradas?: ParadaRuta[];
    };
    unidad?: { numero: string };
    reporteSalida: ReporteSalida | null;
  };
  pasajeros: PasajeroManifiesto[];
  resumen: {
    total: number;
    abordados: number;
    aBordo?: number;
    descendidos?: number;
    pendientes: number;
    ausentes: number;
    piezas: number;
    piezasEnBodega?: number;
    piezasEntregadas?: number;
  };
}

// ── Turnos ───────────────────────────────────────────────────────────────────
export interface TurnoDto {
  documentId: string;
  estado: 'abierto' | 'cerrado';
  abiertoEn: string;
  cerradoEn?: string;
  cierre: CierreTurno | null;
  taquilla?: { documentId: string; nombre: string; terminal: string; serieFolio: string };
  cajero?: { nombreCorto: string };
}
export interface CierreTurno {
  folios: { desde: string | null; hasta: string | null; emitidos: number };
  porMetodo: { metodoPago: MetodoPago; moneda: 'USD' | 'BS' | 'COP'; monto: number; boletos: number }[];
  totalUsd: number;
  anulaciones: { cantidad: number; montoUsd: number };
  cajero?: string;
  abiertoEn?: string;
  cerradoEn?: string;
}
export interface Arqueo extends CierreTurno {
  estado: 'abierto' | 'cerrado';
  cierrePersistido: CierreTurno | null;
}

// ── Flota ────────────────────────────────────────────────────────────────────
export interface UnidadDto {
  documentId: string;
  numero: string;
  placa: string;
  marcaModelo: string;
  anio: number;
  estado: 'disponible' | 'en_ruta' | 'en_mantenimiento' | 'fuera_de_servicio';
  ubicacionActual?: string | null;
  configuracionAsientos: ConfiguracionAsientos;
  configuracionEjes: { ejes: { numero: number; nombre: string; tipo: string; porLado: number }[] };
  amenidades?: string[];
  kilometraje: number;
  promedioKmSemana?: number;
  kmUltimoCambioAceite?: number;
  fechaUltimoCambioAceite?: string;
  intervaloAceiteKm?: number;
  documentos?: { tipo: string; numero?: string; vence?: string }[];
  choferAsignado?: { documentId: string; nombre: string; cedula: string; licenciaGrado: string; licenciaVence: string };
}

export interface CauchoDto {
  documentId: string;
  serial: string;
  marca: string;
  medida: string;
  posicion: string;
  fechaInstalacion: string;
  kmInstalacion: number;
  recorridoKm: number;
  profundidadMm: number;
  profundidadNuevaMm: number;
  desgastePct: number | null;
  reencauches: number;
  maxReencauches: number;
  kmDesdeRotacion: number | null;
  estado: 'sano' | 'rotacion_sugerida' | 'reemplazo_vencido' | 'en_deposito' | 'desechado';
}
export interface DiagramaCauchos {
  unidad: { numero: string; kilometraje: number };
  ejes: {
    numero: number;
    nombre: string;
    tipo: string;
    izquierda: { posicion: string; caucho: CauchoDto | null }[];
    derecha: { posicion: string; caucho: CauchoDto | null }[];
  }[];
  totalPosiciones: number;
  deposito: CauchoDto[];
  reglas: { kmRotacion: number; mmReemplazo: number; mmRotacion: number };
}

export interface Alerta {
  titulo: string;
  nota: string;
  tono: 'ok' | 'warn' | 'bad';
}

export interface OrdenMantenimientoDto {
  documentId: string;
  fecha: string;
  fechaFin: string | null;
  tipo: 'preventivo' | 'correctivo';
  intervencion: string;
  detalle?: string | null;
  km: number;
  taller: string | null;
  tallerTipo: 'propio' | 'externo' | null;
  costoUsd: number;
  costoManoObraUsd: number;
  costoRepuestosUsd: number;
  servicios: string[];
  repuestos: { nombre: string; cantidad: number; unidadMedida: string; costoUsd: number }[];
  unidad: { documentId: string; numero: string } | null;
  diasFueraServicio: number;
  estado: 'abierta' | 'cerrada';
}

export interface ResumenMantenimiento {
  anio: number;
  costoAnioUsd: number;
  repuestosAnioUsd: number;
  kmAnio: number;
  costoPorKmUsd: number | null;
  diasFueraServicio: number;
}

export interface KmUnidad {
  kilometraje: number;
  hoyKm: number;
  semanaKm: number;
  mesKm: number;
  promedioSemanaKm: number | null;
  conGps: boolean;
  dias: { fecha: string; km: number; kmGps: number | null; kmViajes: number }[];
  ajustes: { km: number; kilometraje: number; nota: string | null; fecha: string }[];
}

export type Tono = 'ok' | 'warn' | 'bad';

export interface ServicioPlan {
  clave: string;
  nombre: string;
  categoria: string | null;
  controlPor: 'kilometraje' | 'fecha' | 'ambos';
  intervaloKm: number | null;
  intervaloDias: number | null;
  ultimoKm: number | null;
  ultimaFecha: string | null;
  activo: boolean;
  faltanKm: number | null;
  faltanDias: number | null;
  fechaEstimada: string | null;
  progreso: number;
  tono: Tono;
}

export interface PlanUnidad {
  kilometraje: number;
  promedioKmSemana: number | null;
  servicios: ServicioPlan[];
}

export interface RepuestoDto {
  documentId: string;
  codigo: string | null;
  nombre: string;
  categoria: string | null;
  unidadMedida: string;
  stock: number;
  stockMinimo: number;
  bajo: boolean;
  costoPromedioUsd: number;
  valorUsd: number;
  ubicacion: string | null;
  activo: boolean;
}

export interface MovimientoRepuesto {
  id: number;
  tipo: 'entrada' | 'salida' | 'ajuste';
  cantidad: number;
  costoUnitarioUsd: number | null;
  stockDespues: number;
  proveedor: string | null;
  nota: string | null;
  orden: { documentId: string; intervencion: string } | null;
  unidad: string | null;
  fecha: string;
}

export interface TableroMantenimiento {
  totales: { unidades: number; conVencidos: number; porVencer: number; enTaller: number; costo90Usd: number; km90: number; repuestosBajos: number };
  unidades: {
    documentId: string;
    numero: string;
    placa: string | null;
    estado: string;
    kilometraje: number;
    promedioKmSemana: number | null;
    vencidos: number;
    porVencer: number;
    alertas: Alerta[];
    proximo: { nombre: string; faltanKm: number | null; faltanDias: number | null; tono: Tono } | null;
    sinPlan: boolean;
    enTaller: { ordenes: number; intervencion: string; desde: string | null; dias: number; tipo: string } | null;
    km90: number;
    costo90Usd: number;
    costoPorKmUsd: number | null;
  }[];
}

// ── Auth ─────────────────────────────────────────────────────────────────────
export interface UsuarioSesion {
  id: number;
  username: string;
  email: string;
  nombreCorto?: string;
  telefono?: string;
  documento?: string;
  role?: { type: string; name: string };
  linea?: { documentId: string; nombre: string; slug: string };
  central?: { documentId: string; nombre: string } | null;
  taquilla?: { documentId: string; nombre: string; serieFolio: string };
}

export interface BoletoReembolso {
  documentId: string;
  folio: string;
  anuladoEn: string | null;
  pasajeroNombre: string;
  pasajeroDocumento: string;
  pasajeroTelefono?: string | null;
  metodoPago: string;
  monedaPago: string;
  montoCobrado: number;
  totalUsd: number;
  referenciaPago?: string | null;
  salida?: { fechaHoraSalida: string; destino?: string } | null;
}
