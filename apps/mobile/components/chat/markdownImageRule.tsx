import { isAllowedMarkdownImageSrc } from '@gruenerator/shared/utils';
import { Image } from 'expo-image';
import { Text } from 'react-native';

import { CHAT_API_BASE_URL } from '../../services/chatApiUrl';

import type { RenderRules } from 'react-native-markdown-display';

/**
 * `image` rule for model-written Markdown. The library default loads any URL,
 * which lets text shaped by untrusted material trigger a request to a foreign
 * host just by rendering. Only the configured API origin loads; any other image
 * shows its alt text. Same check as the web renderers.
 */
function apiOrigin(): string[] {
  try {
    return [new URL(CHAT_API_BASE_URL).origin];
  } catch {
    return [];
  }
}

const ALLOWED_ORIGINS = apiOrigin();

export const safeMarkdownImageRules: RenderRules = {
  image: (node, _children, _parent, styles) => {
    const attributes = node.attributes as { src?: string; alt?: string };
    const alt = attributes.alt ?? '';
    if (!isAllowedMarkdownImageSrc(attributes.src, ALLOWED_ORIGINS)) {
      return alt ? <Text key={node.key}>{alt}</Text> : null;
    }
    return (
      <Image
        key={node.key}
        source={{ uri: attributes.src }}
        accessibilityLabel={alt}
        // react-native-markdown-display types `styles` as any.
        style={(styles as { image?: object }).image}
        contentFit="contain"
      />
    );
  },
};
