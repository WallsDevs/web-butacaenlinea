import { useEffect, useRef, useState, type ReactNode } from 'react';
import { BrowserCodeReader, type IScannerControls } from '@zxing/browser';
import { LectorQr } from '../../lib/lector-qr';
import styles from './chofer.module.css';

/**
 * Visor del escáner con overlay de marca (marco azul + línea de escaneo).
 * Usa la cámara vía ZXing; si no hay cámara (demo en escritorio), muestra el
 * visor con la indicación y queda el modo manual.
 */
export function ScannerView({
  onDecode,
  pausado,
  hint = 'Enfoca el código del pasajero',
  sinCamaraHint = 'Sin cámara disponible · usa el modo manual',
}: {
  onDecode: (raw: string) => void;
  pausado: boolean;
  hint?: string;
  sinCamaraHint?: ReactNode;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [sinCamara, setSinCamara] = useState(false);
  const onDecodeRef = useRef(onDecode);
  onDecodeRef.current = onDecode;
  const pausadoRef = useRef(pausado);
  pausadoRef.current = pausado;

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    let cancelado = false;
    let controles: IScannerControls | undefined;
    let camara: MediaStream | undefined;
    const lector = new BrowserCodeReader(new LectorQr(), undefined, { delayBetweenScanAttempts: 300 });
    const detenerCamara = () => camara?.getTracks().forEach(pista => pista.stop());

    async function iniciar(visor: HTMLVideoElement) {
      try {
        camara = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
        // Si el usuario ya salió, nunca conectar esta solicitud al visor de una lectura posterior.
        if (cancelado) { detenerCamara(); return; }
        controles = await lector.decodeFromStream(camara, visor, (result) => {
          if (!cancelado && result && !pausadoRef.current) onDecodeRef.current(result.getText());
        });
        if (cancelado) controles.stop();
      } catch {
        detenerCamara();
        if (!cancelado) setSinCamara(true);
      }
    }
    void iniciar(video);
    return () => {
      cancelado = true;
      controles?.stop();
      detenerCamara();
    };
  }, []);

  return (
    <div className={styles.visor}>
      {sinCamara ? (
        <div className={styles.visorSinCamara}>{sinCamaraHint}</div>
      ) : (
        <>
          <video ref={videoRef} className={styles.visorVideo} muted playsInline />
          <div className={styles.marcoEscaneo}>
            <div className={styles.lineaEscaneo} />
          </div>
          <div className={styles.visorHint}>{hint}</div>
        </>
      )}
    </div>
  );
}
