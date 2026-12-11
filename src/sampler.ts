import { makeConfigView, makeNext, makeThumb, makeView, type SampleView, type Thumb } from './views';
import { runBatch, type SampleRecord } from './batch';
import { checkGoldens, type AnyTextureId, type GenOptions, type GoldenCheck } from 'petrobiblos';
import { randomSeed } from './seed';
import type { RockType, RowOptions, SampleConfig, Setup } from './setup';

export type { SampleView, Thumb } from './views';
export type { SampleRecord } from './batch';
export type { GoldenCheck } from 'petrobiblos';
export { randomSeed } from './seed';

// ---- Worker client --------------------------------------------------------------

type Pending = { resolve: (v: never) => void; reject: (e: unknown) => void };

let worker: Worker | null = null;
let workerFailed = false;
let nextReq = 1;
const pending = new Map<number, Pending>();

function getWorker(): Worker | null {
  if (worker || workerFailed) return worker;
  try {
    worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = (e: MessageEvent) => {
      const p = pending.get(e.data.reqId);
      if (!p) return;
      pending.delete(e.data.reqId);
      if (e.data.error) p.reject(new Error(e.data.error));
      else p.resolve(e.data.result as never);
    };
    worker.onerror = () => {
      workerFailed = true;
      worker = null;
      for (const p of pending.values()) p.reject(new Error('worker failed'));
      pending.clear();
    };
  } catch {
    workerFailed = true;
  }
  return worker;
}

function call<T>(msg: Record<string, unknown>, fallback: () => T | Promise<T>): Promise<T> {
  const w = getWorker();
  if (!w) return new Promise((resolve) => setTimeout(() => resolve(fallback()), 0));
  const reqId = nextReq++;
  return new Promise<T>((resolve, reject) => {
    pending.set(reqId, { resolve: resolve as (v: never) => void, reject });
    w.postMessage({ ...msg, reqId });
  }).catch(() => fallback());
}

/**
 * A sample from an older ID (seed and level). `made`: the generator version of the ID being
 * opened, so the view can say when it is stale. `rows`: the player's row switches (all on when
 * left out). `gen` and `texture`: generator overrides, for the debug page's previews only.
 */
export function requestSample(seed: number, level: number, made?: number, rows?: RowOptions, gen?: GenOptions, texture?: AnyTextureId): Promise<SampleView> {
  return call({ type: 'sample', seed, level, made, rows, gen, texture }, () => makeView(seed, level, made, rows, gen, texture));
}

/** A sample from a setup ID: its seed and config. */
export function requestConfigSample(seed: number, config: SampleConfig, made?: number, rows?: RowOptions): Promise<SampleView> {
  return call({ type: 'config', seed, config, made, rows }, () => makeConfigView(seed, config, made, rows));
}

/** A fresh random sample that the player's setup allows; the worker picks the seed. */
export function requestNext(setup: Setup): Promise<SampleView> {
  return call({ type: 'next', setup }, () => makeNext(setup, randomSeed));
}

/** Example rock of one texture for the setup panel. */
export function requestThumb(rock: RockType, w: number, h: number): Promise<Thumb> {
  return call({ type: 'thumb', rock, w, h }, () => makeThumb(rock, w, h));
}

/** One record per sample (generation only; every `renderEvery`-th sample is also rendered). */
export function requestBatch(level: number, n: number, firstSeed: number, renderEvery: number): Promise<SampleRecord[]> {
  return call({ type: 'batch', level, n, firstSeed, renderEvery }, () => runBatch(level, n, firstSeed, { renderEvery }));
}

/** Recomputes the 36 golden hashes in this browser and compares them with the recorded ones. */
export function requestSelfCheck(): Promise<GoldenCheck> {
  return call({ type: 'selfcheck' }, () => checkGoldens());
}
