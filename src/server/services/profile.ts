import { eq } from 'drizzle-orm';
import type { z } from 'zod';
import type { profileUpdateInput } from '../contracts';
import type { Db } from '../db/client';
import { type Profile, profiles } from '../db/schema';
import { CITY_CENTRES, type City, type Coordinates } from '../domain/cities';
import { distanceKm } from '../domain/delivery';
import { DomainError } from '../domain/errors';
import type { CurrentUser } from './auth';

const CITY_RADIUS_KM = 40;

/** Uses the given coordinates if they are plausible for the city, else the city centre. */
export function resolveLocation(city: City, location: Partial<Coordinates>): Coordinates {
  const { lat, lng } = location;
  if (lat === undefined || lng === undefined) return CITY_CENTRES[city];
  if (distanceKm({ lat, lng }, CITY_CENTRES[city]) > CITY_RADIUS_KM) {
    throw new DomainError('INVALID_INPUT', `That location is not in ${city}`);
  }
  return { lat, lng };
}

export async function updateProfile(
  db: Db,
  user: CurrentUser,
  input: z.infer<typeof profileUpdateInput>,
): Promise<Profile> {
  const current = user.profile;
  const city = input.city ?? current.city;
  const moved = city !== current.city || input.lat !== undefined || input.lng !== undefined;

  const [updated] = await db
    .update(profiles)
    .set({
      diet: input.diet ?? current.diet,
      allergens: input.allergens ?? current.allergens,
      city,
      theme: input.theme ?? current.theme,
      addressLine: input.address_line ?? current.addressLine,
      // Null is meaningful for these two: it clears the value.
      name: input.name === undefined ? current.name : input.name,
      defaultBudget:
        input.default_budget === undefined ? current.defaultBudget : input.default_budget,
      ...(moved ? resolveLocation(city, input) : {}),
    })
    .where(eq(profiles.userId, user.id))
    .returning();
  if (!updated) throw new DomainError('NOT_FOUND', 'Profile not found');
  return updated;
}

export function toProfileDto(user: Pick<CurrentUser, 'email'>, profile: Profile) {
  return {
    email: user.email,
    name: profile.name,
    diet: profile.diet,
    allergens: profile.allergens,
    city: profile.city,
    address_line: profile.addressLine,
    default_budget: profile.defaultBudget,
    theme: profile.theme,
  };
}
