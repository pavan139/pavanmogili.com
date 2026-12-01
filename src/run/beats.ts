/**
 * The stops along the request's path: where each one is, and how the camera frames it. The
 * words are elsewhere: each stop's title and paragraph in src/tour.ts, and its term, figures
 * and caveats in src/content.ts.
 */
import { concepts, exhibits, person, turtledove } from '../content';
import { stops } from '../tour';
import { ROW_Z, S, rowAt } from './track';

export interface Built {
  name: string;
  /** the figure with its denominator, in one line */
  short: string;
  line: string;
  figure: string;
  figureText: string;
  caveat: string;
  links: { label: string; href: string }[];
}
export interface Beat {
  id: string;
  /** distance along the path where the marble stops */
  s: number;
  district: number;
  kicker: string;
  title: string;
  /** one short paragraph: what the part does, and what the model on the table shows */
  text: string;
  /** the engineer's term for what this stop teaches (src/content.ts) */
  term?: string;
  built?: Built;
  /**
   * The shot. The look-at point, and the width and depth of table that must fit on screen.
   * `wp` is the width to frame on an upright screen, where it differs: there is no room there
   * for a stop's surroundings. `h` is how tall the subject stands, where it is tall. `pitch`
   * and `yaw` are where the camera stands (see SHOT below for what they are when not given).
   * (An upright picture is short, so there it is mostly `d` that decides how close the view is.)
   */
  cam: { x: number; z: number; w: number; d: number; pitch?: number; yaw?: number; h?: number; wp?: number };
  end?: boolean;
}

export const DISTRICTS = ['Request', 'Retrieval', 'Inference', 'Agents and tools', 'Evaluation', 'Product', 'Response'];

const ex = (id: string, line?: string): Built => {
  const e = exhibits.find((x) => x.id === id)!;
  return { name: e.name, short: e.short, line: line ?? e.line, figure: e.figure, figureText: e.figureText, caveat: e.caveat, links: e.links };
};


const shots: Omit<Beat, 'title' | 'text'>[] = [
  {
    id: 'start',
    s: S(1, -30.5),
    district: 0,
    kicker: 'The request',
    cam: { x: -28.4, z: 24.0, w: 16, d: 10.5 },
  },
  {
    id: 'rag-ask',
    s: S(1, -23),
    district: 1,
    kicker: '01 Retrieval',
    cam: { x: -25.2, z: 19.6, w: 11, d: 7 },
  },
  {
    id: 'rag-find',
    s: S(1, -13.6),
    district: 1,
    kicker: '01 Retrieval',
    cam: { x: -15, z: 15.1, w: 13.5, d: 15.6 },
  },
  {
    id: 'rag-cite',
    s: S(1, -5.2),
    district: 1,
    kicker: '01 Retrieval',
    built: ex('plandesk'),
    cam: { x: -7.6, z: 19.6, w: 10.5, d: 7.5 },
  },
  {
    id: 'time-then',
    s: S(1, 10),
    district: 1,
    kicker: '01 Retrieval',
    cam: { x: 10.2, z: 18.3, w: 16.5, d: 8.1 },
  },
  {
    id: 'time-now',
    s: S(1, 15),
    district: 1,
    kicker: '01 Retrieval',
    built: ex('temporal-rag'),
    cam: { x: 10.2, z: 18.3, w: 16.5, d: 8.1 },
  },
  {
    id: 'batch-wait',
    s: S(2, 17.55),
    district: 2,
    kicker: '02 Inference',
    cam: { x: 13.6, z: 6.0, w: 13.5, d: 9 },
  },
  {
    id: 'batch-go',
    s: S(2, 8.3),
    district: 2,
    kicker: '02 Inference',
    built: ex('servegate'),
    cam: { x: 10.0, z: 3.6, w: 15.4, d: 10.5, wp: 19.6 },
  },
  {
    id: 'model',
    s: S(2, 0),
    district: 2,
    kicker: '02 Inference',
    cam: { x: 0, z: 1.6, w: 27, d: 18, wp: 15.5 },
  },
  {
    id: 'spec-draft',
    s: S(2, -6.5),
    district: 2,
    kicker: '02 Inference',
    cam: { x: -9.6, z: 5.3, w: 11, d: 6.5 },
  },
  {
    id: 'spec-verify',
    s: S(2, -12.4),
    district: 2,
    kicker: '02 Inference',
    cam: { x: -10.6, z: 5.3, w: 11.5, d: 6.5 },
  },
  {
    id: 'spec-bonus',
    s: S(2, -19.6),
    district: 2,
    kicker: '02 Inference',
    built: ex('speculative-decoding'),
    cam: { x: -13.8, z: 5.6, w: 14.8, d: 7.2, wp: 16.2 },
  },
  {
    id: 'cap-issue',
    s: S(3, -18.2),
    district: 3,
    kicker: '03 Agents and tools',
    cam: { x: -19.1, z: -8, w: 10, d: 7.5 },
  },
  {
    id: 'cap-door',
    s: S(3, -7.4),
    district: 3,
    kicker: '03 Agents and tools',
    built: ex('capability-guard'),
    cam: { x: -11, z: -8.4, w: 12, d: 8.5 },
  },
  {
    id: 'agent-loop',
    s: S(3, -1.6),
    district: 3,
    kicker: '03 Agents and tools',
    cam: { x: -1.6, z: -10.6, w: 11.5, d: 8 },
  },
  {
    id: 'crash-commit',
    s: S(3, 7.4),
    district: 3,
    kicker: '03 Agents and tools',
    // (and one view for the crash and the retry)
    cam: { x: 9.6, z: -10.2, w: 15, d: 7.5 },
  },
  {
    id: 'crash-retry',
    s: S(3, 16),
    district: 3,
    kicker: '03 Agents and tools',
    built: ex('resilient-agent-runtime'),
    cam: { x: 9.6, z: -10.2, w: 15, d: 7.5 },
  },
  {
    id: 'eval-plant',
    s: S(4, 17),
    district: 4,
    kicker: '04 Evaluation',
    // (one view for both stops of the gate: between them only the request and the bar move)
    cam: { x: 14.6, z: -24, w: 14.2, d: 8.5 },
  },
  {
    id: 'eval-gate',
    s: S(4, 8.3),
    district: 4,
    kicker: '04 Evaluation',
    built: {
      name: 'agent-regression',
      short: '128/128 injected faults, on a fixture agent',
      line: 'A release gate for agents that grades outputs and execution traces against independent oracles.',
      figure: '128/128',
      figureText: 'injected faults caught across 8 fault types, on a deterministic fixture agent.',
      caveat: 'A deterministic fixture agent: this measures the gate, not the quality of a model.',
      links: [{ label: 'Repository', href: 'https://github.com/pavan139/agent-regression' }],
    },
    cam: { x: 14.6, z: -24, w: 14.2, d: 8.5 },
  },
  {
    id: 'lineage',
    s: S(4, -3),
    district: 4,
    kicker: '04 Evaluation',
    built: ex('count-lineages', 'Research: item-level analyses of LLM benchmarks treat every leaderboard model as independent. Most share a base model with many others.'),
    cam: { x: -0.4, z: -24.0, w: 14.5, d: 10 },
  },
  {
    id: 'mcp',
    s: S(4, -10.25),
    district: 5,
    kicker: '05 Product',
    // (the same view as the next stop: between the two only the request moves, and the plan appears)
    cam: { x: -13.4, z: -26.4, w: 12.5, d: 12.6 },
  },
  {
    id: 'product',
    s: S(4, -16.4),
    district: 5,
    kicker: '05 Product',
    built: {
      name: turtledove.name,
      short: '32 tools on an OAuth MCP server',
      line: `${turtledove.summary} ${turtledove.points[0]}`,
      figure: '32',
      figureText: 'tools on an OAuth MCP server that lets AI assistants act for one partner, with their approval.',
      caveat: turtledove.status,
      links: [{ label: turtledove.hrefLabel, href: turtledove.href }],
    },
    cam: { x: -13.4, z: -26.4, w: 12.5, d: 12.6 },
  },
  {
    id: 'end',
    s: S(4, -30),
    district: 6,
    kicker: 'Response',
    cam: { x: -27.4, z: -23.2, w: 13.5, d: 8 },
    end: true,
  },
];

export const beats: Beat[] = shots.map((b) =>
  b.end
    ? { ...b, title: person.name, text: `${person.role}. ${stops[b.id].text} ${person.openTo}` }
    : { ...b, title: stops[b.id].title, text: stops[b.id].text },
);

// each stop teaches one concept, and carries its term (the first stop sets the scene instead)
for (const b of beats) {
  const c = concepts.find((x) => x.id === b.id);
  if (c && b.id !== 'start') b.term = c.term;
}

// camera look-at points above were drawn on rows 14 apart; move them with the rows
const DRAWN = [21, 7, -7, -21];
/**
 * Where the camera stands when a stop does not say: square to the table, and above it. The
 * table's lanes then run level across the page, in line with the words beside them.
 */
export const SHOT = { pitch: 44, yaw: 0, h: 2.4 };
for (const b of beats) {
  const r = rowAt(b.s);
  if (b.id !== 'model') b.cam.z += ROW_Z[r] - DRAWN[r];
  b.cam.pitch ??= SHOT.pitch;
  b.cam.yaw ??= SHOT.yaw;
  b.cam.h ??= SHOT.h;
}
