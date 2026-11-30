/** "Buenos días" / "Buenas tardes" / "Buenas noches" según la hora local. */
export function greetingFor(date: Date): string {
  const hour = date.getHours();
  if (hour < 12) return 'Buenos días';
  if (hour < 19) return 'Buenas tardes';
  return 'Buenas noches';
}

/** "Jueves 8 de octubre" (formato del subtítulo de los frames de inicio). */
export function longDayLabel(date: Date): string {
  const text = new Intl.DateTimeFormat('es-MX', { weekday: 'long', day: 'numeric', month: 'long' })
    .format(date)
    .replace(',', '');
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** "Sep - Dic 2026" (nombre del periodo en la API) → "Sep–Dic 2026" (así lo muestra el topbar de Figma). */
export function compactTermName(name: string): string {
  return name.replace(/\s-\s/, '–');
}

/** "Hace 2hrs", "Hace 15 min", "Hace 3 días" (tiempo transcurrido desde un instante RFC 3339). */
export function timeAgo(iso: string, now: Date): string {
  const minutes = Math.max(0, Math.round((now.getTime() - Date.parse(iso)) / 60_000));
  if (minutes < 1) return 'Hace un momento';
  if (minutes < 60) return `Hace ${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `Hace ${hours}hrs`;
  const days = Math.floor(hours / 24);
  return `Hace ${days} ${days === 1 ? 'día' : 'días'}`;
}
