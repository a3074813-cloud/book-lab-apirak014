import argon2 from 'argon2';
import { randomToken } from '../utils/crypto.js';

const ARGON_OPTIONS: argon2.HashOptions = {
  type: argon2.argon2id,
  memoryCost: 19_456,
  timeCost: 2,
  parallelism: 1,
};

export function hashPassword(password: string): Promise<string> {
  return argon2.hash(password, ARGON_OPTIONS);
}

export async function verifyPassword(hash: string, password: string): Promise<boolean> {
  try {
    return await argon2.verify(hash, password);
  } catch {
    return false;
  }
}

let dummyHash: Promise<string> | null = null;

/** Burn comparable CPU time when the account does not exist, to limit user enumeration. */
export async function verifyDummy(password: string): Promise<void> {
  if (!dummyHash) dummyHash = hashPassword(randomToken(24));
  await verifyPassword(await dummyHash, password);
}
