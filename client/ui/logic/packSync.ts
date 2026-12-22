import { CONTRABAND_GOODS } from '@black-market/shared';
import type { ActionError, Crate, Good } from '@black-market/shared';

const same = (a: Crate, b: Crate | null) =>
  b ? a.declared === b.declared && a.items.join() === b.items.join() : a.items.length === 0;
const count = (items: readonly Good[], g: Good) => items.filter((i) => i === g).length;

/**
 * Sends every crate edit at once, one request at a time, always the newest edit next.
 * So the server holds your latest crate when the timer runs out. A refused edit falls
 * back to whatever the server last accepted.
 */
export class PackSync {
  draft: Crate | null = null;
  error: string | null = null;
  soldOut = new Set<Good>();
  busy = false;
  private server: Crate | null = null;
  private idlers: (() => void)[] = [];
  private send: (crate: Crate) => Promise<ActionError | null>;
  private changed: () => void;
  constructor(send: (crate: Crate) => Promise<ActionError | null>, changed: () => void) {
    this.send = send;
    this.changed = changed;
  }

  /** Call with your crate from every new view. */
  confirm(server: Crate | null) {
    this.server = server;
    if (!this.busy && this.draft && same(this.draft, server)) {
      this.draft = null;
      this.changed();
    }
  }

  edit(crate: Crate) {
    this.draft = crate;
    this.error = null;
    this.changed();
    void this.pump();
  }

  reset() {
    this.draft = null;
    this.error = null;
    this.soldOut = new Set();
    this.changed();
  }

  /** Resolves when nothing is waiting to be sent. */
  idle(): Promise<void> {
    return this.busy ? new Promise((done) => this.idlers.push(done)) : Promise.resolve();
  }

  private async pump() {
    if (this.busy) return;
    this.busy = true;
    while (this.draft) {
      const sending = this.draft;
      const error = await this.send(sending).catch((): ActionError => ({
        code: 'not_allowed', message: 'That change did not reach the port. Try again.',
      }));
      if (error?.code === 'sold_out') {
        for (const g of CONTRABAND_GOODS) {
          if (count(sending.items, g) > count(this.server?.items ?? [], g)) this.soldOut.add(g);
        }
      }
      if (this.draft !== sending) continue;
      if (error) {
        this.draft = null;
        this.error = error.message;
      }
      break;
    }
    this.busy = false;
    // The confirming view normally arrives with the answer. If it does not, trust the server's.
    const settled = this.draft;
    if (settled) setTimeout(() => { if (this.draft === settled && !this.busy) { this.draft = null; this.changed(); } }, 1500);
    this.idlers.splice(0).forEach((done) => done());
    this.changed();
  }
}
