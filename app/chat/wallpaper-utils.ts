// Wallpaper values are stored as one of three string shapes:
//   "solid:#RRGGBB"
//   "preset:art-01" ... "preset:nature-09"
//   "custom:<path inside the wallpapers storage bucket>"

export const DEFAULT_BRIGHTNESS = 70
export const MIN_BRIGHTNESS = 20
export const MAX_BRIGHTNESS = 140

function names(prefix: string, count: number) {
  return Array.from({ length: count }, (_, i) => `${prefix}-${String(i + 1).padStart(2, '0')}`)
}

export const PRESETS = {
  art: names('art', 8),
  city: names('city', 7),
  nature: names('nature', 9),
}

const ALL_PRESETS = new Set([...PRESETS.art, ...PRESETS.city, ...PRESETS.nature])

export type ParsedWallpaper =
  | { type: 'solid', color: string }
  | { type: 'preset', name: string }
  | { type: 'custom', path: string }

export function parseWallpaper(value: string | null | undefined): ParsedWallpaper | null {
  if (!value) return null
  if (/^solid:#[0-9a-fA-F]{6}$/.test(value)) return { type: 'solid', color: value.slice(6) }
  if (value.startsWith('preset:') && ALL_PRESETS.has(value.slice(7))) return { type: 'preset', name: value.slice(7) }
  if (value.startsWith('custom:') && value.length > 7) return { type: 'custom', path: value.slice(7) }
  return null
}

export function clampBrightness(n: number) {
  return Math.min(MAX_BRIGHTNESS, Math.max(MIN_BRIGHTNESS, Math.round(n)))
}

export interface WallpaperSetting {
  wallpaper: string | null
  wallpaper_brightness: number | null
}

// The one place the fallback lives. A chat's own setting (its
// conversation_members row) wins; null there means "inherit the profile
// default"; with neither, there is no wallpaper and the plain background shows.
export function resolveWallpaper(member: WallpaperSetting | null | undefined, profile: WallpaperSetting | null | undefined) {
  return {
    value: member?.wallpaper ?? profile?.wallpaper ?? null,
    brightness: member?.wallpaper_brightness ?? profile?.wallpaper_brightness ?? DEFAULT_BRIGHTNESS,
  }
}
