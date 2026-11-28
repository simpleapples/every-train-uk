// Train describer (TD) berth steps from Network Rail Open Data: each time a
// train moves from one signal berth to the next, about every 40 seconds while
// it runs. Subscribe your account to the TD feed (TD_ALL_SIG_AREA) as well as
// TRAIN_MVT_ALL_TOC.
//
// A connection of its own, like VSTP: a broker that refuses this topic must
// not take the train movements down with it. About 95 messages a second; only
// berth steps (CA) are kept, not signalling states (S class) or the rest.

import type { BerthStep } from '../engine/smart.ts';
import { StompClient } from '../stomp/client.ts';
import type { FeedStatus } from './feed.ts';
import type { NrodOptions } from './nrodFeed.ts';

interface CaMessage { time?: unknown; area_id?: unknown; from?: unknown; to?: unknown; descr?: unknown }

// Like TRUST's, a time an hour ahead of when it came is UK summer time, not UTC.
const BST_SKEW_MS = 60 * 60_000;

/** The berth steps in one message from the feed (a JSON array of TD messages). */
export function parseTd(body: string, receivedAt: number): BerthStep[] {
  const list: unknown = JSON.parse(body);
  const steps: BerthStep[] = [];
  for (const m of Array.isArray(list) ? list : [list]) {
    const b = (m as { CA_MSG?: CaMessage } | null)?.CA_MSG;
    if (!b) continue;
    let time = Number(b.time);
    const { area_id: area, from, to, descr } = b;
    if (!Number.isFinite(time) || time <= 0 || typeof area !== 'string' || typeof from !== 'string' || typeof to !== 'string' || typeof descr !== 'string') continue;
    if (time - receivedAt > 30 * 60_000) time -= BST_SKEW_MS;
    steps.push({ time, area, from, to, descr });
  }
  return steps;
}

export class TdFeed {
  #opts: NrodOptions;
  #client?: StompClient;
  #status: FeedStatus = { connected: false, detail: 'not started' };

  constructor(opts: NrodOptions) {
    this.#opts = opts;
  }

  start(onSteps: (steps: BerthStep[]) => void): void {
    this.#client = new StompClient({
      host: this.#opts.host ?? 'publicdatafeeds.networkrail.co.uk',
      port: this.#opts.port ?? 61618,
      tls: this.#opts.tls,
      login: this.#opts.username,
      passcode: this.#opts.password,
      destinations: ['/topic/TD_ALL_SIG_AREA'],
      onMessage: (_destination, body) => {
        try {
          const steps = parseTd(body, Date.now());
          if (steps.length) onSteps(steps);
        } catch (err) {
          // Thrown here, an error would end the process, train movements and all.
          console.warn(`[td] dropped a message: ${(err as Error).message}`);
        }
      },
      onStatus: (connected, detail) => {
        this.#status = { connected, detail };
        console.log(`[td] ${detail}`);
      },
    });
    this.#client.connect();
  }

  stop(): void {
    this.#client?.close();
  }

  status(): FeedStatus {
    return this.#status;
  }
}
