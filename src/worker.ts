/// <reference lib="webworker" />
import { makeConfigView, makeNext, makeThumb, makeView } from './views';
import { runBatch } from './batch';
import { checkGoldens } from 'petrobiblos';
import { randomSeed } from './seed';

// Generation off the main thread so the interface never freezes.
self.onmessage = (e: MessageEvent) => {
  const { reqId, type } = e.data;
  try {
    if (type === 'sample') {
      const view = makeView(e.data.seed, e.data.level, e.data.made, e.data.rows, e.data.gen, e.data.texture);
      (self as unknown as Worker).postMessage({ reqId, result: view }, [view.label.buffer, view.pixels.buffer]);
    } else if (type === 'config') {
      const view = makeConfigView(e.data.seed, e.data.config, e.data.made, e.data.rows);
      (self as unknown as Worker).postMessage({ reqId, result: view }, [view.label.buffer, view.pixels.buffer]);
    } else if (type === 'next') {
      const view = makeNext(e.data.setup, randomSeed);
      (self as unknown as Worker).postMessage({ reqId, result: view }, [view.label.buffer, view.pixels.buffer]);
    } else if (type === 'thumb') {
      const thumb = makeThumb(e.data.rock, e.data.w, e.data.h);
      (self as unknown as Worker).postMessage({ reqId, result: thumb }, [thumb.pixels.buffer]);
    } else if (type === 'batch') {
      (self as unknown as Worker).postMessage({ reqId, result: runBatch(e.data.level, e.data.n, e.data.firstSeed, { renderEvery: e.data.renderEvery }) });
    } else if (type === 'selfcheck') {
      checkGoldens().then(
        (result) => (self as unknown as Worker).postMessage({ reqId, result }),
        (err) => (self as unknown as Worker).postMessage({ reqId, error: String(err) }),
      );
    }
  } catch (err) {
    (self as unknown as Worker).postMessage({ reqId, error: String(err) });
  }
};
