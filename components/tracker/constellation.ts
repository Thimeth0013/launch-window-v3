// A satellite layer as parsed in the browser: one record per satellite, in the
// same order the worker propagates them.
import type { OMMJsonObject } from 'satellite.js';

export interface ConstellationSat {
  id: string; // NORAD id
  name: string;
  /** Layer id (app/lib/satellites/layers.ts). */
  layer: string;
  /** CelesTrak group within the layer (sub-filter key); '' when the server didn't say. */
  group: string;
  /** OMM fields as strings, straight from the CSV — json2satrec accepts them. */
  omm: OMMJsonObject;
}

/**
 * Parse the layer route's OMM CSV (header row, then one row per satellite,
 * optionally a trailing GROUP column). The server normalises it — no quotes,
 * no commas inside fields — so a plain split is enough.
 */
export function parseOmmCsv(text: string, layer: string): ConstellationSat[] {
  const lines = text.split('\n');
  const keys = (lines[0] ?? '').trim().split(',');
  const idCol = keys.indexOf('NORAD_CAT_ID');
  const nameCol = keys.indexOf('OBJECT_NAME');
  const groupCol = keys.indexOf('GROUP'); // not an OMM field: kept out of `omm`
  if (idCol < 0 || nameCol < 0) return [];
  const out: ConstellationSat[] = [];
  for (let i = 1; i < lines.length; i++) {
    const values = lines[i].trim().split(',');
    if (values.length !== keys.length) continue;
    const omm: Record<string, string> = {};
    for (let k = 0; k < keys.length; k++) if (k !== groupCol) omm[keys[k]] = values[k];
    out.push({
      id: values[idCol],
      name: values[nameCol],
      layer,
      group: groupCol >= 0 ? values[groupCol] : '',
      omm: omm as unknown as OMMJsonObject,
    });
  }
  return out;
}
