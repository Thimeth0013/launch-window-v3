// Satellite layers on /tracker: whole groups of satellites drawn as coloured
// dots, each made of one or more CelesTrak groups. Server (download) and client
// (ledger, colours) both import this file, so keep it free of Node-only imports.
//
// Colours are the categorical palette's dark steps, assigned in slot order and
// never cycled — a layer keeps its colour whichever others are on. Seven, not
// eight: dots on a globe are "all pairs" (any two layers can sit side by side),
// and no 8-hue set separates every pair. The order also uses altitude as a
// second cue: the colours that clash (orange, aqua) go to the layers with an
// orbit of their own (geostationary ~36,000 km, navigation ~20,000 km), so the
// low-orbit layers sharing the sky (blue, yellow, magenta, green) are mutually
// distinct. Violet is close to blue; it's the small military layer. Each layer
// can be switched on alone (and narrowed with its sub-filter) to tell any two
// apart for certain.

import type { SatCategory } from './catalog';

export interface LayerGroup {
  /** CelesTrak GP group name. */
  id: string;
  /** Name in the ledger's sub-filter. */
  label: string;
}

export interface SatLayer {
  id: string;
  label: string;
  /** One line under the label in the ledger. */
  description: string;
  /** Hex, the categorical slot's dark step. */
  colour: string;
  /**
   * CelesTrak GP groups merged into this layer, deduplicated by NORAD id: a
   * satellite belongs to the first group that lists it, so a catch-all group
   * goes last. Layers with more than one group get a sub-filter in the ledger.
   */
  groups: LayerGroup[];
  /** List category for a satellite picked from this layer and tracked. */
  category: SatCategory;
}

export const SAT_LAYERS: readonly SatLayer[] = [
  {
    id: 'starlink',
    label: 'Starlink',
    description: 'SpaceX broadband · low orbit, ~350–570 km',
    colour: '#3987e5',
    groups: [{ id: 'starlink', label: 'Starlink' }],
    category: 'starlink',
  },
  {
    id: 'geo',
    label: 'Geostationary',
    description: 'TV, comms, some weather & military · ~36,000 km',
    colour: '#d95926',
    groups: [{ id: 'geo', label: 'Geostationary' }],
    category: 'relay',
  },
  {
    id: 'navigation',
    label: 'Navigation',
    description: 'GPS, GLONASS, Galileo, BeiDou · ~20,000 km',
    colour: '#199e70',
    groups: [
      { id: 'gps-ops', label: 'GPS (US)' },
      { id: 'glo-ops', label: 'GLONASS (Russia)' },
      { id: 'galileo', label: 'Galileo (EU)' },
      { id: 'beidou', label: 'BeiDou (China)' },
      { id: 'gnss', label: 'Regional (QZSS, NavIC)' }, // the rest of CelesTrak's GNSS group
    ],
    category: 'navigation',
  },
  {
    id: 'comms',
    label: 'Other comms constellations',
    description: 'OneWeb, Amazon Leo, Qianfan, Guowang, Iridium, Globalstar…',
    colour: '#c98500',
    groups: [
      { id: 'oneweb', label: 'OneWeb' },
      { id: 'kuiper', label: 'Amazon Leo (Kuiper)' },
      { id: 'qianfan', label: 'Qianfan (Thousand Sails)' },
      { id: 'hulianwang', label: 'Guowang (SatNet)' },
      { id: 'telesat', label: 'Telesat' },
      { id: 'iridium-NEXT', label: 'Iridium' },
      { id: 'globalstar', label: 'Globalstar' },
      { id: 'orbcomm', label: 'Orbcomm' },
    ],
    category: 'relay',
  },
  {
    id: 'earth',
    label: 'Earth observation & weather',
    description: 'Imaging, radar, weather · mostly polar low orbit',
    colour: '#d55181',
    groups: [
      { id: 'weather', label: 'Weather' },
      { id: 'resource', label: 'Earth resources' },
      { id: 'planet', label: 'Planet' },
      { id: 'spire', label: 'Spire' },
      { id: 'sar', label: 'Radar imaging (SAR)' },
      { id: 'dmc', label: 'Disaster monitoring' },
      { id: 'argos', label: 'Argos data collection' },
      { id: 'sarsat', label: 'Search & rescue' },
    ],
    category: 'earth',
  },
  {
    id: 'science',
    label: 'Science, stations & small sats',
    description: 'Space stations, science, CubeSats, amateur radio',
    colour: '#0ca30c',
    groups: [
      { id: 'stations', label: 'Space stations' },
      { id: 'science', label: 'Science' },
      { id: 'geodetic', label: 'Geodetic' },
      { id: 'cubesat', label: 'CubeSats' },
      { id: 'amateur', label: 'Amateur radio' },
      { id: 'education', label: 'Education' },
      { id: 'engineering', label: 'Engineering' },
      { id: 'satnogs', label: 'SatNOGS' },
    ],
    category: 'science',
  },
  {
    id: 'military',
    label: 'Military',
    description: 'Publicly catalogued only — classified ones are never published',
    colour: '#9085e9',
    groups: [{ id: 'military', label: 'Military' }],
    category: 'custom',
  },
];

export function getLayer(id: string): SatLayer | undefined {
  return SAT_LAYERS.find((l) => l.id === id);
}
