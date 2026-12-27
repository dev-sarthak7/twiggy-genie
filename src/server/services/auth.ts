import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { and, eq, gt, inArray } from 'drizzle-orm';
import type { z } from 'zod';
import type { evalTokenInput, loginInput, ProfileInput, signupInput } from '../contracts';
import type { Db } from '../db/client';
import { authTokens, carts, type Profile, profiles, users } from '../db/schema';
import { CITY_CENTRES } from '../domain/cities';
import { DomainError } from '../domain/errors';
import { hashPassword, verifyPassword } from './passwords';
import { resolveLocation } from './profile';

export type TokenKind = 'session' | 'mcp';

export interface CurrentUser {
  id: string;
  email: string;
  profile: Profile;
}

const DAY_MS = 24 * 60 * 60 * 1000;
export const TOKEN_LIFETIME_MS: Record<TokenKind, number> = {
  session: 7 * DAY_MS,
  mcp: 60 * DAY_MS,
};

/** Tokens carry 256 random bits, so a fast hash is enough: there is nothing to brute-force. */
const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');

async function createUser(
  db: Db,
  account: { email: string; passwordHash: string | null },
  profile: ProfileInput,
): Promise<string> {
  return db.transaction(async (tx) => {
    const [user] = await tx
      .insert(users)
      .values(account)
      .onConflictDoNothing()
      .returning({ id: users.id });
    if (!user) throw new DomainError('EMAIL_TAKEN', 'An account with this email already exists');
    await tx.insert(profiles).values({
      userId: user.id,
      name: profile.name,
      diet: profile.diet,
      allergens: profile.allergens,
      city: profile.city,
      addressLine: profile.address_line,
      defaultBudget: profile.default_budget,
      ...resolveLocation(profile.city, profile),
    });
    await tx.insert(carts).values({ userId: user.id });
    return user.id;
  });
}

export async function signUp(db: Db, input: z.infer<typeof signupInput>): Promise<string> {
  const passwordHash = await hashPassword(input.password);
  return createUser(db, { email: input.email, passwordHash }, input.profile);
}

// Checked when the email is unknown, so response time does not reveal which emails exist.
const decoyHash = hashPassword(randomUUID());

export async function logIn(db: Db, input: z.infer<typeof loginInput>): Promise<string> {
  const user = await db.query.users.findFirst({ where: eq(users.email, input.email) });
  const matches = await verifyPassword(input.password, user?.passwordHash ?? (await decoyHash));
  if (!user?.passwordHash || !matches) {
    throw new DomainError('UNAUTHENTICATED', 'Incorrect email or password');
  }
  return user.id;
}

/** Creates a fresh, isolated user for automated tests and returns its bearer token. */
export async function createEvalUser(
  db: Db,
  input: z.infer<typeof evalTokenInput>,
): Promise<string> {
  const userId = await createUser(
    db,
    { email: `eval-${randomUUID()}@eval.invalid`, passwordHash: null },
    {
      diet: input.diet,
      allergens: input.allergens,
      city: input.city,
      address_line: '1 Test Street, City Centre',
      default_budget: input.budget ?? null,
      ...CITY_CENTRES[input.city],
    },
  );
  return issueToken(db, userId, 'mcp');
}

export async function issueToken(db: Db, userId: string, kind: TokenKind): Promise<string> {
  const token = `twg_${kind}_${randomBytes(32).toString('base64url')}`;
  await db.insert(authTokens).values({
    tokenHash: hashToken(token),
    userId,
    kind,
    expiresAt: new Date(Date.now() + TOKEN_LIFETIME_MS[kind]),
  });
  return token;
}

export async function authenticate(
  db: Db,
  token: string | null | undefined,
  allowedKinds: TokenKind[],
): Promise<CurrentUser> {
  const [match] = token
    ? await db
        .select({ id: users.id, email: users.email, profile: profiles })
        .from(authTokens)
        .innerJoin(users, eq(users.id, authTokens.userId))
        .innerJoin(profiles, eq(profiles.userId, users.id))
        .where(
          and(
            eq(authTokens.tokenHash, hashToken(token)),
            inArray(authTokens.kind, allowedKinds),
            gt(authTokens.expiresAt, new Date()),
          ),
        )
    : [];
  if (!match) throw new DomainError('UNAUTHENTICATED', 'Missing, invalid or expired token');
  return match;
}

export async function revokeToken(db: Db, token: string): Promise<void> {
  await db.delete(authTokens).where(eq(authTokens.tokenHash, hashToken(token)));
}

/** Replaces any earlier MCP token, so a leaked one can be retired by minting a new one. */
export async function rotateMcpToken(db: Db, userId: string): Promise<string> {
  await db.delete(authTokens).where(and(eq(authTokens.userId, userId), eq(authTokens.kind, 'mcp')));
  return issueToken(db, userId, 'mcp');
}
