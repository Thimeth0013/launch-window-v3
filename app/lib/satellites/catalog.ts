// Satellites tracked on /tracker by default. NORAD ids were checked against
// N2YO's /tle endpoint (Dec 2026) — they all return a current TLE. Server and
// client both import this file, so keep it free of Node-only imports.

import type { OMMJsonObject } from 'satellite.js';

export type SatCategory =
  | 'stations'
  | 'science'
  | 'earth'
  | 'weather'
  | 'navigation'
  | 'relay'
  | 'historic'
  | 'starlink'
  | 'launch'
  | 'custom';

export interface SatelliteConfig {
  /** NORAD catalog number */
  id: string;
  name: string;
  category: SatCategory;
  /** One line shown in the detail panel. */
  blurb?: string;
}

export const CATEGORY_LABELS: Record<SatCategory, string> = {
  stations: 'Space Stations',
  science: 'Space Science',
  earth: 'Earth Observation',
  weather: 'Weather',
  navigation: 'Navigation',
  relay: 'Data Relay',
  historic: 'Historic',
  starlink: 'Starlink',
  launch: 'This launch',
  custom: 'Added by you',
};

export const SATELLITE_CONFIGS: SatelliteConfig[] = [
  // Stations
  { id: '25544', name: 'ISS', category: 'stations', blurb: 'International Space Station, crewed since 2000.' },
  { id: '48274', name: 'Tiangong', category: 'stations', blurb: "China's space station (Tianhe core module)." },

  // Space science
  { id: '20580', name: 'Hubble', category: 'science', blurb: 'Hubble Space Telescope, in orbit since 1990.' },
  { id: '25867', name: 'Chandra', category: 'science', blurb: 'X-ray observatory on a highly elliptical orbit reaching a third of the way to the Moon.' },
  { id: '25989', name: 'XMM-Newton', category: 'science', blurb: 'ESA X-ray observatory on a 48-hour elliptical orbit.' },
  { id: '33053', name: 'Fermi', category: 'science', blurb: 'Gamma-ray space telescope.' },
  { id: '38358', name: 'NuSTAR', category: 'science', blurb: 'High-energy X-ray telescope in a near-equatorial orbit.' },
  { id: '44874', name: 'CHEOPS', category: 'science', blurb: 'ESA exoplanet-characterising telescope.' },

  // Earth observation
  { id: '39084', name: 'Landsat 8', category: 'earth', blurb: 'Land imaging, sun-synchronous orbit.' },
  { id: '49260', name: 'Landsat 9', category: 'earth', blurb: 'Land imaging, sun-synchronous orbit.' },
  { id: '25994', name: 'Terra', category: 'earth', blurb: "NASA's Earth Observing System flagship." },
  { id: '27424', name: 'Aqua', category: 'earth', blurb: "Studies Earth's water cycle." },
  { id: '40697', name: 'Sentinel-2A', category: 'earth', blurb: 'Copernicus multispectral imager.' },
  { id: '39634', name: 'Sentinel-1A', category: 'earth', blurb: 'Copernicus radar imager.' },
  { id: '46984', name: 'Sentinel-6', category: 'earth', blurb: 'Sea-level altimetry (Michael Freilich).' },
  { id: '37849', name: 'Suomi NPP', category: 'earth', blurb: 'Weather and climate observations.' },

  // Weather
  { id: '33591', name: 'NOAA-19', category: 'weather', blurb: 'Polar-orbiting weather satellite.' },
  { id: '43013', name: 'NOAA-20', category: 'weather', blurb: 'JPSS-1 polar-orbiting weather satellite.' },
  { id: '40069', name: 'Meteor-M 2', category: 'weather', blurb: 'Russian polar-orbiting weather satellite.' },
  { id: '41866', name: 'GOES-16', category: 'weather', blurb: 'Geostationary weather satellite over the Americas.' },
  { id: '51850', name: 'GOES-18', category: 'weather', blurb: 'Geostationary weather satellite over the Pacific.' },
  { id: '40732', name: 'Meteosat-11', category: 'weather', blurb: 'Geostationary weather satellite over Europe and Africa.' },
  { id: '41836', name: 'Himawari-9', category: 'weather', blurb: 'Geostationary weather satellite over East Asia.' },

  // Navigation
  { id: '43873', name: 'GPS III SV01', category: 'navigation', blurb: 'First GPS III satellite ("Vespucci").' },
  { id: '41019', name: 'GPS IIF-12', category: 'navigation', blurb: 'GPS Block IIF satellite.' },
  { id: '37846', name: 'Galileo PFM', category: 'navigation', blurb: "First satellite of Europe's Galileo system." },

  // Relay
  { id: '42915', name: 'TDRS-13', category: 'relay', blurb: 'NASA Tracking and Data Relay Satellite (geostationary).' },

  // Historic
  { id: '5', name: 'Vanguard 1', category: 'historic', blurb: 'Launched 1958 — the oldest human-made object still in orbit.' },
  { id: '7530', name: 'AMSAT-OSCAR 7', category: 'historic', blurb: 'Amateur radio satellite from 1974, still transmitting in sunlight.' },
  { id: '27386', name: 'Envisat', category: 'historic', blurb: 'Large ESA Earth-observation satellite, inactive since 2012.' },
];

export const CONFIG_BY_ID = new Map(SATELLITE_CONFIGS.map((c) => [c.id, c]));

/** What the tracker page hands to the client for each satellite. */
export interface TrackedSatellite {
  id: string;
  name: string;
  category: SatCategory;
  blurb?: string;
  /** Empty when `omm` is set. */
  line1: string;
  line2: string;
  /**
   * Orbital elements as CelesTrak OMM JSON, used instead of the TLE lines.
   * Objects catalogued since 2026 have 6-digit NORAD ids, which don't fit the
   * TLE format, so CelesTrak only publishes them this way.
   */
  omm?: OMMJsonObject;
  /** Not in orbit before this time (ISO), e.g. a launch's orbit insertion. */
  inOrbitFrom?: string;
  /** Last successful TLE fetch (ISO). */
  fetchedAt: string;
}

/** NORAD ids are positive integers (N2YO supports > 100000 too). */
export function isValidNoradId(id: string): boolean {
  return /^\d{1,7}$/.test(id) && Number(id) > 0;
}

/** N2YO category ids offered in the "What's above me" picker. */
export const ABOVE_CATEGORIES: Record<string, string> = {
  '52': 'Starlink',
  '1': 'Brightest',
  '2': 'ISS',
  '3': 'Weather',
  '20': 'GPS',
  '18': 'Amateur radio',
  '26': 'Space & Earth science',
  '30': 'Military',
};
