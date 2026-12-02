import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { SelectorRampa } from '../../components/ui/SelectorRampa';
import ui from '../../components/ui/ui.module.css';
import { actualizarRampaSalida } from '../../lib/api/endpoints';
import type { SalidaDto } from '../../lib/api/types';
import { resolverPuntoEmbarque } from '../../lib/embarque';
import { fechaCorta, hora } from '../../lib/time';
import { DialogoGestion } from './DialogoGestion';
import styles from './EmpresaSalidas.module.css';
import { mensajeDeError } from './salidasErrores';

export function ModalRampaSalida({ salida, terminalId, cancelar, guardado }: {
  salida: SalidaDto; terminalId: number; cancelar: () => void; guardado: () => void;
}) {
  const [eleccion, elegir] = useState<number | null | undefined>(undefined);
  const rampaId = eleccion === undefined ? salida.rampaId ?? null : eleccion;
  const guardar = useMutation({
    mutationFn: () => actualizarRampaSalida(salida.documentId, rampaId),
    onSuccess: guardado,
  });
  const punto = salida.ruta && resolverPuntoEmbarque(salida.ruta);
  const fecha = fechaCorta(salida.fechaHoraSalida) + ' · ' + hora(salida.fechaHoraSalida);
  return <DialogoGestion titulo="rampa-salida-titulo" cerrar={() => { if (!guardar.isPending) cancelar(); }}>
    <div className={styles.seccion}>
      <h2 id="rampa-salida-titulo" className={styles.modalTitulo}>Rampa de esta salida</h2>
      <p className={styles.nota}>{[punto?.nombre, fecha].filter(Boolean).join(' · ')}</p>
      <SelectorRampa terminalId={terminalId} rampaId={rampaId} nombreActual={eleccion === undefined ? salida.rampa : null}
        onCambio={rampa => elegir(rampa?.id ?? null)} />
      {guardar.isError && <p className={styles.error} role="alert">{mensajeDeError(guardar.error)}</p>}
    </div>
    <div className={styles.modalPie}>
      <button type="button" className={ui.btnSecondary} disabled={guardar.isPending} onClick={cancelar}>Cancelar</button>
      <button type="button" className={ui.btnPrimary} disabled={eleccion === undefined || guardar.isPending} onClick={() => guardar.mutate()}>
        {guardar.isPending ? 'Guardando…' : 'Guardar cambio'}
      </button>
    </div>
  </DialogoGestion>;
}
