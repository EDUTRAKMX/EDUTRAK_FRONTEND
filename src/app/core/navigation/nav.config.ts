import { UiRole } from '../auth/role.model';

/** Iconos Lucide de la navegación (ver `nav.icons.ts`). */
export type NavIconKey = 'BellRing' | 'BookOpen' | 'CalendarClock' | 'CalendarDays' | 'CalendarRange' | 'Calendars' | 'ChartColumn' | 'ChartNoAxesCombined' | 'ClipboardCheck' | 'ClipboardList' | 'FileText' | 'GraduationCap' | 'House' | 'ShieldCheck' | 'Spotlight' | 'TriangleAlert' | 'UserRoundCheck' | 'UserRoundGroup' | 'Users';

export interface NavEntry {
  /** Segmento relativo a `basePath` (p. ej. `horario`). */
  readonly path: string;
  readonly label: string;
  /** Clave del icono (se resuelve en `nav.icons.ts`, que solo carga el shell: así los iconos no entran en el bundle inicial). */
  readonly icon: NavIconKey;
  /** Destino del menú SIN pantalla (no hay diseño en Figma ni contrato completo): se señala como «Pronto» y su ruta muestra un aviso honesto. */
  readonly pending?: boolean;
}

export interface NavGroup {
  readonly title: string;
  readonly items: readonly NavEntry[];
}

export interface RoleNavigation {
  readonly role: UiRole;
  readonly basePath: string;
  /** Título de la identidad del rol en el menú móvil (Figma: "Estudiante", "Profesores"…). */
  readonly mobileRoleTitle: string;
  /** Ancho del panel del menú móvil en Figma (312 en Alumno/Tutor, 352 en Profesor/Director). */
  readonly mobileMenuWidth: 312 | 352;
  /** Sidebar de escritorio: grupos con título. */
  readonly desktop: readonly NavGroup[];
  /** Menú móvil: lista plana. Sus etiquetas e iconos difieren de los de escritorio en Figma. */
  readonly mobile: readonly NavEntry[];
}

/*
 * Fuente: Figma.
 *  - Sidebars escritorio: Alumno 134:5466, Profesor 127:830, Director 66:4, Tutor (captura 161:2153).
 *  - Menús móviles: Alumno 225:5196, Profesor 225:4739, Director 225:4956, Tutor 225:5381.
 * Iconos del sidebar de escritorio del Tutor verificados en Figma vía Chrome (nodo 161:2154):
 * user-round-group, spotlight, triangle-alert, chart-column.
 */
const home = (label = 'Inicio'): NavEntry => ({ path: 'inicio', label, icon: 'House' });

const BASE_NAVIGATION: Readonly<Record<UiRole, RoleNavigation>> = {
  alumno: {
    role: 'alumno',
    basePath: '/alumno',
    mobileRoleTitle: 'Estudiante',
    mobileMenuWidth: 312,
    desktop: [
      { title: 'General', items: [
        home(),
        { path: 'horario', label: 'Horario', icon: 'CalendarClock' },
        { path: 'calificaciones', label: 'Calificaciones', icon: 'ClipboardList' },
        { path: 'asistencia', label: 'Asistencia', icon: 'UserRoundCheck' },
      ] },
      { title: 'Seguimiento', items: [
        { path: 'justificantes', label: 'Justificantes', icon: 'FileText' },
      ] },
    ],
    mobile: [
      home(),
      { path: 'horario', label: 'Horario', icon: 'CalendarDays' },
      { path: 'calificaciones', label: 'Mis calificaciones', icon: 'GraduationCap' },
      { path: 'justificantes', label: 'Mis justificaciones', icon: 'FileText' },
      { path: 'asistencia', label: 'Mi asistencia', icon: 'UserRoundCheck' },
    ],
  },
  profesor: {
    role: 'profesor',
    basePath: '/profesor',
    mobileRoleTitle: 'Profesores',
    mobileMenuWidth: 352,
    desktop: [
      { title: 'General', items: [home()] },
      { title: 'Docencia', items: [
        { path: 'grupos', label: 'Mis grupos', icon: 'UserRoundGroup' },
        { path: 'asistencia', label: 'Asistencia', icon: 'UserRoundCheck' },
        { path: 'horario', label: 'Horario', icon: 'CalendarClock' },
        { path: 'calificaciones', label: 'Calificaciones', icon: 'ClipboardList' },
      ] },
      { title: 'Seguimiento', items: [
        { path: 'justificantes', label: 'Justificantes', icon: 'FileText' },
      ] },
    ],
    mobile: [
      home(),
      { path: 'grupos', label: 'Mis grupos y materias', icon: 'BookOpen' },
      { path: 'horario', label: 'Horario', icon: 'CalendarDays' },
      { path: 'calificaciones', label: 'Calificaciones', icon: 'GraduationCap' },
      { path: 'asistencia', label: 'Asistencia', icon: 'UserRoundCheck' },
      { path: 'justificantes', label: 'Solicitud de justificantes', icon: 'FileText' },
    ],
  },
  tutor: {
    role: 'tutor',
    basePath: '/tutor',
    mobileRoleTitle: 'Tutor',
    mobileMenuWidth: 312,
    desktop: [
      { title: 'General', items: [
        home(),
        { path: 'alumnos', label: 'Mis alumnos', icon: 'UserRoundGroup' },
      ] },
      { title: 'Seguimiento', items: [
        { path: 'justificantes', label: 'Justificantes', icon: 'FileText' },
        { path: 'seguimientos', label: 'Seguimientos', icon: 'Spotlight' },
        { path: 'alertas', label: 'Alertas', icon: 'TriangleAlert' },
        { path: 'estadisticas', label: 'Estadísticas', icon: 'ChartColumn' },
      ] },
    ],
    mobile: [
      home(),
      { path: 'alumnos', label: 'Mis alumnos', icon: 'Users' },
      { path: 'seguimientos', label: 'Seguimientos', icon: 'ClipboardList' },
      { path: 'alertas', label: 'Alertas', icon: 'TriangleAlert' },
      { path: 'estadisticas', label: 'Estadísticas', icon: 'ChartColumn' },
      { path: 'justificantes', label: 'Solicitud de justificantes', icon: 'FileText' },
    ],
  },
  director: {
    role: 'director',
    basePath: '/director',
    mobileRoleTitle: 'Dirección / Académico',
    mobileMenuWidth: 352,
    desktop: [
      { title: 'General', items: [home()] },
      { title: 'Gestión académica', items: [
        { path: 'periodos', label: 'Periodos académicos', icon: 'Calendars' },
        { path: 'grupos', label: 'Grupos', icon: 'UserRoundGroup' },
        { path: 'asignaciones-tutores', label: 'Asignaciones de tutores', icon: 'ClipboardList' },
        { path: 'horarios', label: 'Horarios', icon: 'CalendarClock' },
      ] },
      { title: 'Seguimiento', items: [
        { path: 'analytics', label: 'Analytics', icon: 'ChartNoAxesCombined' },
        { path: 'alertas', label: 'Alertas', icon: 'BellRing' },
      ] },
      { title: 'Administración', items: [
        { path: 'auditoria', label: 'Auditoría', icon: 'ClipboardCheck', pending: true },
      ] },
    ],
    mobile: [
      home(),
      { path: 'periodos', label: 'Periodos académicos', icon: 'CalendarRange' },
      { path: 'grupos', label: 'Grupos', icon: 'Users' },
      { path: 'horarios', label: 'Horarios', icon: 'CalendarDays' },
    ],
  },
};

/** Entrada común a todos los roles: MFA, dispositivos y datos de recuperación de la propia cuenta. */
export const SECURITY_NAV_ENTRY: NavEntry = { path: 'seguridad', label: 'Seguridad', icon: 'ShieldCheck' };

/** Navegación final: la de cada rol más «Seguridad» (grupo «Cuenta» en escritorio, última opción en el menú móvil). */
export const ROLE_NAVIGATION: Readonly<Record<UiRole, RoleNavigation>> = Object.fromEntries(
  (Object.keys(BASE_NAVIGATION) as UiRole[]).map((role) => {
    const nav = BASE_NAVIGATION[role];
    return [role, { ...nav, desktop: [...nav.desktop, { title: 'Cuenta', items: [SECURITY_NAV_ENTRY] }], mobile: [...nav.mobile, SECURITY_NAV_ENTRY] }];
  }),
) as unknown as Record<UiRole, RoleNavigation>;

/** Todas las rutas hijas de un rol (unión de escritorio y móvil), sin duplicados. */
export function navPathsFor(role: UiRole): readonly NavEntry[] {
  const nav = ROLE_NAVIGATION[role];
  const all = [...nav.desktop.flatMap((g) => g.items), ...nav.mobile];
  return all.filter((entry, i) => all.findIndex((e) => e.path === entry.path) === i);
}
