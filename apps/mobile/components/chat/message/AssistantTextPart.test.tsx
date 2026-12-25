import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { render } from '@testing-library/react-native';
import { router } from 'expo-router';

import { AssistantTextPart } from './AssistantTextPart';

let mockPress: (url: string) => boolean = () => true;

jest.mock('expo-router', () => ({ router: { push: jest.fn() } }));
jest.mock('@assistant-ui/react-native', () => ({ useAuiState: () => false }));
jest.mock('../../../hooks/useTheme', () => ({ useTheme: () => ({}) }));
jest.mock('../code/codeMarkdownRules', () => ({ makeCodeMarkdownRules: () => ({}) }));
jest.mock('../markdownImageRule', () => ({ safeMarkdownImageRules: {} }));
jest.mock('../markdownStyles', () => ({ getMarkdownStyles: () => ({}) }));
jest.mock('../tool-ui/citationMarkdownRules', () => ({ makeCitationMarkdownRules: () => ({}) }));
jest.mock('../math/MathText', () => ({
  MathText: (props: { onLinkPress: (url: string) => boolean }) => {
    mockPress = props.onLinkPress;
    return null;
  },
}));

beforeEach(async () => {
  jest.clearAllMocks();
  await render(<AssistantTextPart text="Hallo" />);
});

// `true` hands the URL to `Linking.openURL`, which rejects a path without a scheme.
describe('AssistantTextPart links', () => {
  it('opens a path of ours inside the app', () => {
    expect(mockPress('/boards/b1?card=c1')).toBe(false);
    expect(router.push).toHaveBeenCalledWith({
      pathname: '/(fullscreen)/web-viewer',
      params: { path: '/boards/b1?card=c1' },
    });
    expect(mockPress('/projekte/g1?beitrag=s1')).toBe(false);
    expect(router.push).toHaveBeenLastCalledWith('/projekte/g1?beitrag=s1');
  });

  it('leaves external links to the system and source links to the citations', () => {
    expect(mockPress('https://example.org/a')).toBe(true);
    expect(mockPress('//example.org/a')).toBe(true);
    expect(mockPress('quelle:3')).toBe(false);
    expect(router.push).not.toHaveBeenCalled();
  });
});
