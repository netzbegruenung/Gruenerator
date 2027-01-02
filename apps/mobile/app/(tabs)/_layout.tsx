import { NativeTabBar } from '../../components/navigation/NativeTabBar';

/**
 * The app's four homes on a bar at the foot, like the ChatGPT and Claude apps:
 * Start (the chat), Workplace, Projekte and Termine. Everything opened from
 * there (a chat, a project, a tool) is pushed onto `(focused)` above the bar,
 * so it has a real screen to go back to. The Friends are not a tab: their
 * faces sit top right on Start.
 *
 * Until 12/2026 the home was one pager with Chat and Arbeiten pills at the top,
 * and Projekte and the Workplace were pushed screens. Until 01/2027 the last
 * tab was Tools, and Android drew its own bar.
 */
export default function HomeLayout() {
  return <NativeTabBar />;
}
