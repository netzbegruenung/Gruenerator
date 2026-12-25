// Pages with unsaved work or a running upload. Quitting the desktop app for an
// update never fires `beforeunload`, and dispatching that event by hand would also
// run listeners that clean up for a page that is really going away. So the guards
// register here, and the updater asks `hasLeaveWarning()`.
const active = new Set<symbol>();

/** Warns before the page is left. Returns the function that lifts the warning. */
export function warnBeforeLeaving(): () => void {
  const id = Symbol('leave-warning');
  const onBeforeUnload = (event: BeforeUnloadEvent) => event.preventDefault();
  active.add(id);
  window.addEventListener('beforeunload', onBeforeUnload);
  return () => {
    active.delete(id);
    window.removeEventListener('beforeunload', onBeforeUnload);
  };
}

export function hasLeaveWarning(): boolean {
  return active.size > 0;
}
