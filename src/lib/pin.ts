/**
 * Deterministic salted SHA-256 PIN hashing (works in Browser Web Crypto and Node.js).
 */
const PIN_SALT = "brew-and-co-cafe-pin-v1";

export async function hashStaffPin(pin: string): Promise<string> {
  const input = `${PIN_SALT}:${pin.trim()}`;
  const data = new TextEncoder().encode(input);
  const digest = await globalThis.crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export async function verifyStaffPin(
  pin: string,
  expectedHash: string
): Promise<boolean> {
  const computed = await hashStaffPin(pin);
  if (computed.length !== expectedHash.length) return false;
  let diff = 0;
  for (let i = 0; i < computed.length; i++) {
    diff |= computed.charCodeAt(i) ^ expectedHash.charCodeAt(i);
  }
  return diff === 0;
}
