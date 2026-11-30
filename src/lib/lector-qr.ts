import { DecodeHintType, NotFoundException, QRCodeReader, type BinaryBitmap } from '@zxing/library';

const frontal = new Map([[DecodeHintType.PURE_BARCODE, true]]);

export class LectorQr extends QRCodeReader {
  override decode(imagen: BinaryBitmap, opciones?: Map<DecodeHintType, unknown>) {
    try {
      return super.decode(imagen, opciones);
    } catch (error) {
      if (!(error instanceof NotFoundException)) throw error;
      // Un QR frontal con margen blanco también se puede leer por su cuadrícula
      // cuando el detector de perspectiva no localiza los tres marcadores.
      return super.decode(imagen, frontal);
    }
  }
}
