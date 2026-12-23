import {
  FloatingPill,
  PillButton,
  PillMenuContent,
  PillMenuItem,
} from '@gruenerator/shared/components/EditorChrome';
import { cn, DropdownMenu, DropdownMenuTrigger, useIsMobile } from '@gruenerator/ui';
import { type ReactNode } from 'react';
import {
  PiArrowLeft,
  PiCaretLeft,
  PiMagnifyingGlass,
  PiPencilSimple,
  PiPlus,
} from 'react-icons/pi';

import { RobotAvatar } from '../../../../components/common/RobotAvatar';
import SidebarToggle from '../../../../components/layout/SidebarToggle/SidebarToggle';
import { type GroupMember } from '../../hooks/useGroups';
import { PROJECT_GUTTER } from '../ProjectCardHeader';

/** Kräftiges Grün mit weißer Schrift: 7:1, anders als der Marken-Knopf (4,1:1). */
const PRIMARY =
  'inline-flex cursor-pointer items-center whitespace-nowrap rounded-full border-none bg-primary-600 font-[inherit] font-bold text-white hover:bg-primary-600/90';

export interface ProjectPeople {
  members: GroupMember[];
  onlineUserIds: Set<string> | undefined;
  onShow: () => void;
}

export interface ProjectInvite {
  onEmail: () => void;
  /** null: das Projekt hat keinen Einladungslink. */
  onCopyLink: (() => void) | null;
}

interface ProjectHeaderProps {
  name: string;
  /** Name der offenen Ansicht; null auf der Übersicht. */
  viewTitle: string | null;
  onBack: () => void;
  /** null im System-Projekt: dort bleiben Mitgliederinfos verborgen. */
  people: ProjectPeople | null;
  /** Nur im System-Projekt: „Hinzufügen" für Instanz-Admins. */
  onAdd: (() => void) | null;
  /** Aktion der offenen Ansicht, auf dem Handy oben rechts. */
  mobileAction: ReactNode;
  /** Sucht im Austausch; null: es gibt keinen. */
  onSearch: (() => void) | null;
  /** Bearbeitet das Projekt (Admins); auf dem Handy öffnet es der Name. */
  onEdit: (() => void) | null;
}

const SEARCH_LABEL = 'Im Austausch suchen';

/**
 * Kopf der Projektseite: auf dem Desktop schwebende Kapseln wie in den Docs
 * (rechts Menschen und Suche), auf dem Handy eine Zeile. Ein Menü gibt es nicht:
 * Einstellungen stehen im Mitglieder-, Rezepte- und Bearbeiten-Dialog.
 */
export function ProjectHeader(p: ProjectHeaderProps) {
  return useIsMobile() ? <MobileBar {...p} /> : <DesktopBar {...p} />;
}

/** Name des Projekts; wer es bearbeiten darf, öffnet damit „Projekt bearbeiten". */
export function ProjectName({ name, onEdit }: { name: string; onEdit: (() => void) | null }) {
  if (!onEdit) return name;
  return (
    <button
      type="button"
      onClick={onEdit}
      title="Projekt bearbeiten"
      className="group inline-flex min-h-11 max-w-full cursor-pointer items-center gap-2 rounded-[14px] border-none bg-transparent px-3 py-0 font-[inherit] text-[length:inherit] text-inherit hover:bg-background-alt"
    >
      <span className="min-w-0 max-md:truncate">{name}</span>
      <PiPencilSimple
        aria-hidden
        className="size-4 shrink-0 text-muted-foreground group-hover:text-foreground"
      />
      <span className="sr-only">, Projekt bearbeiten</span>
    </button>
  );
}

function DesktopBar({ name, viewTitle, onBack, people, onAdd, onSearch }: ProjectHeaderProps) {
  return (
    <header
      className={cn(
        'pointer-events-none sticky top-0 z-20 grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2.5 py-4 *:pointer-events-auto [.desktop-layout_&]:top-[var(--titlebar-height)]',
        PROJECT_GUTTER
      )}
    >
      {/* Auf der Übersicht steht der Name groß über dem Composer (`ProjectPage`). */}
      {viewTitle ? (
        <>
          <FloatingPill className="max-w-full justify-self-start px-5!">
            <h1 className="m-0 truncate font-['PT_Sans',Arial,sans-serif] text-base font-normal tracking-normal text-foreground">
              {name}
            </h1>
          </FloatingPill>
          <FloatingPill className="px-1.5!">
            <PillButton variant="label" onClick={onBack} aria-label="Zurück zur Übersicht">
              <PiCaretLeft aria-hidden />
              Übersicht
            </PillButton>
          </FloatingPill>
        </>
      ) : (
        <span aria-hidden className="col-span-2" />
      )}
      {(people || onAdd || onSearch) && (
        <FloatingPill className="gap-1.5! justify-self-end">
          {people && people.members.length > 0 && (
            <button
              type="button"
              onClick={people.onShow}
              className="flex h-9 cursor-pointer items-center rounded-full border-none bg-transparent px-1 hover:bg-hover-alt"
            >
              <span className="sr-only">Mitglieder anzeigen ({people.members.length})</span>
              <Avatars people={people} />
            </button>
          )}
          {onAdd && (
            <button
              type="button"
              onClick={onAdd}
              className={cn(PRIMARY, 'h-9 gap-1.5 px-4 text-sm')}
            >
              <PiPlus aria-hidden className="size-4" />
              Hinzufügen
            </button>
          )}
          {onSearch && (
            <PillButton aria-label={SEARCH_LABEL} title={SEARCH_LABEL} onClick={onSearch}>
              <PiMagnifyingGlass aria-hidden />
            </PillButton>
          )}
        </FloatingPill>
      )}
    </header>
  );
}

const MOBILE_ICON =
  'grid size-11 shrink-0 cursor-pointer place-items-center rounded-full border-none bg-transparent p-0 text-foreground active:bg-hover-alt';

function MobileBar({
  name,
  viewTitle,
  onBack,
  onAdd,
  mobileAction,
  onSearch,
  onEdit,
}: ProjectHeaderProps) {
  return (
    <header className="sticky top-0 z-20 flex h-14 items-center gap-1 bg-background px-1.5">
      {viewTitle ? (
        <>
          <button
            type="button"
            onClick={onBack}
            aria-label="Zurück zur Übersicht"
            className={MOBILE_ICON}
          >
            <PiArrowLeft aria-hidden className="size-[22px]" />
          </button>
          <h1 className="m-0 min-w-0 flex-1 truncate text-lg font-semibold">{viewTitle}</h1>
          {mobileAction}
        </>
      ) : (
        <>
          <SidebarToggle variant="ghost" />
          <h1 className="m-0 min-w-0 flex-1 truncate text-center text-lg font-semibold">
            <ProjectName name={name} onEdit={onEdit} />
          </h1>
          {onAdd && (
            <button type="button" onClick={onAdd} aria-label="Hinzufügen" className={MOBILE_ICON}>
              <PiPlus aria-hidden className="size-[22px]" />
            </button>
          )}
          {onSearch ? (
            <button
              type="button"
              onClick={onSearch}
              aria-label={SEARCH_LABEL}
              className={MOBILE_ICON}
            >
              <PiMagnifyingGlass aria-hidden className="size-[22px]" />
            </button>
          ) : (
            // Hält den Namen in der Mitte.
            !onAdd && <span aria-hidden className="size-11" />
          )}
        </>
      )}
    </header>
  );
}

/** „Einladen“: per E-Mail oder als Link; der Knopf dazu kommt als Kind. */
export function InviteMenu({ invite, children }: { invite: ProjectInvite; children: ReactNode }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>{children}</DropdownMenuTrigger>
      <PillMenuContent>
        <PillMenuItem onSelect={invite.onEmail}>Per E-Mail einladen</PillMenuItem>
        {invite.onCopyLink && (
          <PillMenuItem onSelect={invite.onCopyLink}>Einladungslink kopieren</PillMenuItem>
        )}
      </PillMenuContent>
    </DropdownMenu>
  );
}

const AVATARS_SHOWN = 4;

/** Wer im Projekt ist, wer gerade da ist zuerst und mit grünem Punkt. */
function Avatars({ people }: { people: ProjectPeople }) {
  const size = 32;
  const online = (m: GroupMember) => people.onlineUserIds?.has(m.user_id) ?? false;
  const members = [...people.members].sort((a, b) => Number(online(b)) - Number(online(a)));
  const rest = members.length - AVATARS_SHOWN;
  return (
    <span aria-hidden className="flex shrink-0 -space-x-2">
      {members.slice(0, AVATARS_SHOWN).map((m) => (
        <span key={m.user_id} className="relative" style={{ width: size, height: size }}>
          <RobotAvatar
            robotId={m.avatar_robot_id}
            userId={m.user_id}
            displayName={m.display_name || m.first_name}
            sizePx={size}
            className="size-full ring-2 ring-background"
            fallbackClassName="text-xs"
            alt=""
          />
          {online(m) && (
            <span className="absolute right-0 bottom-0 size-2.5 rounded-full bg-primary-500 ring-2 ring-background" />
          )}
        </span>
      ))}
      {rest > 0 && (
        <span
          style={{ width: size, height: size }}
          className="relative grid place-items-center rounded-full bg-secondary-100 text-xs font-bold text-secondary-800 ring-2 ring-background dark:bg-secondary-800 dark:text-secondary-100"
        >
          +{rest}
        </span>
      )}
    </span>
  );
}
