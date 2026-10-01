export const BIO_MAX_CHARS = 160

// Counts characters the way the database's bio_length check does (code
// points), so an emoji such as 👍 counts once, not as two UTF-16 units.
export function bioLength(text: string) {
  return [...text].length
}
