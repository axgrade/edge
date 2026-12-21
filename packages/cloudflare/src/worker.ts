import {
  AxGradeWorker,
  type WorkerEnv,
  type WorkerInvocation,
} from './axgrade-worker.js';
import { REPRESENTATION_CACHE_NAME } from './contract.js';
import { injectHead } from './html-head.js';

const worker = new AxGradeWorker({
  fetch: (input, init) => fetch(input, init),
  cache: () => caches.open(REPRESENTATION_CACHE_NAME),
  injectHead,
});

export default {
  fetch: (...invocation: WorkerInvocation) => worker.fetch(invocation),
} satisfies ExportedHandler<WorkerEnv>;
