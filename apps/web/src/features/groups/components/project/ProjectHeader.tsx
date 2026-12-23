import {
  FloatingPill,
  PillButton,
  PillMenuContent,
  PillMenuItem,
  PillMenuSeparator,
} from '@gruenerator/shared/components/EditorChrome';
import {
  cn,
  DropdownMenu,
  DropdownMenuTrigger,
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle,
  useIsMobile,
} from '@gruenerator/ui';
import { type ReactNode, useRef, useState } from 'react';
import { type IconType } from 'react-icons';
import {
  HiDotsVertical,
  HiOutlinePhotograph,
  HiOutlineTrash,
  HiOutlineUserAdd,
  HiPencil,
} from 'react-icons/hi';
import { PiArrowLeft, PiCaretLeft, PiGear, PiMagnifyingGlass, PiPlus } from 'react-icons/pi';

import { RobotAvatar } from '../../../../components/common/RobotAvatar';
import SidebarToggle from '../../../../components/layout/SidebarToggle/SidebarToggle';
import { resolveApiAssetUrl } from '../../../../utils/platform';
import { getGroupInitials, type GroupMember } from '../../hooks/useGroups';
import { PROJECT_GUTTER } from '../ProjectCardHeader';

import { useProject } from './ProjectContext';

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
  description: string;
  hasAvatar: boolean;
  /** Name der offenen Ansicht; null auf der Übersicht. */
  viewTitle: string | null;
  onBack: () => void;
  avatar: {
    onUpload: ((file: File) => void) | undefined;
    onDelete: (() => void) | undefined;
    isUploading: boolean;
  };
  /** null im System-Projekt: dort bleiben Mitgliederinfos verborgen. */
  people: ProjectPeople | null;
  /** null: die Person darf niemanden einladen. */
  invite: ProjectInvite | null;
  /** Nur im System-Projekt: „Hinzufügen" für Instanz-Admins. */
  onAdd: (() => void) | null;
  /** Aktion der offenen Ansicht, auf dem Handy oben rechts statt der drei Punkte. */
  mobileAction: ReactNode;
  /** Einträge im ⋮-Menü; null blendet den Eintrag aus. */
  menu: {
    onSearchAustausch: (() => void) | null;
    onEdit: (() => void) | null;
    onSettings: (() => void) | null;
  };
}

interface MenuEntry {
  icon: IconType;
  label: string;
  onSelect: () => void;
}

/**
 * Kopf der Projektseite: auf dem Desktop zwei schwebende Kapseln wie in den Docs
 * (links das Projekt, rechts Menschen und Menü), auf dem Handy eine Zeile.
 */
export function ProjectHeader(p: ProjectHeaderProps) {
  const { groupId, isAdmin } = useProject();
  const isMobile = useIsMobile();
  const avatarInputRef = useRef<HTMLInputElement>(null);
  // Neuer Zeitstempel nach dem Hochladen: sonst zeigt der Browser das alte Bild aus dem Cache.
  const [avatarTimestamp, setAvatarTimestamp] = useState(() => Date.now());
  const canEditAvatar = isAdmin && !!p.avatar.onUpload && !p.avatar.isUploading;

  const image = (
    <span
      className={cn(
        'grid size-full place-items-center overflow-hidden rounded-full bg-primary-100 font-bold text-primary-700 dark:bg-primary-900 dark:text-primary-100',
        p.avatar.isUploading && 'animate-pulse'
      )}
    >
      {p.hasAvatar ? (
        <img
          src={resolveApiAssetUrl(`/api/auth/groups/${groupId}/avatar?t=${avatarTimestamp}`)}
          alt=""
          className="size-full object-cover"
        />
      ) : (
        <span aria-hidden>{getGroupInitials(p.name)}</span>
      )}
    </span>
  );

  // Eine Liste je Gruppe; dazwischen steht ein Trenner.
  const groups: MenuEntry[][] = [
    p.menu.onSearchAustausch
      ? [
          {
            icon: PiMagnifyingGlass,
            label: 'Im Austausch suchen',
            onSelect: p.menu.onSearchAustausch,
          },
        ]
      : [],
    [
      ...(p.menu.onEdit ? [{ icon: HiPencil, label: 'Bearbeiten', onSelect: p.menu.onEdit }] : []),
      ...(canEditAvatar
        ? [
            {
              icon: HiOutlinePhotograph,
              label: 'Bild ändern',
              onSelect: () => avatarInputRef.current?.click(),
            },
          ]
        : []),
      ...(canEditAvatar && p.hasAvatar && p.avatar.onDelete
        ? [{ icon: HiOutlineTrash, label: 'Bild entfernen', onSelect: p.avatar.onDelete }]
        : []),
    ],
    p.menu.onSettings
      ? [{ icon: PiGear, label: 'Einstellungen', onSelect: p.menu.onSettings }]
      : [],
  ].filter((g) => g.length > 0);

  return (
    <>
      <input
        ref={avatarInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/gif"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file && p.avatar.onUpload) {
            p.avatar.onUpload(file);
            setAvatarTimestamp(Date.now());
          }
          e.target.value = '';
        }}
      />
      {isMobile ? (
        <MobileBar {...p} image={image} groups={groups} />
      ) : (
        <DesktopBar {...p} image={image} groups={groups} />
      )}
    </>
  );
}

type BarProps = ProjectHeaderProps & { image: ReactNode; groups: MenuEntry[][] };

function DesktopBar({
  name,
  description,
  viewTitle,
  onBack,
  people,
  invite,
  onAdd,
  image,
  groups,
}: BarProps) {
  return (
    <header
      className={cn(
        'pointer-events-none sticky top-0 z-20 grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2.5 py-4 *:pointer-events-auto [.desktop-layout_&]:top-[var(--titlebar-height)]',
        PROJECT_GUTTER
      )}
    >
      <FloatingPill className="max-w-full justify-self-start py-0! pr-5! pl-[7px]!">
        <span className="size-[34px] shrink-0 text-sm">{image}</span>
        <span className="ml-2 flex min-w-0 flex-col leading-tight">
          <h1 className="m-0 truncate font-['PT_Sans',Arial,sans-serif] text-base font-bold tracking-normal text-foreground">
            {name}
          </h1>
          {description && (
            <span className="truncate text-[13px] text-muted-foreground" title={description}>
              {description}
            </span>
          )}
        </span>
      </FloatingPill>
      {viewTitle ? (
        <FloatingPill className="px-1.5!">
          <PillButton variant="label" onClick={onBack} aria-label="Zurück zur Übersicht">
            <PiCaretLeft aria-hidden />
            Übersicht
          </PillButton>
        </FloatingPill>
      ) : (
        <span aria-hidden />
      )}
      {(people || invite || onAdd || groups.length > 0) && (
        <FloatingPill className="gap-1.5! justify-self-end">
          {people && people.members.length > 0 && (
            <button
              type="button"
              onClick={people.onShow}
              className="flex h-9 cursor-pointer items-center rounded-full border-none bg-transparent px-1 hover:bg-hover-alt"
            >
              <span className="sr-only">Mitglieder anzeigen ({people.members.length})</span>
              <Avatars people={people} size={32} />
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
          {invite && (
            <InviteMenu invite={invite}>
              <button type="button" className={cn(PRIMARY, 'h-9 px-4 text-sm')}>
                Einladen
              </button>
            </InviteMenu>
          )}
          {groups.length > 0 && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <PillButton aria-label="Projektoptionen">
                  <HiDotsVertical aria-hidden />
                </PillButton>
              </DropdownMenuTrigger>
              <PillMenuContent>
                {groups.map((entries, i) => (
                  <div key={entries[0]?.label} className="contents">
                    {i > 0 && <PillMenuSeparator />}
                    {entries.map(({ icon: Icon, label, onSelect }) => (
                      <PillMenuItem key={label} onSelect={onSelect}>
                        <Icon aria-hidden className="size-4" />
                        {label}
                      </PillMenuItem>
                    ))}
                  </div>
                ))}
              </PillMenuContent>
            </DropdownMenu>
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
  description,
  viewTitle,
  onBack,
  onAdd,
  mobileAction,
  image,
  groups,
}: BarProps) {
  const [menuOpen, setMenuOpen] = useState(false);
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
          <h1 className="m-0 min-w-0 flex-1 truncate text-center text-lg font-semibold">{name}</h1>
          {onAdd && (
            <button type="button" onClick={onAdd} aria-label="Hinzufügen" className={MOBILE_ICON}>
              <PiPlus aria-hidden className="size-[22px]" />
            </button>
          )}
          {groups.length > 0 ? (
            <button
              type="button"
              onClick={() => setMenuOpen(true)}
              aria-label="Projektoptionen"
              aria-haspopup="dialog"
              className={MOBILE_ICON}
            >
              <HiDotsVertical aria-hidden className="size-5" />
            </button>
          ) : (
            // Hält den Namen in der Mitte.
            !onAdd && <span aria-hidden className="size-11" />
          )}
        </>
      )}
      <Sheet open={menuOpen} onOpenChange={setMenuOpen}>
        <SheetContent
          side="bottom"
          showCloseButton={false}
          className="max-h-[85dvh] gap-0 overflow-y-auto rounded-t-[24px] px-5 pt-2.5 pb-[max(1.5rem,env(safe-area-inset-bottom))]"
        >
          <div aria-hidden className="mx-auto mb-4 h-1 w-9 shrink-0 rounded-full bg-grey-300" />
          <div className="mb-3 flex items-center gap-3 border-b border-grey-200 pb-4 dark:border-grey-700">
            <span className="size-11 shrink-0">{image}</span>
            <span className="flex min-w-0 flex-col">
              <SheetTitle className="m-0 font-['PT_Sans',Arial,sans-serif] text-base font-bold tracking-normal">
                {name}
              </SheetTitle>
              <SheetDescription className={description ? 'm-0 text-sm' : 'sr-only'}>
                {description || 'Projektoptionen'}
              </SheetDescription>
            </span>
          </div>
          {groups.flat().map(({ icon: Icon, label, onSelect }) => (
            <button
              key={label}
              type="button"
              onClick={() => {
                setMenuOpen(false);
                onSelect();
              }}
              className="flex min-h-[52px] w-full cursor-pointer items-center gap-4 border-none bg-transparent p-0 text-left font-[inherit] text-[17px] text-foreground"
            >
              <Icon aria-hidden className="size-[22px] shrink-0" />
              {label}
            </button>
          ))}
        </SheetContent>
      </Sheet>
    </header>
  );
}

/** Mitglieder und „Einladen" als eigene Zeile oben auf der Handy-Übersicht. */
export function ProjectPeopleRow({
  people,
  invite,
}: {
  people: ProjectPeople;
  invite: ProjectInvite | null;
}) {
  const count = people.members.length;
  return (
    <div className="flex items-center gap-3 px-4">
      <button
        type="button"
        onClick={people.onShow}
        className="flex min-h-12 min-w-0 flex-1 cursor-pointer items-center gap-2.5 border-none bg-transparent p-0 text-left font-[inherit] text-base text-foreground"
      >
        <Avatars people={people} size={36} />
        <span className="truncate">{count === 1 ? '1 Mitglied' : `${count} Mitglieder`}</span>
      </button>
      {invite && (
        <InviteMenu invite={invite}>
          <button type="button" className={cn(PRIMARY, 'h-12 gap-2.5 pr-5 pl-4 text-[17px]')}>
            <HiOutlineUserAdd aria-hidden className="size-5" />
            Einladen
          </button>
        </InviteMenu>
      )}
    </div>
  );
}

function InviteMenu({ invite, children }: { invite: ProjectInvite; children: ReactNode }) {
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
function Avatars({ people, size }: { people: ProjectPeople; size: number }) {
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
