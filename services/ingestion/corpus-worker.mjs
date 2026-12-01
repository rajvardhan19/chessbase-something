// Generates synthetic batches off the main thread so the spike measures database import, not chess.js.
import { parentPort } from 'node:worker_threads';
import { syntheticGames } from './corpus.mjs';

parentPort.on('message', ({ id, seed, start, count }) => parentPort.postMessage({ id, games: [...syntheticGames({ count, seed, start })] }));
