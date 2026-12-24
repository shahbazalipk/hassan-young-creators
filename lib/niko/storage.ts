import { createHash, createHmac } from "crypto";
import { mkdir, readFile, unlink, writeFile } from "fs/promises";
import path from "path";
import { getS3Config } from "@/lib/niko/config";

function dataRoot(): string {
  return process.env.DATA_DIR || path.join(process.cwd(), ".data");
}

function localPath(storageKey: string): string {
  const safe = storageKey.replace(/\.\./g, "").replace(/^\/+/, "");
  return path.join(dataRoot(), "niko-ai", safe);
}

function hmac(key: Buffer | string, value: string): Buffer {
  return createHmac("sha256", key).update(value, "utf8").digest();
}

function sha256Hex(value: Buffer | string): string {
  return createHash("sha256").update(value).digest("hex");
}

function amzDate(now = new Date()) {
  const iso = now.toISOString().replace(/[:-]|\.\d{3}/g, "");
  return { amz: iso, date: iso.slice(0, 8) };
}

async function s3Request(
  method: "PUT" | "GET" | "DELETE",
  storageKey: string,
  body?: Buffer,
  contentType?: string
): Promise<Response> {
  const s3 = getS3Config();
  if (!s3.configured) throw new Error("S3 storage is not configured.");

  const key = storageKey.replace(/^\/+/, "");
  const host = s3.endpoint
    ? new URL(s3.endpoint).host
    : `${s3.bucket}.s3.${s3.region}.amazonaws.com`;
  const protocol = s3.endpoint ? new URL(s3.endpoint).protocol : "https:";
  const pathname = s3.endpoint
    ? `/${s3.bucket}/${key.split("/").map(encodeURIComponent).join("/")}`
    : `/${key.split("/").map(encodeURIComponent).join("/")}`;
  const url = `${protocol}//${host}${pathname}`;
  const payload = body || Buffer.alloc(0);
  const payloadHash = sha256Hex(payload);
  const { amz, date } = amzDate();
  const headers: Record<string, string> = {
    host,
    "x-amz-content-sha256": payloadHash,
    "x-amz-date": amz,
  };
  if (contentType) headers["content-type"] = contentType;

  const signedHeaderNames = Object.keys(headers).sort();
  const canonicalHeaders = signedHeaderNames.map((name) => `${name}:${headers[name]}\n`).join("");
  const signedHeaders = signedHeaderNames.join(";");
  const canonicalRequest = [
    method,
    pathname,
    "",
    canonicalHeaders,
    signedHeaders,
    payloadHash,
  ].join("\n");
  const credentialScope = `${date}/${s3.region}/s3/aws4_request`;
  const stringToSign = [
    "AWS4-HMAC-SHA256",
    amz,
    credentialScope,
    sha256Hex(canonicalRequest),
  ].join("\n");
  const signingKey = hmac(
    hmac(hmac(hmac(`AWS4${s3.secretKey}`, date), s3.region), "s3"),
    "aws4_request"
  );
  const signature = createHmac("sha256", signingKey).update(stringToSign, "utf8").digest("hex");
  headers.authorization = `AWS4-HMAC-SHA256 Credential=${s3.accessKey}/${credentialScope}, SignedHeaders=${signedHeaders}, Signature=${signature}`;

  return fetch(url, {
    method,
    headers,
    body: method === "PUT" ? new Uint8Array(payload) : undefined,
  });
}

export async function putObject(storageKey: string, body: Buffer, contentType: string): Promise<void> {
  const s3 = getS3Config();
  if (s3.configured) {
    const res = await s3Request("PUT", storageKey, body, contentType);
    if (!res.ok) {
      throw new Error("Could not save the file to secure storage.");
    }
    return;
  }
  const full = localPath(storageKey);
  await mkdir(path.dirname(full), { recursive: true });
  await writeFile(full, body);
}

export async function getObject(storageKey: string): Promise<Buffer> {
  const s3 = getS3Config();
  if (s3.configured) {
    const res = await s3Request("GET", storageKey);
    if (!res.ok) throw new Error("Could not read the stored file.");
    return Buffer.from(await res.arrayBuffer());
  }
  return readFile(localPath(storageKey));
}

export async function deleteObject(storageKey: string): Promise<void> {
  const s3 = getS3Config();
  if (s3.configured) {
    await s3Request("DELETE", storageKey);
    return;
  }
  await unlink(localPath(storageKey)).catch(() => undefined);
}

export function makeStorageKey(workspaceId: string, assetId: string, filename: string): string {
  const safeName = filename.replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 80) || "file";
  return `${workspaceId}/${assetId}-${safeName}`;
}
