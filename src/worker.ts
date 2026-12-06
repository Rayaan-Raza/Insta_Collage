/// <reference lib="webworker" />
import { pack, type PackOptions, type PackResult } from './packer';

export interface PackRequest {
  id: number;
  aspects: number[];
  options: PackOptions;
}

export interface PackResponse {
  id: number;
  result: PackResult;
}

const ctx = self as unknown as DedicatedWorkerGlobalScope;

ctx.addEventListener('message', (e: MessageEvent<PackRequest>) => {
  const { id, aspects, options } = e.data;
  const result = pack(aspects, options);
  ctx.postMessage({ id, result } satisfies PackResponse);
});
