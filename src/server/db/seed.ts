import { readFile } from 'node:fs/promises';
import { sql } from 'drizzle-orm';
import { z } from 'zod';
import { ALLERGENS } from '../domain/allergens';
import { CITIES } from '../domain/cities';
import { VEG_TYPES } from '../domain/diet';
import type { Db } from './client';
import { dishes, restaurants } from './schema';

const restaurantRow = z
  .object({
    id: z.string(),
    name: z.string(),
    city: z.enum(CITIES),
    cuisine: z.string(),
    description: z.string(),
    lat: z.number(),
    lng: z.number(),
    rating: z.number(),
    open_hours: z.string(),
    is_open: z.boolean(),
    price_band: z.number().int(),
  })
  .transform(({ open_hours, is_open, price_band, ...rest }) => ({
    ...rest,
    openHours: open_hours,
    isOpen: is_open,
    priceBand: price_band,
  }));

const dishRow = z
  .object({
    id: z.string(),
    restaurant_id: z.string(),
    name: z.string(),
    veg_type: z.enum(VEG_TYPES),
    jain_friendly: z.boolean(),
    spice_level: z.number().int(),
    allergens: z.array(z.enum(ALLERGENS)),
    price: z.number().int().positive(),
    prep_minutes: z.number().int().positive(),
    rating: z.number(),
  })
  .transform(({ restaurant_id, veg_type, jain_friendly, spice_level, prep_minutes, ...rest }) => ({
    ...rest,
    restaurantId: restaurant_id,
    vegType: veg_type,
    jainFriendly: jain_friendly,
    spiceLevel: spice_level,
    prepMinutes: prep_minutes,
  }));

const BATCH_SIZE = 500;

async function readJson(path: string): Promise<unknown> {
  return JSON.parse(await readFile(path, 'utf8'));
}

/** Loads the catalogue. Safe to run repeatedly: existing rows are left untouched. */
export async function seedCatalogue(db: Db, dataDir = 'data') {
  const restaurantRows = z
    .array(restaurantRow)
    .parse(await readJson(`${dataDir}/restaurants.json`));
  const dishRows = z.array(dishRow).parse(await readJson(`${dataDir}/dishes.json`));

  await db.transaction(async (tx) => {
    await tx.insert(restaurants).values(restaurantRows).onConflictDoNothing();
    for (let start = 0; start < dishRows.length; start += BATCH_SIZE) {
      await tx
        .insert(dishes)
        .values(dishRows.slice(start, start + BATCH_SIZE))
        .onConflictDoNothing();
    }
  });

  const [counts] = await db
    .select({
      restaurants: sql<number>`(select count(*)::int from ${restaurants})`,
      dishes: sql<number>`(select count(*)::int from ${dishes})`,
    })
    .from(sql`(select 1) as one`);
  return counts;
}
