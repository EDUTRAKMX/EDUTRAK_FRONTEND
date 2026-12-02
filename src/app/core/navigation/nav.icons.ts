import { LucideBellRing, LucideBookOpen, LucideCalendarClock, LucideCalendarDays, LucideCalendarRange, LucideCalendars, LucideChartColumn, LucideChartNoAxesCombined, LucideClipboardCheck, LucideClipboardList, LucideFileText, LucideGraduationCap, LucideHouse, LucideShieldCheck, LucideSpotlight, LucideTriangleAlert, LucideUserRoundCheck, LucideUserRoundGroup, LucideUsers, LucideIconInput } from '../../shared/icons/lucide-icons';
import { NavIconKey } from './nav.config';

/**
 * Iconos de la navegación, separados de `nav.config.ts` a propósito: la configuración (rutas y etiquetas) la necesita el bundle inicial,
 * pero los iconos solo el shell (carga diferida). Importar este archivo desde código eager reintroduciría ~100 kB al bundle inicial.
 */
export const NAV_ICONS: Readonly<Record<NavIconKey, LucideIconInput>> = {
  BellRing: LucideBellRing,
  BookOpen: LucideBookOpen,
  CalendarClock: LucideCalendarClock,
  CalendarDays: LucideCalendarDays,
  CalendarRange: LucideCalendarRange,
  Calendars: LucideCalendars,
  ChartColumn: LucideChartColumn,
  ChartNoAxesCombined: LucideChartNoAxesCombined,
  ClipboardCheck: LucideClipboardCheck,
  ClipboardList: LucideClipboardList,
  FileText: LucideFileText,
  GraduationCap: LucideGraduationCap,
  House: LucideHouse,
  ShieldCheck: LucideShieldCheck,
  Spotlight: LucideSpotlight,
  TriangleAlert: LucideTriangleAlert,
  UserRoundCheck: LucideUserRoundCheck,
  UserRoundGroup: LucideUserRoundGroup,
  Users: LucideUsers,
};
