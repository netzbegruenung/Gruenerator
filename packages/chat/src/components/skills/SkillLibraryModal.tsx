'use client';

import {
  isAdminVisibleSkill,
  isLvItemVisibleForRoles,
  isSkillOfferedIn,
} from '@gruenerator/shared/agents';
import { X, Star, Search } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { PiSparkle } from 'react-icons/pi';

import { useHiddenSkillMentions } from '../../hooks/useMentionablesQuery';
import { useRecipeLibrary } from '../../hooks/useRecipeLibrary';
import { useUserLandesverbaende } from '../../hooks/useUserLandesverbaende';
import { listedAgentsList, SKILL_CATEGORY_LABELS, type SkillCategory } from '../../lib/agents';
import {
  agentToMentionable,
  getCustomAgentMentionables,
  getTextformMentionables,
  getMentionInstance,
  productRecipeMentionables,
  type Mentionable,
} from '../../lib/mentionables';

interface SkillLibraryModalProps {
  open: boolean;
  onClose: () => void;
  onSelect: (mentionable: Mentionable) => void;
}

const CATEGORY_ORDER: SkillCategory[] = ['presse', 'social', 'dokumente', 'recherche', 'sonstiges'];

export function SkillLibraryModal({ open, onClose, onSelect }: SkillLibraryModalProps) {
  const [search, setSearch] = useState('');
  const library = useRecipeLibrary();
  const customAgents = getCustomAgentMentionables();
  const hiddenSkillMentions = useHiddenSkillMentions();
  const { lvIds } = useUserLandesverbaende();

  // Landesverbands-Rezepte gehören in die Bibliothek der Person, die in der
  // Landesgeschäftsstelle dieses Landesverbands arbeitet — nicht in die aller.
  // Ohne diese Rolle sind sie nicht in der Bibliothek; vor der Hydratation ist
  // `lvIds` `null` und der Filter lässt alles durch.
  const allSkills = useMemo(
    () =>
      [...listedAgentsList.map(agentToMentionable), ...productRecipeMentionables()].filter(
        (s) =>
          isAdminVisibleSkill(s.mention, hiddenSkillMentions) &&
          isSkillOfferedIn(s, getMentionInstance()) &&
          isLvItemVisibleForRoles(s.identifier, lvIds)
      ),
    [hiddenSkillMentions, lvIds]
  );

  const matches = (s: Mentionable) => {
    if (!search) return true;
    const q = search.toLowerCase();
    return (
      s.title.toLowerCase().includes(q) ||
      s.mention.toLowerCase().includes(q) ||
      s.description.toLowerCase().includes(q)
    );
  };
  const filtered = allSkills.filter(matches);

  // Eigene Rezepte (ohne die geteilten und gespeicherten fremden) stehen unter
  // ihrer Kategorie wie die mitgelieferten; ohne Kategorie unter „Meine Rezepte“. Der
  // Speicher ist nicht reaktiv — wie bei `customAgents` wird bei jedem Render gelesen.
  const ownRecipes = getTextformMentionables().filter(
    (m) => !m.sharedFromGroup && !m.savedFromOwner && matches(m)
  );
  // Ohne Kategorie stehen sie im Abschnitt „Meine Rezepte“, neben den eigenen Agents-Rezepten.
  const myRecipes = [...customAgents, ...ownRecipes.filter((m) => !m.skillCategory)];

  const grouped = (() => {
    const map = new Map<SkillCategory, Mentionable[]>();
    for (const skill of [...filtered, ...ownRecipes.filter((m) => m.skillCategory)]) {
      const cat = skill.skillCategory ?? 'sonstiges';
      const list = map.get(cat) ?? [];
      list.push(skill);
      map.set(cat, list);
    }
    return CATEGORY_ORDER.filter((c) => map.has(c)).map((c) => ({
      category: c,
      label: SKILL_CATEGORY_LABELS[c],
      items: map.get(c)!,
    }));
  })();

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    // Verdunkelung schließt per Klick; Escape schließt ebenfalls (Effekt oben)
    // und ein echter Schließen-Knopf steht darunter — die Fläche selbst wird
    // bewusst kein zweites Bedienelement.
    // eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-black/40"
      onClick={onClose}
    >
      {/* Fängt nur die Weitergabe an den Schließen-Handler ab, keine Bedienung. */}
      {/* eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions */}
      <div
        className="mx-4 flex max-h-[80vh] w-full max-w-[28rem] flex-col rounded-2xl border border-border bg-background shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-border px-5 py-4">
          <div>
            <h2 className="text-lg font-semibold text-foreground">Rezept-Bibliothek</h2>
            <p className="mt-0.5 text-xs text-foreground-muted">
              Rezepte, Agents und Quellen rufst du mit @ auf.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-foreground-muted hover:bg-grey-100 hover:text-foreground dark:hover:bg-grey-800"
            aria-label="Schließen"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="border-b border-border px-5 py-3">
          <div className="flex items-center gap-2 rounded-lg border border-border bg-background px-3 py-2">
            <Search className="h-4 w-4 text-foreground-muted" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Rezepte durchsuchen…"
              aria-label="Rezepte durchsuchen"
              className="flex-1 bg-transparent text-sm text-foreground outline-none placeholder:text-foreground-muted"
              // eslint-disable-next-line jsx-a11y/no-autofocus -- inside the modal, opened by the user
              autoFocus
            />
          </div>
        </div>

        <div className="flex-1 overflow-y-auto px-2 py-2">
          {grouped.map(({ category, label, items }) => (
            <div key={category} className="mb-1">
              <div className="px-3 pb-1 pt-3 text-[10px] font-semibold uppercase tracking-wider text-foreground-muted">
                {label}
              </div>
              {items.map((skill) => {
                const isFav = library.has('recipe', skill.mention);
                const Icon = skill.icon ?? (skill.type === 'textform' ? PiSparkle : undefined);
                return (
                  <div key={skill.mention} className="flex items-center gap-1">
                    <button
                      type="button"
                      className="flex flex-1 items-center gap-3 rounded-lg px-3 py-2.5 text-left transition-colors hover:bg-primary/5"
                      onClick={() => onSelect(skill)}
                    >
                      <span className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-md text-secondary-600 dark:text-secondary-400">
                        {Icon ? <Icon className="h-5 w-5" /> : null}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-medium text-foreground">{skill.title}</p>
                        <p className="line-clamp-2 text-xs text-foreground-muted">
                          {skill.description}
                        </p>
                      </div>
                    </button>
                    {skill.type === 'textform' ? null : (
                      <button
                        type="button"
                        onClick={() => library.toggle('recipe', skill.mention)}
                        className="flex-shrink-0 rounded-lg p-2 transition-colors hover:bg-grey-100 dark:hover:bg-grey-800"
                        aria-label={isFav ? 'Aus Favoriten entfernen' : 'Zu Favoriten hinzufügen'}
                        title={isFav ? 'Aus Favoriten entfernen' : 'Zu Favoriten hinzufügen'}
                      >
                        <Star
                          className={`h-4 w-4 ${isFav ? 'fill-secondary-600 text-secondary-600 dark:text-secondary-400' : 'text-foreground-muted'}`}
                        />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          ))}

          {myRecipes.length > 0 && (
            <div className="mb-1">
              <div className="px-3 pb-1 pt-3 text-[10px] font-semibold uppercase tracking-wider text-foreground-muted">
                Meine Rezepte
              </div>
              {/* Eigene Rezepte stehen im Plus-Menü ohnehin; ein Bibliotheks-Stern gibt es nur für Katalog-Rezepte. */}
              {myRecipes.map((skill) => {
                const Icon = skill.icon ?? PiSparkle;
                return (
                  <div key={skill.mention} className="flex items-center gap-1">
                    <button
                      type="button"
                      className="flex flex-1 items-center gap-3 rounded-lg px-3 py-2.5 text-left transition-colors hover:bg-primary/5"
                      onClick={() => onSelect(skill)}
                    >
                      <span className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-md text-secondary-600 dark:text-secondary-400">
                        <Icon className="h-5 w-5" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-medium text-foreground">{skill.title}</p>
                        <p className="line-clamp-2 text-xs text-foreground-muted">
                          {skill.description}
                        </p>
                      </div>
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          {grouped.length === 0 && myRecipes.length === 0 && (
            <div className="px-3 py-8 text-center text-sm text-foreground-muted">
              Kein Rezept gefunden
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
