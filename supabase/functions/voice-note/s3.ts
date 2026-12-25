// AWS SigV4 for S3-compatible storage (Cloudflare R2), Web Crypto only.
export type Store = { endpoint: string; bucket: string; accessKey: string; secretKey: string; region?: string };
const enc = new TextEncoder();
const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");
const sha = async (s: string) => hex(await crypto.subtle.digest("SHA-256", enc.encode(s)));
async function hmac(key: ArrayBuffer | Uint8Array, msg: string) {
  const k = await crypto.subtle.importKey("raw", key as BufferSource, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return crypto.subtle.sign("HMAC", k, enc.encode(msg));
}
const uri = (s: string) => encodeURIComponent(s).replace(/[!*'()]/g, (c) => "%" + c.charCodeAt(0).toString(16).toUpperCase());

// A signed URL. Every header in `headers` is part of the signature: signing content-length and
// content-type means the store itself refuses a body of another size or type.
export async function presign(s: Store, method: string, key: string, expires: number, headers: Record<string, string> = {}) {
  const url = new URL(s.endpoint);
  const region = s.region ?? "auto";
  const amz = new Date().toISOString().replace(/[:-]|\.\d{3}/g, "");
  const scope = `${amz.slice(0, 8)}/${region}/s3/aws4_request`;
  const path = "/" + uri(s.bucket) + "/" + key.split("/").map(uri).join("/");
  const all: Record<string, string> = { ...headers, host: url.host };
  const names = Object.keys(all).sort();
  const q: Record<string, string> = {
    "X-Amz-Algorithm": "AWS4-HMAC-SHA256", "X-Amz-Credential": `${s.accessKey}/${scope}`, "X-Amz-Date": amz,
    "X-Amz-Expires": String(expires), "X-Amz-SignedHeaders": names.join(";"),
  };
  const qs = Object.keys(q).sort().map((k) => `${uri(k)}=${uri(q[k])}`).join("&");
  const canonical = [method, path, qs, names.map((n) => `${n}:${all[n]}\n`).join(""), names.join(";"), "UNSIGNED-PAYLOAD"].join("\n");
  const toSign = ["AWS4-HMAC-SHA256", amz, scope, await sha(canonical)].join("\n");
  let k: ArrayBuffer | Uint8Array = enc.encode(`AWS4${s.secretKey}`);
  for (const part of [amz.slice(0, 8), region, "s3", "aws4_request"]) k = await hmac(k, part);
  return `${url.origin}${path}?${qs}&X-Amz-Signature=${hex(await hmac(k, toSign))}`;
}
