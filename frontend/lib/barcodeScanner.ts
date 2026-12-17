export interface BarcodeWedgeOptions {
  /** Maximum allowed interval (ms) between consecutive scanner characters. Default: 40ms. */
  maxKeystrokeIntervalMs?: number;
  /** Maximum allowed delay (ms) before the terminating Enter/Tab keystroke. Default: 100ms. */
  maxTerminatorDelayMs?: number;
  /** Minimum character count to qualify as a valid barcode scan. Default: 3. */
  minLength?: number;
}

export interface WedgeKeyInput {
  key: string;
  timestampMs: number;
  ctrlKey?: boolean;
  altKey?: boolean;
  metaKey?: boolean;
}

export interface WedgeKeyResult {
  scannedBarcode: string | null;
  shouldPreventDefault: boolean;
}

/**
 * Pure state machine that distinguishes high-speed keyboard-wedge hardware barcode scans
 * (<40ms inter-keystroke interval) from manual human typing without requiring input focus.
 */
export class BarcodeWedgeDetector {
  private readonly maxIntervalMs: number;
  private readonly maxTerminatorDelayMs: number;
  private readonly minLength: number;

  private buffer = '';
  private lastKeyTimestampMs = -1;
  private rapidStreakCount = 0;

  constructor(options?: BarcodeWedgeOptions) {
    this.maxIntervalMs = options?.maxKeystrokeIntervalMs ?? 40;
    this.maxTerminatorDelayMs = options?.maxTerminatorDelayMs ?? Math.max(100, this.maxIntervalMs * 2.5);
    this.minLength = options?.minLength ?? 3;
  }

  public reset(): void {
    this.buffer = '';
    this.lastKeyTimestampMs = -1;
    this.rapidStreakCount = 0;
  }

  public processKey(event: WedgeKeyInput): WedgeKeyResult {
    if (event.ctrlKey || event.altKey || event.metaKey) {
      this.reset();
      return { scannedBarcode: null, shouldPreventDefault: false };
    }

    const { key, timestampMs } = event;

    // Ignore lone modifier keys (Shift is often emitted by wedge scanners before uppercase/symbols)
    if (key === 'Shift' || key === 'CapsLock' || key === 'Control' || key === 'Alt' || key === 'Meta') {
      return { scannedBarcode: null, shouldPreventDefault: false };
    }

    // Check terminator key (Enter or Tab)
    if (key === 'Enter' || key === 'Tab') {
      const elapsed = this.lastKeyTimestampMs >= 0 ? timestampMs - this.lastKeyTimestampMs : Infinity;
      const trimmed = this.buffer.trim();

      if (
        trimmed.length >= this.minLength &&
        this.rapidStreakCount >= this.minLength - 1 &&
        elapsed <= this.maxTerminatorDelayMs
      ) {
        this.reset();
        return { scannedBarcode: trimmed, shouldPreventDefault: true };
      }

      this.reset();
      return { scannedBarcode: null, shouldPreventDefault: false };
    }

    // Only accumulate single printable ASCII characters typical of 1D/2D barcodes
    if (key.length !== 1 || key.charCodeAt(0) < 32 || key.charCodeAt(0) > 126) {
      this.reset();
      return { scannedBarcode: null, shouldPreventDefault: false };
    }

    if (this.lastKeyTimestampMs < 0) {
      this.buffer = key;
      this.lastKeyTimestampMs = timestampMs;
      this.rapidStreakCount = 0;
      return { scannedBarcode: null, shouldPreventDefault: false };
    }

    const deltaMs = timestampMs - this.lastKeyTimestampMs;
    if (deltaMs <= this.maxIntervalMs) {
      this.buffer += key;
      this.lastKeyTimestampMs = timestampMs;
      this.rapidStreakCount += 1;
    } else {
      // Too slow for a hardware scanner (>40ms) -> treat current char as fresh start
      this.buffer = key;
      this.lastKeyTimestampMs = timestampMs;
      this.rapidStreakCount = 0;
    }

    return { scannedBarcode: null, shouldPreventDefault: false };
  }
}
