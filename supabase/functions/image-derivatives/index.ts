// image-derivatives: signs R2 requests for the image-optimisation pipeline
// (scripts/images/). Two operations only:
//
//   sign_put  - a presigned PUT for a DERIVATIVE of an existing original. The key is
//               computed here from the original's key, always under "derivatives/",
//               so this function can never overwrite or replace an original.
//   sign_list - a presigned, read-only ListObjectsV2 GET (bucket inventory).
//
// Caller must present the IMAGE_DERIVATIVES_TOKEN secret in x-derivatives-token.
// No database access, no deletes, no arbitrary keys.

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-derivatives-token",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "content-type": "application/json" } });

const EXPIRY_SECONDS = 600;
const VARIANTS = new Set(["w800", "w1600"]);
const TYPES: Record<string, string> = { webp: "image/webp", jpg: "image/jpeg" };
// Originals are server-named: listings/<uuid>.<ext> (uploads) or
// listings/google/<uuid>.<ext> (harvested place photos). Nothing else is accepted.
const SOURCE_RE = /^listings\/(?:google\/)?[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|jpeg|png|webp)$/;
const CACHE_CONTROL = "public, max-age=31536000, immutable";

const enc = new TextEncoder();
const hex = (buf: ArrayBuffer) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
const sha256Hex = async (msg: string) => hex(await crypto.subtle.digest("SHA-256", enc.encode(msg)));
async function hmac(key: ArrayBuffer | Uint8Array, msg: string): Promise<ArrayBuffer> {
  const k = await crypto.subtle.importKey("raw", key, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return crypto.subtle.sign("HMAC", k, enc.encode(msg));
}
const uriEncode = (s: string) =>
  encodeURIComponent(s).replace(/[!*'()]/g, (c) => "%" + c.charCodeAt(0).toString(16).toUpperCase());

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

async function presign(opts: {
  method: "PUT" | "GET";
  key: string | null; // null = bucket-level (list)
  extraQuery?: Record<string, string>;
  headers?: Record<string, string>; // signed headers besides host
}): Promise<string> {
  const accountId = Deno.env.get("R2_ACCOUNT_ID")!;
  const bucket = Deno.env.get("R2_BUCKET_NAME")!;
  const accessKey = Deno.env.get("R2_ACCESS_KEY_ID")!;
  const secretKey = Deno.env.get("R2_SECRET_ACCESS_KEY")!;
  const host = `${accountId}.r2.cloudflarestorage.com`;
  const region = "auto";
  const service = "s3";
  const amzDate = new Date().toISOString().replace(/[:-]|\.\d{3}/g, "");
  const dateStamp = amzDate.slice(0, 8);
  const scope = `${dateStamp}/${region}/${service}/aws4_request`;

  const canonicalUri = "/" + uriEncode(bucket) + (opts.key ? "/" + opts.key.split("/").map(uriEncode).join("/") : "");
  const hdrs: Record<string, string> = { host, ...(opts.headers ?? {}) };
  const names = Object.keys(hdrs).map((h) => h.toLowerCase()).sort();
  const lower: Record<string, string> = {};
  for (const [k, v] of Object.entries(hdrs)) lower[k.toLowerCase()] = v;
  const signedHeaders = names.join(";");
  const canonicalHeaders = names.map((n) => `${n}:${lower[n].trim()}\n`).join("");

  const query: Record<string, string> = {
    ...(opts.extraQuery ?? {}),
    "X-Amz-Algorithm": "AWS4-HMAC-SHA256",
    "X-Amz-Credential": `${accessKey}/${scope}`,
    "X-Amz-Date": amzDate,
    "X-Amz-Expires": String(EXPIRY_SECONDS),
    "X-Amz-SignedHeaders": signedHeaders,
  };
  const cq = Object.keys(query).sort().map((k) => `${uriEncode(k)}=${uriEncode(query[k])}`).join("&");
  const creq = [opts.method, canonicalUri, cq, canonicalHeaders, signedHeaders, "UNSIGNED-PAYLOAD"].join("\n");
  const sts = ["AWS4-HMAC-SHA256", amzDate, scope, await sha256Hex(creq)].join("\n");
  const kDate = await hmac(enc.encode(`AWS4${secretKey}`), dateStamp);
  const kSigning = await hmac(await hmac(await hmac(kDate, region), service), "aws4_request");
  const sig = hex(await hmac(kSigning, sts));
  return `https://${host}${canonicalUri}?${cq}&X-Amz-Signature=${sig}`;
}

export function derivativeKey(sourceKey: string, variant: string, ext: string): string {
  return `derivatives/${variant}/${sourceKey.replace(/\.[a-z]+$/, "")}.${ext}`;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  const expected = Deno.env.get("IMAGE_DERIVATIVES_TOKEN") ?? "";
  const given = req.headers.get("x-derivatives-token") ?? "";
  if (expected.length < 32 || !timingSafeEqual(given, expected)) return json({ error: "forbidden" }, 403);

  try {
    const body = await req.json().catch(() => ({}));
    if (body.op === "sign_put") {
      const items: Array<{ source_key: string; variant: string; ext: string }> = Array.isArray(body.items) ? body.items : [];
      if (!items.length || items.length > 200) return json({ error: "1-200 items" }, 400);
      const out = [];
      for (const it of items) {
        if (!SOURCE_RE.test(it.source_key ?? "") || !VARIANTS.has(it.variant) || !TYPES[it.ext]) {
          return json({ error: `invalid item: ${JSON.stringify(it)}` }, 400);
        }
        const key = derivativeKey(it.source_key, it.variant, it.ext);
        const url = await presign({
          method: "PUT",
          key,
          headers: { "content-type": TYPES[it.ext], "cache-control": CACHE_CONTROL },
        });
        out.push({ ...it, key, url, content_type: TYPES[it.ext], cache_control: CACHE_CONTROL });
      }
      return json({ items: out });
    }
    if (body.op === "sign_list") {
      const q: Record<string, string> = { "list-type": "2", "max-keys": "1000" };
      if (typeof body.prefix === "string") q.prefix = body.prefix;
      if (typeof body.continuation_token === "string" && body.continuation_token) q["continuation-token"] = body.continuation_token;
      return json({ url: await presign({ method: "GET", key: null, extraQuery: q }) });
    }
    return json({ error: "unknown op" }, 400);
  } catch (e) {
    return json({ error: String((e as Error)?.message ?? e) }, 500);
  }
});
