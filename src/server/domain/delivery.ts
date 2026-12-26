import type { Coordinates } from './cities';

const EARTH_RADIUS_KM = 6371;
/** Roads are longer than straight lines; 1.3 is a common urban detour factor. */
const ROAD_FACTOR = 1.3;
const RIDER_SPEED_KMH = 25;

const toRadians = (degrees: number) => (degrees * Math.PI) / 180;

/** Great-circle distance (haversine). */
export function distanceKm(from: Coordinates, to: Coordinates): number {
  const dLat = toRadians(to.lat - from.lat);
  const dLng = toRadians(to.lng - from.lng);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRadians(from.lat)) * Math.cos(toRadians(to.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.sqrt(a));
}

/** Rounded up, so we never promise a faster delivery than we calculated. */
export function travelMinutes(from: Coordinates, to: Coordinates): number {
  return Math.ceil(((distanceKm(from, to) * ROAD_FACTOR) / RIDER_SPEED_KMH) * 60);
}
