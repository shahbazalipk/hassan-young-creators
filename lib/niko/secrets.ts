import { createCipheriv, createDecipheriv, createHash, randomBytes } from "crypto";

function secretKey(): Buffer {
  const secret = process.env.SESSION_SECRET || "";
  if (secret.length < 32) {
    throw new Error("SESSION_SECRET must be set to at least 32 characters.");
  }
  return createHash("sha256").update(secret).digest();
}

export function encryptSecret(plain: string): string {
  const value = String(plain || "").trim();
  if (!value) return "";
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", secretKey(), iv);
  const encrypted = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString("hex")}.${tag.toString("hex")}.${encrypted.toString("hex")}`;
}

export function decryptSecret(payload: string | null | undefined): string {
  const raw = String(payload || "").trim();
  if (!raw) return "";
  const [ivHex, tagHex, dataHex] = raw.split(".");
  if (!ivHex || !tagHex || !dataHex) return "";
  try {
    const decipher = createDecipheriv("aes-256-gcm", secretKey(), Buffer.from(ivHex, "hex"));
    decipher.setAuthTag(Buffer.from(tagHex, "hex"));
    return Buffer.concat([decipher.update(Buffer.from(dataHex, "hex")), decipher.final()]).toString("utf8");
  } catch {
    return "";
  }
}
