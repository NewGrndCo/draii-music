export const inputStyle = 'bg-white/5 border-white/15 text-white [color-scheme:dark]';
export const actionStyle = 'admin-gradient-bg text-white hover:opacity-90';
export const outlineStyle = 'bg-transparent border-white/20 text-white hover:bg-white/10 hover:text-white';

export function webUrl(value: string | null | undefined): string | null {
  const trimmed = value?.trim();
  if (!trimmed) return null;
  try {
    const url = new URL(trimmed);
    return ['http:', 'https:'].includes(url.protocol) && !url.username && !url.password ? trimmed : null;
  } catch {
    return null;
  }
}

export function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : 'Please try again.';
}
