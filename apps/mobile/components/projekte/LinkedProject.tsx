import { type ReactNode } from 'react';
import { Pressable, StyleSheet, Text } from 'react-native';
import { KeyboardAwareScrollView } from 'react-native-keyboard-controller';

import { useLinkedProjectId } from '../../hooks/useLinkedProjectId';
import { BODY_FONT, spacing } from '../../theme';
import { CONTENT_MAX_WIDTH } from '../../theme/layout';
import { PROJECT_NOT_FOUND } from '../meetings/useCalendar';
import { StaticUnderHeader, UnderHeader } from '../navigation/SubpageScreen';

import { ProjectScreen } from './ProjectScreen';
import { useProjectSurface } from './projectSurface';

/**
 * A link can name the project by its slug, which no project query takes. Everything
 * that reads the project belongs into `children`, which only ever gets the id.
 */
export function LinkedProject({
  link,
  title,
  skeleton,
  children,
}: {
  link: string;
  title: string;
  skeleton: ReactNode;
  children: (id: string) => ReactNode;
}) {
  const project = useLinkedProjectId(link);
  if (project.id) return children(project.id);
  return (
    <ProjectScreen title={title}>
      {project.isMissing || project.isError ? (
        <ProjectUnavailable onRetry={project.isError ? project.retry : null} />
      ) : (
        <StaticUnderHeader>{skeleton}</StaticUnderHeader>
      )}
    </ProjectScreen>
  );
}

/** No project to show: with `onRetry` it failed to load, without there is none to be had. */
export function ProjectUnavailable({ onRetry }: { onRetry: (() => void) | null }) {
  const surface = useProjectSurface();
  return (
    <UnderHeader>
      <KeyboardAwareScrollView contentContainerStyle={styles.content}>
        <Text style={[styles.text, { color: surface.text }]}>
          {onRetry ? 'Das Projekt konnte nicht geladen werden.' : PROJECT_NOT_FOUND}
        </Text>
        {onRetry ? (
          <Pressable onPress={onRetry} accessibilityRole="button" style={styles.retry}>
            <Text style={[styles.text, styles.bold, { color: surface.icon }]}>
              Erneut versuchen
            </Text>
          </Pressable>
        ) : null}
      </KeyboardAwareScrollView>
    </UnderHeader>
  );
}

const styles = StyleSheet.create({
  content: {
    width: '100%',
    maxWidth: CONTENT_MAX_WIDTH,
    alignSelf: 'center',
    paddingHorizontal: spacing.medium,
    paddingTop: spacing.xsmall,
    paddingBottom: spacing.xxlarge * 2,
    gap: 14,
  },
  retry: { minHeight: 44, justifyContent: 'center' },
  text: { fontFamily: BODY_FONT, fontSize: 16, lineHeight: 23 },
  bold: { fontWeight: '700' },
});
