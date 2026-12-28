// randomUUID isn't available on every LAN tablet.
export function intakeRequestId() {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 15) | 64;
  bytes[8] = (bytes[8] & 63) | 128;
  return Array.from(bytes, (byte, i) => ([4,6,8,10].includes(i) ? '-' : '') + byte.toString(16).padStart(2, '0')).join('');
}
