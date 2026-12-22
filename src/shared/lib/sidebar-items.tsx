import {
  BabyIcon,
  BellIcon,
  BookOpenIcon,
  Building2Icon,
  CalendarCheckIcon,
  CalendarDaysIcon,
  CalendarRangeIcon,
  ClipboardCheckIcon,
  ClipboardListIcon,
  CoinsIcon,
  FileImageIcon,
  FileSignatureIcon,
  FileTextIcon,
  GraduationCapIcon,
  HistoryIcon,
  HomeIcon,
  ImageIcon,
  ImageOffIcon,
  LayoutDashboardIcon,
  MessageCircleIcon,
  NotebookPenIcon,
  SoupIcon,
  UsersIcon,
  UserCogIcon,
  UsersRoundIcon,
  UtensilsIcon,
  ReceiptIcon,
  LockIcon,
  ShieldOffIcon,
  ListChecksIcon,
} from 'lucide-react'
import type { ReactNode } from 'react'
import { getTranslations } from 'next-intl/server'

import type { SidebarItem } from '@/shared/components/SidebarNav'

type RoleKey = 'admin' | 'profe' | 'tutor_legal' | 'autorizado'

/**
 * Devuelve los items de sidebar para un rol dado. Incluye los items
 * "Mensajería" y "Recordatorios" en los 4 roles con `trailing` opcionales
 * para sus badges globales (no leídos / pendientes). Los layouts de
 * admin/teacher/family y las rutas `/messages` y `/reminders` consumen este
 * helper para que la sidebar quede idéntica cuando el usuario navega entre
 * módulos.
 *
 * F6-C: tutor_legal/autorizado vuelven a tener la entrada "Recordatorios"
 * (revierte el hotfix #44, que la ocultó). Solo LEEN — el botón de creación se
 * gobierna en la propia página, no aquí.
 *
 * `esResponsable` (PR 3 del modelo de roles): con `rol` admin (Dirección), la admin del centro
 * ve además Centro, Dirección del centro y Auditoría, que son solo suyas; una directora no. Es obligatorio para que
 * ningún layout se lo deje: sin él, la directora vería entradas que la llevan a «prohibido».
 * «Datos bloqueados» es solo de la admin, tampoco del superusuario (`privado.es_titular`, PR-7): a
 * él la BD le contesta 42501, así que no se le enseña la entrada (PR-B1).
 */
export async function buildSidebarItems(
  rol: RoleKey,
  locale: string,
  acceso: { esResponsable: boolean; esSuperusuario: boolean },
  badge?: ReactNode,
  recordatoriosBadge?: ReactNode,
  agendaBadge?: ReactNode,
  pendientesBadge?: ReactNode
): Promise<SidebarItem[]> {
  if (rol === 'admin') {
    const t = await getTranslations('admin.nav')
    return [
      { href: `/${locale}/admin`, label: t('dashboard'), icon: <LayoutDashboardIcon /> },
      ...(acceso.esResponsable
        ? [
            { href: `/${locale}/admin/centro`, label: t('centro'), icon: <Building2Icon /> },
            {
              href: `/${locale}/admin/documentos-centro`,
              label: t('documentos_centro'),
              icon: <FileTextIcon />,
            },
            {
              href: `/${locale}/admin/plantillas-fondo`,
              label: t('plantillas_fondo'),
              icon: <FileImageIcon />,
            },
            { href: `/${locale}/admin/direccion`, label: t('direccion'), icon: <UserCogIcon /> },
          ]
        : []),
      { href: `/${locale}/admin/cursos`, label: t('cursos'), icon: <CalendarDaysIcon /> },
      {
        href: `/${locale}/admin/pasar-de-curso`,
        label: t('pasarDeCurso'),
        icon: <GraduationCapIcon />,
      },
      { href: `/${locale}/admin/admisiones`, label: t('admisiones'), icon: <ClipboardListIcon /> },
      // Altas en proceso (2026-11-04): el embudo entero de la directora, junto a Admisiones.
      { href: `/${locale}/admin/altas`, label: t('altas'), icon: <ListChecksIcon /> },
      {
        href: `/${locale}/admin/pendientes`,
        label: t('pendientes'),
        icon: <ClipboardCheckIcon />,
        trailing: pendientesBadge,
      },
      { href: `/${locale}/admin/aulas`, label: t('aulas'), icon: <BookOpenIcon /> },
      { href: `/${locale}/admin/personal`, label: t('personal'), icon: <UsersIcon /> },
      { href: `/${locale}/admin/calendario`, label: t('calendario'), icon: <CalendarRangeIcon /> },
      {
        href: `/${locale}/citas`,
        label: t('agenda'),
        icon: <CalendarCheckIcon />,
        trailing: agendaBadge,
      },
      { href: `/${locale}/admin/menus`, label: t('menus'), icon: <UtensilsIcon /> },
      // PR-12: el parte de servicios es uno para todo el centro; Dirección también lo rellena.
      { href: `/${locale}/teacher/servicios`, label: t('servicios'), icon: <SoupIcon /> },
      { href: `/${locale}/admin/cuotas`, label: t('cuotas'), icon: <CoinsIcon /> },
      // F-6: el histórico general de recibos, con sus filtros por mes, familia y niño.
      { href: `/${locale}/admin/recibos`, label: t('recibos'), icon: <ReceiptIcon /> },
      {
        href: `/${locale}/admin/autorizaciones`,
        label: t('autorizaciones'),
        icon: <FileSignatureIcon />,
      },
      {
        href: `/${locale}/admin/fotos-revocadas`,
        label: t('fotosRevocadas'),
        icon: <ImageOffIcon />,
      },
      {
        href: `/${locale}/admin/informes`,
        label: t('informes'),
        icon: <ClipboardListIcon />,
      },
      { href: `/${locale}/admin/ninos`, label: t('ninos'), icon: <BabyIcon /> },
      { href: `/${locale}/admin/familias`, label: t('familias'), icon: <UsersRoundIcon /> },
      {
        href: `/${locale}/messages`,
        label: t('mensajeria'),
        icon: <MessageCircleIcon />,
        trailing: badge,
      },
      {
        href: `/${locale}/reminders`,
        label: t('recordatorios'),
        icon: <BellIcon />,
        trailing: recordatoriosBadge,
      },
      ...(acceso.esResponsable
        ? [
            { href: `/${locale}/admin/olvido`, label: t('olvido'), icon: <ShieldOffIcon /> },
            ...(acceso.esSuperusuario
              ? []
              : [
                  {
                    href: `/${locale}/admin/datos-bloqueados`,
                    label: t('datos_bloqueados'),
                    icon: <LockIcon />,
                  },
                ]),
            { href: `/${locale}/admin/audit`, label: t('audit'), icon: <HistoryIcon /> },
          ]
        : []),
    ]
  }

  if (rol === 'profe') {
    const t = await getTranslations('teacher.nav')
    return [
      { href: `/${locale}/teacher`, label: t('dashboard'), icon: <LayoutDashboardIcon /> },
      // La profesora ve su centro (2026-12-16): cuatro entradas que antes no estaban en el menú. La agenda
      // diaria (con una sola aula lleva directa a ella) y el menú de comida del día, arriba porque son del día
      // a día; la estructura del centro y las familias de sus aulas, junto a Citas.
      {
        href: `/${locale}/teacher/agenda-diaria`,
        label: t('agenda_diaria'),
        icon: <NotebookPenIcon />,
      },
      { href: `/${locale}/teacher/menu`, label: t('menu'), icon: <UtensilsIcon /> },
      {
        href: `/${locale}/teacher/calendario`,
        label: t('calendario'),
        icon: <CalendarRangeIcon />,
      },
      {
        href: `/${locale}/citas`,
        label: t('agenda'),
        icon: <CalendarCheckIcon />,
        trailing: agendaBadge,
      },
      { href: `/${locale}/teacher/centro`, label: t('centro'), icon: <Building2Icon /> },
      { href: `/${locale}/teacher/familias`, label: t('familias'), icon: <UsersRoundIcon /> },
      // Autorizaciones de la profe bajo SU layout (chrome de teacher). Recogidas y
      // medicación de su aula + registrar/confirmar administración. No es la ruta
      // admin (el layout admin redirige a no-admin → ese era el bloqueo histórico).
      {
        href: `/${locale}/teacher/autorizaciones`,
        label: t('autorizaciones'),
        icon: <FileSignatureIcon />,
      },
      {
        href: `/${locale}/teacher/servicios`,
        label: t('servicios'),
        icon: <SoupIcon />,
      },
      {
        href: `/${locale}/teacher/informes`,
        label: t('informes'),
        icon: <ClipboardListIcon />,
      },
      {
        href: `/${locale}/messages`,
        label: t('mensajeria'),
        icon: <MessageCircleIcon />,
        trailing: badge,
      },
      {
        href: `/${locale}/reminders`,
        label: t('recordatorios'),
        icon: <BellIcon />,
        trailing: recordatoriosBadge,
      },
    ]
  }

  // tutor_legal y autorizado comparten layout familia. F6-C: vuelven a ver
  // "Recordatorios" (solo lectura — reciben broadcasts del centro/aula/familia).
  const t = await getTranslations('family.nav')
  return [
    { href: `/${locale}/family`, label: t('dashboard'), icon: <HomeIcon /> },
    { href: `/${locale}/family/calendario`, label: t('calendario'), icon: <CalendarRangeIcon /> },
    {
      href: `/${locale}/family/autorizaciones`,
      label: t('autorizaciones'),
      icon: <FileSignatureIcon />,
    },
    {
      href: `/${locale}/family/informes`,
      label: t('informes'),
      icon: <ClipboardListIcon />,
    },
    { href: `/${locale}/family/recibos`, label: t('recibos'), icon: <CoinsIcon /> },
    { href: `/${locale}/family/fotos`, label: t('fotos'), icon: <ImageIcon /> },
    {
      href: `/${locale}/citas`,
      label: t('agenda'),
      icon: <CalendarCheckIcon />,
      trailing: agendaBadge,
    },
    {
      href: `/${locale}/messages`,
      label: t('mensajeria'),
      icon: <MessageCircleIcon />,
      trailing: badge,
    },
    {
      href: `/${locale}/reminders`,
      label: t('recordatorios'),
      icon: <BellIcon />,
      trailing: recordatoriosBadge,
    },
  ]
}
