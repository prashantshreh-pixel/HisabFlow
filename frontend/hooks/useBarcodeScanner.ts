'use client';

import { useEffect, useRef } from 'react';
import { BarcodeWedgeDetector, BarcodeWedgeOptions } from '@/lib/barcodeScanner';

export interface UseBarcodeScannerOptions extends BarcodeWedgeOptions {
  /** Callback invoked whenever a hardware barcode scan completes. */
  onScan: (barcode: string) => void;
  /** Enables or pauses global keyboard-wedge listening (e.g., pause while a modal is open). */
  enabled?: boolean;
  /** Ignore keystrokes when user is actively typing in an input/textarea/select unless marked data-barcode-passthrough="true". */
  ignoreInputElements?: boolean;
}

function isEditableElement(target: EventTarget | null): boolean {
  if (!target || !(target instanceof HTMLElement)) return false;
  if (target.dataset?.barcodePassthrough === 'true') return false;

  const tag = target.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') {
    return true;
  }
  return target.isContentEditable;
}

/**
 * Global keyboard-wedge barcode scanner hook (<40ms keystroke interval detection).
 * Captures USB / Bluetooth HID scanner bursts anywhere on the POS screen without manual input focus.
 */
export function useBarcodeScanner({
  onScan,
  enabled = true,
  ignoreInputElements = true,
  maxKeystrokeIntervalMs = 40,
  maxTerminatorDelayMs = 100,
  minLength = 3,
}: UseBarcodeScannerOptions): void {
  const onScanRef = useRef(onScan);
  onScanRef.current = onScan;

  useEffect(() => {
    if (!enabled || typeof window === 'undefined') return;

    const detector = new BarcodeWedgeDetector({
      maxKeystrokeIntervalMs,
      maxTerminatorDelayMs,
      minLength,
    });

    const handleKeyDown = (e: KeyboardEvent) => {
      if (ignoreInputElements && isEditableElement(e.target)) {
        detector.reset();
        return;
      }

      const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
      const result = detector.processKey({
        key: e.key,
        timestampMs: now,
        ctrlKey: e.ctrlKey,
        altKey: e.altKey,
        metaKey: e.metaKey,
      });

      if (result.shouldPreventDefault) {
        e.preventDefault();
        e.stopPropagation();
      }

      if (result.scannedBarcode) {
        onScanRef.current(result.scannedBarcode);
      }
    };

    window.addEventListener('keydown', handleKeyDown, { capture: true });
    return () => {
      window.removeEventListener('keydown', handleKeyDown, { capture: true });
      detector.reset();
    };
  }, [enabled, ignoreInputElements, maxKeystrokeIntervalMs, maxTerminatorDelayMs, minLength]);
}
