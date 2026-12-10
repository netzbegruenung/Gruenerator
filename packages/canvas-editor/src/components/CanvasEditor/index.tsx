/**
 * CanvasEditor - the Grünerator's editor: the core shell (`CanvasEditorShell`)
 * with the Grünerator's tabs, menu bar, page picker and template callbacks
 * registered (`./grueneratorEditorShell`, imported for its side effect).
 */

import { CanvasEditorShell, type CanvasEditorProps } from '@ggraphic/editor/shell';
import './grueneratorEditorShell';

import type { CanvasConfigId } from '../../templates/registry';

// "Seitenelemente" is opt-in since ggraphic alpha.34; the public accessibility
// statement promises the list, so the Grünerator turns it on unless a caller opts out.
export function CanvasEditor(props: CanvasEditorProps<CanvasConfigId>) {
  return <CanvasEditorShell showPageElements {...props} />;
}

export type { CanvasEditorProps, PageWrapperProps } from '@ggraphic/editor/shell';

export default CanvasEditor;
