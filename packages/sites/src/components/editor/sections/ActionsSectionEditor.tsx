import {
  SITE_ACTION_TEXT_MAX,
  SITE_ACTIONS_MAX,
  siteBlocksOf,
  type SiteDraft,
} from '@gruenerator/contracts';
import { Input } from '@gruenerator/ui';

import { useDraft, useDraftActions } from '../../../draft/SiteDraftContext';
import { useDraftFormat } from '../../../draft/useDraftFormat';
import { useFieldRegistry } from '../../../hooks/useFieldRegistry';
import { useEditorStore } from '../../../stores/editorStore';
import { AddItemButton } from '../common/AddItemButton';
import { Field, SectionHeading } from '../common/Field';
import { FoldingCard, useOpenCard } from '../common/FoldingCard';
import { ImageUpload } from '../common/ImageUpload';
import { ItemControls } from '../common/ItemControls';
import { LinkInput } from '../common/LinkInput';

interface ActionTileEditorProps {
  blockId: string;
  id: string;
  index: number;
  count: number;
  open: boolean;
  onToggle: () => void;
}

function actionTile(d: SiteDraft, blockId: string, id: string) {
  const block = siteBlocksOf(d.pages).find((entry) => entry.id === blockId);
  return block?.type === 'actions' ? block.items.find((item) => item.id === id) : undefined;
}

function ActionTileEditor({ blockId, id, index, count, open, onToggle }: ActionTileEditorProps) {
  const { registerField, handleFieldFocus, handleFieldBlur } = useFieldRegistry();
  const { updateItem, removeItem, moveItem } = useDraftActions();
  const text = useDraft((d) => actionTile(d, blockId, id)?.text ?? '');
  const link = useDraft((d) => actionTile(d, blockId, id)?.link ?? '');
  const imageUrl = useDraft((d) => actionTile(d, blockId, id)?.imageUrl ?? '');
  const imageFocus = useDraft((d) => actionTile(d, blockId, id)?.imageFocus ?? null);
  const isLinkPage = useDraftFormat() !== null;
  const base = `blocks.${blockId}.items.${id}`;
  const highlighted = useEditorStore(
    (s) =>
      s.highlightedElement?.panel === blockId && s.highlightedElement.path.startsWith(`${base}.`)
  );
  const name = text || `${isLinkPage ? 'Link' : 'Aktion'} ${index + 1}`;

  return (
    <FoldingCard
      name={name}
      open={open}
      highlighted={highlighted}
      onToggle={onToggle}
      controls={
        <ItemControls
          name={name}
          canMoveUp={index > 0}
          canMoveDown={index < count - 1}
          canRemove={count > 1}
          onMoveUp={() => moveItem(blockId, id, index - 1)}
          onMoveDown={() => moveItem(blockId, id, index + 1)}
          onRemove={() => removeItem(blockId, id)}
        />
      }
    >
      <Field
        panel={blockId}
        path={`${base}.text`}
        htmlFor={`action-${id}-text`}
        label={isLinkPage ? 'Text' : 'Button-Text'}
      >
        <Input
          ref={(el) => registerField(`${base}.text`, el)}
          id={`action-${id}-text`}
          value={text}
          onChange={(e) => updateItem(blockId, id, { text: e.target.value })}
          onFocus={() => handleFieldFocus(blockId, `${base}.text`)}
          onBlur={handleFieldBlur}
          placeholder="z.B. Unterstütze uns!"
          maxLength={SITE_ACTION_TEXT_MAX}
        />
      </Field>

      <Field
        panel={blockId}
        path={`${base}.link`}
        htmlFor={`action-${id}-link`}
        label={isLinkPage ? 'Adresse' : 'Link'}
      >
        <LinkInput
          id={`action-${id}-link`}
          value={link}
          onChange={(next) => updateItem(blockId, id, { link: next })}
          inputRef={(el) => registerField(`${base}.link`, el)}
          onFocus={() => handleFieldFocus(blockId, `${base}.link`)}
          onBlur={handleFieldBlur}
        />
      </Field>

      {!isLinkPage && (
        <Field
          panel={blockId}
          path={`${base}.imageUrl`}
          labelId={`action-${id}-image-label`}
          label="Hintergrundbild"
        >
          <ImageUpload
            labelledBy={`action-${id}-image-label`}
            value={imageUrl}
            onChange={(url) => updateItem(blockId, id, { imageUrl: url })}
            aspectRatio="16/9"
            placeholder="Aktionsbild"
            focus={{
              value: imageFocus,
              onChange: (focus) => updateItem(blockId, id, { imageFocus: focus }),
            }}
          />
        </Field>
      )}
    </FoldingCard>
  );
}

export function ActionsSectionEditor({ blockId }: { blockId: string }) {
  const { addItem } = useDraftActions();
  const isLinkPage = useDraftFormat() !== null;
  const ids = useDraft((d) => {
    const block = siteBlocksOf(d.pages).find((entry) => entry.id === blockId);
    return block?.type === 'actions' ? block.items.map((item) => item.id) : [];
  });
  const [openId, setOpenId] = useOpenCard(blockId, ids);

  return (
    <div>
      {!isLinkPage && (
        <>
          <SectionHeading>Aktionen</SectionHeading>

          <p className="text-xs text-grey-500 dark:text-grey-400 mt-1 mb-md">
            Call-to-Action Kacheln, die Besucher zum Handeln auffordern.
          </p>
        </>
      )}

      <div className="flex flex-col gap-xs mb-md">
        {ids.map((id, index) => (
          <ActionTileEditor
            key={id}
            blockId={blockId}
            id={id}
            index={index}
            count={ids.length}
            open={openId === id}
            onToggle={() => setOpenId(openId === id ? null : id)}
          />
        ))}
      </div>

      <AddItemButton
        max={SITE_ACTIONS_MAX}
        label={isLinkPage ? 'Link' : 'Aktion'}
        disabled={ids.length >= SITE_ACTIONS_MAX}
        onAdd={() => {
          const id = addItem(blockId);
          if (id) setOpenId(id);
        }}
      />
    </div>
  );
}
