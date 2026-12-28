/**
 * Hands events on in the order they arrived, although some have to be decrypted first. As long as
 * nothing is being decrypted, an event is handled at once.
 */
export class Inbox<Event> {
  private last: Promise<void> | null = null;

  constructor(private readonly handle: (event: Event) => void) {}

  /** Runs once everything that has arrived so far is handled. */
  afterwards(run: () => void): void {
    if (this.last) void this.last.then(run);
    else run();
  }

  /** `prepare` is for events that need time; it may answer null to drop its event. */
  push(event: Event, prepare: (() => Promise<Event | null>) | null): void {
    if (!this.last && !prepare) {
      this.handle(event);
      return;
    }
    const current = (this.last ?? Promise.resolve())
      .then(() => (prepare ? prepare() : event))
      .then((ready) => {
        if (ready !== null) this.handle(ready);
      })
      .catch((err: unknown) => console.warn('An event could not be handled:', err))
      .then(() => {
        if (this.last === current) this.last = null;
      });
    this.last = current;
  }
}
