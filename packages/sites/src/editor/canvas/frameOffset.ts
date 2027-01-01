/** The frame's offset in this window: what the canvas reports is in the preview frame. */
export function frameOffset(doc: Document): { left: number; top: number } {
  const frame = doc.defaultView?.frameElement?.getBoundingClientRect();
  return { left: frame?.left ?? 0, top: frame?.top ?? 0 };
}
