import { scryptSync, timingSafeEqual } from "node:crypto";

const encoder = new TextEncoder();
const base64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes));
const unbase64 = (text: string) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));

export function randomToken(bytes = 32): string {
  return base64(crypto.getRandomValues(new Uint8Array(bytes)))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replaceAll("=", "");
}

const ALPHABET = "abcdefghijkmnpqrstuvwxyz23456789";

/** Short, readable and random enough for row and record ids. */
export function shortId(length = 12): string {
  const bytes = crypto.getRandomValues(new Uint8Array(length));
  return Array.from(bytes, (b) => ALPHABET[b % ALPHABET.length]).join("");
}

export async function sha256(text: string): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", encoder.encode(text)));
  return Array.from(digest, (b) => b.toString(16).padStart(2, "0")).join("");
}

// OWASP's scrypt setting for 16 MB of memory, which fits a Durable Object.
const SCRYPT = { N: 2 ** 14, r: 8, p: 5, maxmem: 64 * 1024 * 1024 };

export function hashPassword(password: string): string {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  return `${base64(salt)}.${base64(new Uint8Array(scryptSync(password.normalize("NFKC"), salt, 32, SCRYPT)))}`;
}

export function checkPassword(password: string, stored: string): boolean {
  const [salt = "", hash = ""] = stored.split(".");
  const expected = unbase64(hash);
  const actual = scryptSync(password.normalize("NFKC"), unbase64(salt), 32, SCRYPT);
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

async function aesKey(secret: string): Promise<CryptoKey> {
  const material = await crypto.subtle.importKey("raw", encoder.encode(secret), "HKDF", false, ["deriveKey"]);
  return crypto.subtle.deriveKey(
    { name: "HKDF", hash: "SHA-256", salt: encoder.encode("inhouse"), info: encoder.encode("saved-keys") },
    material,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

export async function encrypt(text: string, secret: string): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    await aesKey(secret),
    encoder.encode(text),
  );
  return `${base64(iv)}.${base64(new Uint8Array(data))}`;
}

export async function decrypt(text: string, secret: string): Promise<string> {
  const [iv = "", data = ""] = text.split(".");
  const plain = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: unbase64(iv) },
    await aesKey(secret),
    unbase64(data),
  );
  return new TextDecoder().decode(plain);
}
