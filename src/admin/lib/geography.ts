import countryPointsData from '../assets/country-label-points.json';
import regionPointsData from '../assets/region-label-points.json';

type Point = [number, number]; // Leaflet order: latitude, longitude
const countryPoints = countryPointsData as unknown as Record<string, [number, number, string, string[]]>;
const regionPoints = regionPointsData as [string, number, number, string[]][];
const keyFor = (label: string) => label.normalize('NFD').replace(/\p{M}/gu, '').trim().toLowerCase().replace(/\s+/g, ' ');

const countryByName = new Map<string, string | null>();
const regionByName = new Map<string, Point | null>();
for (const [code, [, , name, aliases]] of Object.entries(countryPoints)) {
  for (const label of [name, ...aliases]) {
    const key = keyFor(label);
    if (!countryByName.has(key)) countryByName.set(key, code);
    else if (countryByName.get(key) !== code) countryByName.set(key, null);
  }
}
for (const [code, lat, lng, aliases] of regionPoints) {
  for (const label of new Set(aliases.map(keyFor))) {
    const key = `${code}:${label}`;
    // Do not guess if names within a country collide.
    regionByName.set(key, regionByName.has(key) ? null : [lat, lng]);
  }
}
export const referenceCountryCode = (name: string) => countryByName.get(keyFor(name)) ?? null;
export const referenceCountryName = (code: string) => Object.prototype.hasOwnProperty.call(countryPoints, code) ? countryPoints[code][2] : undefined;
export const countryPoint = (code: string): Point | null => {
  if (!Object.prototype.hasOwnProperty.call(countryPoints, code)) return null;
  const [lat, lng] = countryPoints[code];
  return [lat, lng];
};
export const regionPoint = (code: string, region: string) => regionByName.get(`${code}:${keyFor(region)}`) ?? null;
export const listenPoint = ({ latitude, longitude }: { latitude?: number | null; longitude?: number | null }): Point | null => (
  typeof latitude === 'number' && typeof longitude === 'number' &&
  Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180 ? [latitude, longitude] : null
);
