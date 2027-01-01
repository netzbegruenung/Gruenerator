import { create } from 'zustand';

interface SidebarState {
  isOpen: boolean;
  /** Where the icon was whose hovering opened the sidebar; null when it was opened to stay. */
  hoverIcon: DOMRect | null;
  hideRequesters: Set<string>;
  hideAppSidebar: boolean;
  headerHideRequesters: Set<string>;
  hideAppHeader: boolean;
  forceExpandedRequesters: Set<string>;
  forceExpanded: boolean;
  open: () => void;
  openByHover: (icon: DOMRect) => void;
  close: () => void;
  toggle: () => void;
  requestHideSidebar: (requesterId: string) => void;
  releaseHideSidebar: (requesterId: string) => void;
  requestHideHeader: (requesterId: string) => void;
  releaseHideHeader: (requesterId: string) => void;
  requestForceExpanded: (requesterId: string) => void;
  releaseForceExpanded: (requesterId: string) => void;
}

const useSidebarStore = create<SidebarState>((set) => ({
  isOpen: false,
  hoverIcon: null,
  hideRequesters: new Set(),
  hideAppSidebar: false,
  headerHideRequesters: new Set(),
  hideAppHeader: false,
  forceExpandedRequesters: new Set(),
  forceExpanded: false,
  open: () => set({ isOpen: true, hoverIcon: null }),
  openByHover: (icon) => set((state) => (state.isOpen ? {} : { isOpen: true, hoverIcon: icon })),
  close: () => set({ isOpen: false, hoverIcon: null }),
  toggle: () => set((state) => ({ isOpen: !state.isOpen, hoverIcon: null })),
  requestHideSidebar: (requesterId: string) =>
    set((state) => {
      const newSet = new Set(state.hideRequesters);
      newSet.add(requesterId);
      return {
        hideRequesters: newSet,
        hideAppSidebar: newSet.size > 0,
      };
    }),
  releaseHideSidebar: (requesterId: string) =>
    set((state) => {
      const newSet = new Set(state.hideRequesters);
      newSet.delete(requesterId);
      return {
        hideRequesters: newSet,
        hideAppSidebar: newSet.size > 0,
      };
    }),
  requestHideHeader: (requesterId: string) =>
    set((state) => {
      const newSet = new Set(state.headerHideRequesters);
      newSet.add(requesterId);
      return {
        headerHideRequesters: newSet,
        hideAppHeader: newSet.size > 0,
      };
    }),
  releaseHideHeader: (requesterId: string) =>
    set((state) => {
      const newSet = new Set(state.headerHideRequesters);
      newSet.delete(requesterId);
      return {
        headerHideRequesters: newSet,
        hideAppHeader: newSet.size > 0,
      };
    }),
  requestForceExpanded: (requesterId: string) =>
    set((state) => {
      const newSet = new Set(state.forceExpandedRequesters);
      newSet.add(requesterId);
      return {
        forceExpandedRequesters: newSet,
        forceExpanded: true,
        isOpen: true,
        hoverIcon: null,
      };
    }),
  releaseForceExpanded: (requesterId: string) =>
    set((state) => {
      const newSet = new Set(state.forceExpandedRequesters);
      newSet.delete(requesterId);
      const stillForced = newSet.size > 0;
      return {
        forceExpandedRequesters: newSet,
        forceExpanded: stillForced,
        isOpen: stillForced ? state.isOpen : false,
      };
    }),
}));

export { useSidebarStore };
export default useSidebarStore;
