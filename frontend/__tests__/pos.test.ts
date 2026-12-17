import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { BarcodeWedgeDetector } from '../lib/barcodeScanner.ts';

describe('Fast Barcode POS Keyboard-Wedge Detector (<40ms interval)', () => {
  it('detects rapid <40ms hardware scanner bursts terminated by Enter without input focus', () => {
    const detector = new BarcodeWedgeDetector({ maxKeystrokeIntervalMs: 40, minLength: 4 });
    const barcode = '8901790101015';
    let timestamp = 1000;

    for (const ch of barcode) {
      const res = detector.processKey({ key: ch, timestampMs: timestamp });
      assert.equal(res.scannedBarcode, null);
      assert.equal(res.shouldPreventDefault, false);
      timestamp += 12; // 12ms per char typical of USB laser/2D wedge scanner
    }

    const finalRes = detector.processKey({ key: 'Enter', timestampMs: timestamp + 15 });
    assert.equal(finalRes.scannedBarcode, '8901790101015');
    assert.equal(finalRes.shouldPreventDefault, true);
  });

  it('ignores normal human typing (>40ms keystroke intervals) followed by Enter', () => {
    const detector = new BarcodeWedgeDetector({ maxKeystrokeIntervalMs: 40, minLength: 4 });
    const typed = '89017901';
    let timestamp = 2000;

    for (const ch of typed) {
      detector.processKey({ key: ch, timestampMs: timestamp });
      timestamp += 95; // 95ms human keystroke cadence (>40ms threshold)
    }

    const finalRes = detector.processKey({ key: 'Enter', timestampMs: timestamp + 95 });
    assert.equal(finalRes.scannedBarcode, null);
    assert.equal(finalRes.shouldPreventDefault, false);
  });

  it('tolerates Shift modifier keys emitted mid-burst for alphanumeric SKU barcodes', () => {
    const detector = new BarcodeWedgeDetector({ maxKeystrokeIntervalMs: 40, minLength: 4 });
    const sequence = ['Shift', 'S', 'Shift', 'K', 'Shift', 'U', '-', '4', '0', '9'];
    let timestamp = 5000;

    for (const key of sequence) {
      detector.processKey({ key, timestampMs: timestamp });
      timestamp += 8;
    }

    const finalRes = detector.processKey({ key: 'Tab', timestampMs: timestamp + 20 });
    assert.equal(finalRes.scannedBarcode, 'SKU-409');
    assert.equal(finalRes.shouldPreventDefault, true);
  });

  it('resets buffer cleanly when Ctrl/Alt/Meta shortcuts occur', () => {
    const detector = new BarcodeWedgeDetector({ maxKeystrokeIntervalMs: 40, minLength: 3 });
    detector.processKey({ key: '1', timestampMs: 100 });
    detector.processKey({ key: '2', timestampMs: 110 });
    detector.processKey({ key: 'v', timestampMs: 120, ctrlKey: true });

    const res = detector.processKey({ key: 'Enter', timestampMs: 130 });
    assert.equal(res.scannedBarcode, null);
  });
});
