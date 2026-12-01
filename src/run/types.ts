import type { Group, SphereGeometry, Vector3 } from 'three';
import type { Batch, Mats } from './kit';

export interface Tag {
  set(text: string): void;
}

/**
 * Where a word pinned to the model goes. `up` and `down` are notes: a sentence above or below
 * its point, joined to it by a fine line, and every note on one side of a mechanism stands on
 * one line. The rest are names of parts, set on the point itself: centred on it (`name`),
 * beginning at it (`start`), or ending at it (`end`).
 */
export type Place = 'up' | 'down' | 'name' | 'start' | 'end';

/** What a station gets to build with. */
export interface Ctx {
  batch: Batch;
  mats: Mats;
  /** moving parts and printed text go here */
  dyn: Group;
  /** shared geometry for the grey marbles (other requests) */
  sphere: SphereGeometry;
  /**
   * A few words pinned to a point in the model, shown at one stop (or at each of several).
   * A note can be given a second point to stand clear of (the top of the thing its own point
   * is inside, say): its line is set beyond that, and its leader still runs to its own point.
   */
  tag(beat: string | string[], text: string, pos: Vector3, place?: Place, clear?: Vector3): Tag;
  /**
   * Everything built after this call belongs to one section (a station, or a length of the
   * lane). A section is shown on its own: it rises when the request heads for it, and sinks
   * back into the table afterwards.
   */
  begin(section: string): void;
}

export interface Station {
  /** the stretch of the path where this station is animated */
  s0: number;
  s1: number;
  /** s: the marble's distance along the path; t: seconds; m: the marble's position */
  update(s: number, t: number, m: Vector3): void;
}
