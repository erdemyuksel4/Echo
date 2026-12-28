const MAX_PLACES = 50;

/** The places visited one after another, like the pages of a browser. */
export class NavigationHistory<Place> {
  private places: Place[] = [];
  private index = -1;

  constructor(private readonly isSame: (a: Place, b: Place) => boolean) {}

  /** Going somewhere new forgets the way forward. */
  visit(place: Place): void {
    const current = this.places[this.index];
    if (current && this.isSame(current, place)) return;
    this.places = [...this.places.slice(0, this.index + 1), place].slice(-MAX_PLACES);
    this.index = this.places.length - 1;
  }

  /** The next place in that direction that still exists, or null to stay. */
  move(step: 1 | -1, exists: (place: Place) => boolean): Place | null {
    const current = this.places[this.index];
    for (let i = this.index + step; i >= 0 && i < this.places.length; i += step) {
      const place = this.places[i]!;
      if (!exists(place) || (current && this.isSame(current, place))) continue;
      this.index = i;
      return place;
    }
    return null;
  }
}
