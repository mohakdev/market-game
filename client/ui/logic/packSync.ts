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
  private idlers: ((ok: boolean) => void)[] = [];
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

  /** Resolves when nothing is waiting to be sent. False if the server refused an edit you have not seen the result of. */
  idle(): Promise<boolean> {
    return this.busy ? new Promise((done) => this.idlers.push(done)) : Promise.resolve(true);
  }

  private async pump() {
    if (this.busy) return;
    this.busy = true;
    let refused = false;
    while (this.draft) {
      const sending = this.draft;
      const error = await this.send(sending).catch((): ActionError => ({
        code: 'not_allowed', message: 'That change did not reach the port. Try again.',
      }));
      if (error?.code === 'sold_out') {
        const newest = this.draft;
        let { items } = newest;
        for (const g of CONTRABAND_GOODS) {
          const had = count(this.server?.items ?? [], g);
          if (count(sending.items, g) <= had) continue;
          this.soldOut.add(g);
          let kept = 0;
          items = items.filter((i) => i !== g || ++kept <= had);
        }
        refused = true;
        // Keep anything else that was tapped while this was on its way.
        const rest = { ...newest, items };
        if (newest !== sending && !same(rest, this.server)) {
          this.draft = rest;
          this.error = error.message;
          continue;
        }
        this.draft = sending;
      }
      if (this.draft !== sending) continue;
      if (error) {
        refused = true;
        this.draft = null;
        this.error = error.message;
      }
      break;
    }
    this.busy = false;
    // The confirming view normally arrives with the answer. If it does not, trust the server's.
    const settled = this.draft;
    if (settled) setTimeout(() => { if (this.draft === settled && !this.busy) { this.draft = null; this.changed(); } }, 1500);
    this.idlers.splice(0).forEach((done) => done(!refused));
    this.changed();
  }
}
