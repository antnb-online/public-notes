/** Góc nghiêng −3..3° suy từ id (FNV-1a) → mỗi note luôn nghiêng như nhau. */
export function tiltFor(id: string) {
  let hash = 0x811c9dc5;
  for (let i = 0; i < id.length; i++) hash = Math.imul(hash ^ id.charCodeAt(i), 0x01000193);
  return ((hash >>> 0) % 601) / 100 - 3;
}
