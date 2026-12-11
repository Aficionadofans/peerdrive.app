import { createHmac } from "node:crypto";

export function normalizePhone(raw: string) {
  const digits = raw.replace(/\D/g, "");
  if (digits.length === 10) return `+1${digits}`;
  if (digits.length === 11 && digits.startsWith("1")) return `+${digits}`;
  return `+${digits}`;
}

export function maskPhone(raw: string) {
  const digits = raw.replace(/\D/g, "");
  return digits.length >= 4 ? `***-***-${digits.slice(-4)}` : "SMS-ANON";
}

export function hashPhone(raw: string) {
  const secret = process.env.PHONE_HASH_SECRET;
  if (!secret) throw new Error("Missing PHONE_HASH_SECRET");
  return createHmac("sha256", secret).update(normalizePhone(raw)).digest("hex");
}
