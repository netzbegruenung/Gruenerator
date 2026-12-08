import { type GroupEmailNotifications } from '@gruenerator/contracts';
import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  Popover,
  PopoverAnchor,
  PopoverContent,
} from '@gruenerator/ui';
import { type ComponentProps, type ReactNode, useRef, useState } from 'react';
import {
  HiCheck,
  HiDotsVertical,
  HiOutlineLink,
  HiOutlineMail,
  HiOutlinePhotograph,
  HiOutlineTrash,
  HiOutlineUserGroup,
  HiPencil,
  HiX,
} from 'react-icons/hi';
import { PiGear, PiMagnifyingGlass, PiPlus } from 'react-icons/pi';

import { RobotAvatar } from '../../../../components/common/RobotAvatar';
import { resolveApiAssetUrl } from '../../../../utils/platform';
import { getGroupInitials, type GroupMember } from '../../hooks/useGroups';
import { ProjectAddMenu } from '../ProjectAddMenu';
import { ProjectEmailMenu } from '../ProjectEmailMenu';

import { useProject } from './ProjectContext';

export interface ProjectHeaderEditing {
  active: boolean;
  name: string;
  setName: (name: string) => void;
  description: string;
  setDescription: (description: string) => void;
  isSaving: boolean;
  onSave: () => void;
  onCancel: () => void;
}

interface ProjectHeaderProps {
  name: string | undefined;
  description: string | undefined;
  hasAvatar: boolean;
  editing: ProjectHeaderEditing;
  avatar: {
    onUpload: ((file: File) => void) | undefined;
    onDelete: (() => void) | undefined;
    isUploading: boolean;
  };
  /** Wer gerade online ist (Team-Projekte); leer blendet die Reihe aus. */
  onlineMembers: GroupMember[];
  /** „Hinzufügen" mit Popover „Vorhandenes hinzufügen"; null: hier darf man nichts teilen. */
  add: {
    menuProps: Omit<ComponentProps<typeof ProjectAddMenu>, 'onPickExisting' | 'compact'>;
    open: boolean;
    onOpen: () => void;
    onClose: () => void;
    content: ReactNode;
  } | null;
  /** E-Mail-Glocke; null, solange niemand sonst im Projekt ist. */
  emailLevel: GroupEmailNotifications | null | undefined;
  showEmailMenu: boolean;
  /** Einträge im ⋮-Menü; null blendet den Eintrag aus. */
  menu: {
    onSearchAustausch: (() => void) | null;
    onMembers: (() => void) | null;
    memberCount: number;
    onInvite: (() => void) | null;
    onCopyLink: (() => void) | null;
    joinLinkCopied: boolean;
    onEdit: (() => void) | null;
    onSettings: (() => void) | null;
  };
}

/** Kopf der Projektseite: Bild, Name, Beschreibung und die Projekt-Aktionen. */
export function ProjectHeader({
  name,
  description,
  hasAvatar,
  editing,
  avatar,
  onlineMembers,
  add,
  emailLevel,
  showEmailMenu,
  menu,
}: ProjectHeaderProps) {
  const { groupId, isAdmin, isSystem, onSuccessMessage, onErrorMessage } = useProject();
  const avatarInputRef = useRef<HTMLInputElement>(null);
  // Neuer Zeitstempel nach dem Hochladen: sonst zeigt der Browser das alte Bild aus dem Cache.
  const [avatarTimestamp, setAvatarTimestamp] = useState(Date.now());
  const pickAvatar = () => avatarInputRef.current?.click();
  const canEditAvatar = isAdmin && !!avatar.onUpload;
  const hasMenu =
    !!menu.onSearchAustausch ||
    !!menu.onMembers ||
    !!menu.onInvite ||
    !!menu.onEdit ||
    !!menu.onSettings;
  const onlineCount = onlineMembers.length;

  return (
    <div className="mb-lg flex flex-wrap items-center justify-between gap-md">
      <div className="flex min-w-0 flex-1 items-center gap-md">
        <div className="relative group/avatar shrink-0">
          {hasAvatar ? (
            <img
              src={resolveApiAssetUrl(`/api/auth/groups/${groupId}/avatar?t=${avatarTimestamp}`)}
              alt={name || 'Projekt'}
              className="size-16 max-sm:size-12 rounded-full object-cover ring-2 ring-grey-200 dark:ring-grey-700"
            />
          ) : (
            <div className="size-16 max-sm:size-12 rounded-full bg-primary-100 dark:bg-primary-900/30 ring-2 ring-grey-200 dark:ring-grey-700 flex items-center justify-center">
              <span className="text-xl font-bold text-primary-600 dark:text-primary-400">
                {getGroupInitials(name)}
              </span>
            </div>
          )}
          {canEditAvatar && (
            <button
              type="button"
              className="absolute inset-0 flex items-center justify-center rounded-full bg-black/0 group-hover/avatar:bg-black/40 group-focus-within/avatar:bg-black/40 transition-colors cursor-pointer border-none"
              onClick={pickAvatar}
              disabled={avatar.isUploading}
              aria-label="Bild ändern"
            >
              <HiOutlinePhotograph className="size-5 text-white opacity-0 group-hover/avatar:opacity-100 group-focus-within/avatar:opacity-100 transition-opacity" />
            </button>
          )}
          {avatar.isUploading && (
            <div className="absolute inset-0 flex items-center justify-center rounded-full bg-black/40">
              <div className="size-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
            </div>
          )}
        </div>
        <input
          ref={avatarInputRef}
          type="file"
          accept="image/png,image/jpeg,image/webp,image/gif"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file && avatar.onUpload) {
              avatar.onUpload(file);
              setAvatarTimestamp(Date.now());
            }
            e.target.value = '';
          }}
        />

        {editing.active ? (
          <div className="flex flex-col gap-sm flex-1 min-w-0">
            <input
              type="text"
              value={editing.name}
              onChange={(e) => editing.setName(e.target.value)}
              className="w-full rounded-md border-2 border-primary-500 bg-background px-sm py-xs text-2xl font-bold text-foreground focus:outline-none focus:ring-2 focus:ring-primary-500/20"
              placeholder="Name"
              maxLength={100}
              // eslint-disable-next-line jsx-a11y/no-autofocus -- inline name edit, opened by the user
              autoFocus
              aria-label="Name bearbeiten"
            />
            <textarea
              value={editing.description}
              onChange={(e) => editing.setDescription(e.target.value)}
              className="w-full rounded-md border border-grey-300 dark:border-grey-600 bg-background px-sm py-xs text-sm resize-none overflow-hidden focus:outline-none focus:ring-2 focus:ring-primary-500/20 focus:border-primary-500"
              placeholder="Beschreibung (optional)..."
              maxLength={500}
              disabled={editing.isSaving}
              style={{ minHeight: 'auto' }}
              onInput={(e) => {
                const target = e.currentTarget;
                target.style.height = 'auto';
                target.style.height = target.scrollHeight + 2 + 'px';
              }}
            />
            {editing.description.length >= 450 && (
              <div className="text-xs text-foreground">
                {editing.description.length}/500 Zeichen
              </div>
            )}
            <div className="flex gap-xs">
              <Button
                variant="default"
                size="icon-xs"
                onClick={editing.onSave}
                disabled={!editing.name.trim() || editing.isSaving}
                title="Speichern"
              >
                <HiCheck />
              </Button>
              <Button
                variant="outline"
                size="icon-xs"
                onClick={editing.onCancel}
                disabled={editing.isSaving}
                title="Abbrechen"
              >
                <HiX />
              </Button>
            </div>
          </div>
        ) : (
          <div className="flex flex-col justify-center min-w-0">
            <h1 className="text-3xl max-md:text-xl font-semibold text-foreground-heading m-0 truncate">
              {name}
            </h1>
            {/* Unter dem Namen steht, worum es geht; die Mitglieder stehen im Menü. */}
            {(isSystem || description) && (
              <p className="m-0 mt-xs line-clamp-2 whitespace-pre-wrap text-[15px] text-muted-foreground">
                {isSystem ? 'Für alle im Grünerator' : description}
              </p>
            )}
          </div>
        )}
      </div>
      <div className="flex shrink-0 items-center gap-sm">
        {onlineCount > 0 && (
          <span
            className="hidden sm:inline-flex items-center -space-x-1.5"
            aria-label={`${onlineCount} online`}
          >
            {onlineMembers.slice(0, 5).map((member) => (
              <RobotAvatar
                key={member.user_id}
                robotId={member.avatar_robot_id}
                sizePx={28}
                className="size-7 ring-2 ring-background"
                alt=""
              />
            ))}
            {onlineCount > 5 && (
              <span className="flex items-center justify-center size-7 rounded-full ring-2 ring-background bg-grey-200 dark:bg-grey-700 text-[0.6rem] font-semibold text-grey-600 dark:text-grey-300">
                +{onlineCount - 5}
              </span>
            )}
          </span>
        )}
        {add && (
          <Popover open={add.open} onOpenChange={(open) => !open && add.onClose()}>
            <PopoverAnchor asChild>
              <div className="flex">
                {isSystem ? (
                  <Button
                    variant="brand"
                    onClick={add.onOpen}
                    className="max-sm:size-9 max-sm:rounded-full max-sm:p-0"
                  >
                    <PiPlus aria-hidden />
                    <span className="max-sm:sr-only">Hinzufügen</span>
                  </Button>
                ) : (
                  <ProjectAddMenu {...add.menuProps} onPickExisting={add.onOpen} />
                )}
              </div>
            </PopoverAnchor>
            <PopoverContent
              align="end"
              sideOffset={8}
              className="w-[min(500px,calc(100vw-2rem))] overflow-hidden rounded-xl p-0"
            >
              {add.content}
            </PopoverContent>
          </Popover>
        )}
        {showEmailMenu && (
          <ProjectEmailMenu
            groupId={groupId}
            level={emailLevel}
            onSuccessMessage={onSuccessMessage}
            onErrorMessage={onErrorMessage}
          />
        )}
        {hasMenu && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="outline"
                size="icon"
                className="rounded-full"
                aria-label="Projektoptionen"
              >
                <HiDotsVertical />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              {menu.onSearchAustausch && (
                <DropdownMenuItem onClick={menu.onSearchAustausch}>
                  <PiMagnifyingGlass className="size-4 mr-xs" />
                  Im Austausch suchen
                </DropdownMenuItem>
              )}
              {menu.onMembers && (
                <DropdownMenuItem onClick={menu.onMembers}>
                  <HiOutlineUserGroup className="size-4 mr-xs" />
                  Mitglieder ({menu.memberCount})
                </DropdownMenuItem>
              )}
              {menu.onInvite && (
                <DropdownMenuItem onClick={menu.onInvite}>
                  <HiOutlineMail className="size-4 mr-xs" />
                  Per E-Mail einladen
                </DropdownMenuItem>
              )}
              {menu.onCopyLink && (
                <DropdownMenuItem onClick={menu.onCopyLink}>
                  <HiOutlineLink className="size-4 mr-xs" />
                  {menu.joinLinkCopied ? 'Kopiert!' : 'Einladungslink kopieren'}
                </DropdownMenuItem>
              )}
              {menu.onEdit && (
                <>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onClick={menu.onEdit} disabled={editing.isSaving}>
                    <HiPencil className="size-4 mr-xs" />
                    Bearbeiten
                  </DropdownMenuItem>
                  {canEditAvatar && (
                    <DropdownMenuItem onClick={pickAvatar} disabled={avatar.isUploading}>
                      <HiOutlinePhotograph className="size-4 mr-xs" />
                      Bild ändern
                    </DropdownMenuItem>
                  )}
                  {hasAvatar && avatar.onDelete && (
                    <DropdownMenuItem onClick={avatar.onDelete} disabled={avatar.isUploading}>
                      <HiOutlineTrash className="size-4 mr-xs" />
                      Bild entfernen
                    </DropdownMenuItem>
                  )}
                </>
              )}
              {menu.onSettings && (
                <>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onClick={menu.onSettings}>
                    <PiGear className="size-4 mr-xs" />
                    Einstellungen
                  </DropdownMenuItem>
                </>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </div>
    </div>
  );
}
