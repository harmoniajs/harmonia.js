function decodeHex(value: string, size: number) {
  if (value.length !== size * 2 || /[^0-9a-f]/i.test(value)) return;
  const bytes = new Uint8Array(size);
  for (let i = 0; i < size; i++) bytes[i] = parseInt(value.slice(i * 2, i * 2 + 2), 16);
  return bytes;
}

export async function verifyRequest(request: Request, publicKey: string) {
  const timestamp = request.headers.get("x-signature-timestamp") ?? "";
  const signature = decodeHex(request.headers.get("x-signature-ed25519") ?? "", 64);
  if (
    !signature ||
    !/^\d+$/.test(timestamp) ||
    Math.abs(Date.now() / 1000 - Number(timestamp)) > 300
  )
    return;

  const bytes = decodeHex(publicKey, 32);
  if (!bytes) throw new Error("Expected a 32-byte Discord public key in hex");
  const key = await crypto.subtle.importKey("raw", bytes, "Ed25519", false, ["verify"]);
  const body = new Uint8Array(await request.arrayBuffer());
  const prefix = new TextEncoder().encode(timestamp);
  const signed = new Uint8Array(prefix.length + body.length);
  signed.set(prefix);
  signed.set(body, prefix.length);
  if (await crypto.subtle.verify("Ed25519", key, signature, signed)) return body;
}
