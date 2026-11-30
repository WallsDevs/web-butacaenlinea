import assert from 'node:assert/strict';
import test from 'node:test';
import { BarcodeFormat, BinaryBitmap, EncodeHintType, HybridBinarizer, QRCodeWriter, RGBLuminanceSource } from '@zxing/library';
import { LectorQr } from '../src/lib/lector-qr.ts';

function cuadro(texto, girado = false) {
  const lado = 256;
  const matriz = new QRCodeWriter().encode(texto, BarcodeFormat.QR_CODE, lado, lado, new Map([[EncodeHintType.ERROR_CORRECTION, 'M']]));
  const pixeles = new Uint8ClampedArray(lado * lado);
  for (let y = 0; y < lado; y++) {
    for (let x = 0; x < lado; x++) {
      const oscuro = girado ? matriz.get(y, lado - 1 - x) : matriz.get(x, y);
      pixeles[y * lado + x] = oscuro ? 16 : 235;
    }
  }
  return new BinaryBitmap(new HybridBinarizer(new RGBLuminanceSource(pixeles, lado, lado)));
}

test('lee el QR frontal de la tablet y conserva el turno y la referencia completos', () => {
  const enlace = 'https://butaca.test/pagar/unidad123456?turno=turnoabcdef&terminal=00000000-0000-4000-8000-000000000000';
  assert.equal(new LectorQr().decode(cuadro(enlace)).getText(), enlace);
});

test('también reconoce el QR impreso al girar el teléfono', () => {
  const enlace = 'https://butaca.test/pagar/unidad123456';
  assert.equal(new LectorQr().decode(cuadro(enlace, true)).getText(), enlace);
});
