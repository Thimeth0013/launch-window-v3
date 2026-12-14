// A constellation as parsed in the browser: one record per satellite, in the
// same order the worker propagates them.

export interface ConstellationSat {
  id: string; // NORAD id
  name: string;
  line1: string;
  line2: string;
}

/** Parse CelesTrak-style 3-line TLE text (name / line 1 / line 2). */
export function parseTleText(text: string): ConstellationSat[] {
  const lines = text.split('\n');
  const out: ConstellationSat[] = [];
  for (let i = 0; i + 2 < lines.length; i += 3) {
    const [name, line1, line2] = [lines[i], lines[i + 1], lines[i + 2]];
    if (!line1?.startsWith('1 ') || !line2?.startsWith('2 ')) continue;
    out.push({ id: line1.slice(2, 7).trim().replace(/^0+/, ''), name: name.trim(), line1, line2 });
  }
  return out;
}
