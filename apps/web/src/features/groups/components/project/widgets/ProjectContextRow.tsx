import { type ReactNode, useId } from 'react';
import { PiFiles } from 'react-icons/pi';

import { ProjectCardHeader } from '../../ProjectCardHeader';

interface ProjectContextRowProps {
  /** Wie viele Dateien, Docs, Notebooks … Chats hier nutzen. */
  count: number;
  /** Öffnet den Reiter „Kontext". */
  onOpen: () => void;
  /** „Hinzufügen"; null, wo die Person nichts hinzufügen darf. */
  addMenu: ReactNode;
}

/**
 * Der Kontext als eine Zeile: nur die Zahl, kein Inhalt. Die ganze Zeile öffnet
 * den Reiter „Kontext"; „Hinzufügen" liegt darüber und bleibt ein eigener Knopf.
 */
export function ProjectContextRow({ count, onOpen, addMenu }: ProjectContextRowProps) {
  const titleId = useId();
  return (
    <section
      aria-labelledby={titleId}
      className="relative flex flex-col px-md py-sm hover:bg-background-alt"
    >
      <button
        type="button"
        onClick={onOpen}
        aria-label="Kontext ansehen"
        className="absolute inset-0 cursor-pointer border-none bg-transparent p-0"
      />
      <div className="pointer-events-none relative">
        <ProjectCardHeader
          icon={PiFiles}
          title="Kontext"
          titleId={titleId}
          count={count > 0 ? count : null}
          actions={addMenu ? <span className="pointer-events-auto">{addMenu}</span> : null}
        />
      </div>
    </section>
  );
}
