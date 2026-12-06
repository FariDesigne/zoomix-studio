import { GIFEncoder, applyPalette, quantize } from 'gifenc';

export type GifWorkerInboundMessage =
  | {
      type: 'init';
      width: number;
      height: number;
      delayMs: number;
    }
  | {
      type: 'frame';
      buffer: ArrayBuffer;
      frameIndex: number;
    }
  | { type: 'finalize' }
  | { type: 'cancel' };

export type GifWorkerOutboundMessage =
  | { type: 'ready' }
  | { type: 'credit' }
  | { type: 'complete'; buffer: ArrayBuffer; byteLength: number }
  | { type: 'error'; message: string };

let cancelled = false;
let fatalError: Error | null = null;
let outWidth = 640;
let outHeight = 360;
let frameDelayMs = 42;
let encoder: ReturnType<typeof GIFEncoder> | null = null;
let workQueue: Promise<void> = Promise.resolve();

function postMsg(msg: GifWorkerOutboundMessage, transfer?: Transferable[]) {
  if (transfer && transfer.length > 0) {
    (self as unknown as Worker).postMessage(msg, transfer);
  } else {
    (self as unknown as Worker).postMessage(msg);
  }
}

function failWorker(err: unknown) {
  const errObj = err instanceof Error ? err : new Error(String(err || 'GIF encoding failed'));
  if (!fatalError) {
    fatalError = errObj;
    if (!cancelled) {
      postMsg({ type: 'error', message: errObj.message });
    }
  }
}

self.onmessage = (event: MessageEvent<GifWorkerInboundMessage>) => {
  const msg = event.data;
  if (!msg) return;

  if (msg.type === 'cancel') {
    cancelled = true;
    encoder = null;
    return;
  }

  workQueue = workQueue
    .then(async () => {
      if (cancelled || fatalError) return;

      if (msg.type === 'init') {
        cancelled = false;
        fatalError = null;
        outWidth = Math.max(2, msg.width);
        outHeight = Math.max(2, msg.height);
        frameDelayMs = Math.max(20, Math.round(msg.delayMs));
        encoder = GIFEncoder({ auto: true });
        postMsg({ type: 'ready' });
      } else if (msg.type === 'frame') {
        if (!encoder) return;
        const rgba = new Uint8ClampedArray(msg.buffer);
        const palette = quantize(rgba, 256, { format: 'rgb565' });
        const indexed = applyPalette(rgba, palette, 'rgb565');
        encoder.writeFrame(indexed, outWidth, outHeight, {
          palette,
          delay: frameDelayMs,
          repeat: 0,
        });
        postMsg({ type: 'credit' });
      } else if (msg.type === 'finalize') {
        if (!encoder) throw new Error('GIF encoder not initialized');
        encoder.finish();
        const view = encoder.bytesView();
        const copy = new Uint8Array(view.byteLength);
        copy.set(view);
        encoder = null;
        postMsg({ type: 'complete', buffer: copy.buffer, byteLength: copy.byteLength }, [
          copy.buffer,
        ]);
      }
    })
    .catch((err) => {
      failWorker(err);
    });
};
