/** A button that opens the file dialog for videos, pictures and music. */
import { type ComponentProps, useRef } from 'react';
import { toast } from 'sonner';

import { MATERIAL_ACCEPT, MAX_FILE_MB } from './useMaterial';

const ACCEPT = [...Object.keys(MATERIAL_ACCEPT), ...Object.values(MATERIAL_ACCEPT).flat()].join();

export function FilePicker({
  onFiles,
  ...button
}: { onFiles: (files: File[]) => void } & Omit<ComponentProps<'button'>, 'onClick' | 'type'>) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <button {...button} type="button" onClick={() => input.current?.click()} />
      <input
        ref={input}
        type="file"
        multiple
        accept={ACCEPT}
        hidden
        data-testid="material-input"
        onChange={(e) => {
          const files = [...(e.target.files ?? [])];
          // The same file can be picked again after it was removed.
          e.target.value = '';
          const small = files.filter((f) => f.size <= MAX_FILE_MB * 1024 * 1024);
          if (small.length < files.length) toast.error('Dateien über 3 GB gehen nicht.');
          if (small.length > 0) onFiles(small);
        }}
      />
    </>
  );
}
