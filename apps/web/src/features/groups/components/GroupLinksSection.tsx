import { WidgetCard, widgetRowVariants, cn } from '@gruenerator/ui';
import { memo, useState, useCallback } from 'react';
import { HiOutlineTrash, HiPencil } from 'react-icons/hi';
import { PiLink } from 'react-icons/pi';

import { getLinkIcon } from '../config/linkIcons';

import GroupLinkDialog from './GroupLinkDialog';

import type { GroupLink } from '../hooks/useGroups';

interface GroupLinksSectionProps {
  links: GroupLink[];
  isAdmin: boolean;
  onUpdateLink: (data: Omit<GroupLink, 'id'> & { linkId: string }) => void;
  onDeleteLink: (linkId: string) => void;
  isUpdatingLink: boolean;
}

const GroupLinksSection = memo(
  ({ links, isAdmin, onUpdateLink, onDeleteLink, isUpdatingLink }: GroupLinksSectionProps) => {
    const [editingLink, setEditingLink] = useState<GroupLink | null>(null);

    const handleSaveEdit = useCallback(
      (link: Omit<GroupLink, 'id'>) => {
        if (!editingLink) return;
        onUpdateLink({ linkId: editingLink.id, ...link });
        setEditingLink(null);
      },
      [editingLink, onUpdateLink]
    );

    if (links.length === 0) return null;

    return (
      <WidgetCard icon={PiLink} title="Links">
        <ul className="m-0 grid list-none grid-cols-[repeat(auto-fill,minmax(220px,1fr))] gap-x-6 p-0">
          {links.map((link) => {
            const IconComponent = getLinkIcon(link.icon);
            return (
              <li key={link.id} className={cn(widgetRowVariants({ size: 'lg' }), 'group relative')}>
                <IconComponent aria-hidden className="size-5 shrink-0 text-muted-foreground" />
                <div className="min-w-0 flex-1">
                  {/* Die ganze Zeile ist der Klickbereich; die Knöpfe liegen darüber. */}
                  <a
                    href={link.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="block truncate text-inherit no-underline after:absolute after:inset-0 after:rounded-md after:content-['']"
                  >
                    {link.title}
                  </a>
                  {link.description && (
                    <p className="text-sm text-muted-foreground truncate mt-xxs m-0">
                      {link.description}
                    </p>
                  )}
                </div>
                {isAdmin && (
                  <div className="relative flex items-center gap-xxs shrink-0 opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 pointer-coarse:opacity-100 transition-opacity duration-300">
                    <button
                      type="button"
                      onClick={() => setEditingLink(link)}
                      className="p-1 text-grey-400 hover:text-primary-500 transition-colors bg-transparent border-none cursor-pointer rounded"
                      aria-label="Link bearbeiten"
                    >
                      <HiPencil size={14} />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteLink(link.id)}
                      className="p-1 text-grey-400 hover:text-red-500 transition-colors bg-transparent border-none cursor-pointer rounded"
                      aria-label="Link löschen"
                    >
                      <HiOutlineTrash size={14} />
                    </button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>

        {isAdmin && (
          <GroupLinkDialog
            isOpen={editingLink != null}
            onClose={() => setEditingLink(null)}
            onSave={handleSaveEdit}
            isSaving={isUpdatingLink}
            link={editingLink}
          />
        )}
      </WidgetCard>
    );
  }
);

GroupLinksSection.displayName = 'GroupLinksSection';

export default GroupLinksSection;
