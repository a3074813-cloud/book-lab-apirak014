import crypto from 'node:crypto';

export function randomToken(bytes = 32): string {
  return crypto.randomBytes(bytes).toString('base64url');
}

export function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value).digest('hex');
}

export function safeEqual(a: string, b: string): boolean {
  const bufferA = Buffer.from(a);
  const bufferB = Buffer.from(b);
  if (bufferA.length !== bufferB.length) return false;
  return crypto.timingSafeEqual(bufferA, bufferB);
}

// Strong temporary password: 16 characters, mixed case, digits and symbols,
// generated with a cryptographically secure random generator.
export function generateTemporaryPassword(length = 16): string {
  const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const lower = 'abcdefghijkmnpqrstuvwxyz';
  const digits = '23456789';
  const symbols = '!@#$%^&*-_=+';
  const all = upper + lower + digits + symbols;
  const chars: string[] = [
    upper[crypto.randomInt(upper.length)]!,
    upper[crypto.randomInt(upper.length)]!,
    lower[crypto.randomInt(lower.length)]!,
    lower[crypto.randomInt(lower.length)]!,
    digits[crypto.randomInt(digits.length)]!,
    digits[crypto.randomInt(digits.length)]!,
    symbols[crypto.randomInt(symbols.length)]!,
  ];
  while (chars.length < length) {
    chars.push(all[crypto.randomInt(all.length)]!);
  }
  // Fisher-Yates shuffle with secure randomness.
  for (let i = chars.length - 1; i > 0; i -= 1) {
    const j = crypto.randomInt(i + 1);
    const tmp = chars[i]!;
    chars[i] = chars[j]!;
    chars[j] = tmp;
  }
  return chars.join('');
}
