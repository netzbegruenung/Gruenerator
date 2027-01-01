import { describe, expect, it } from '@jest/globals';
import { render } from '@testing-library/react-native';

import { Ionicons } from './Ionicons';

// eslint-disable-next-line @typescript-eslint/no-require-imports -- a Metro config is CommonJS
const metroConfig = require('../../metro.config.js') as {
  resolver: {
    resolveRequest: (
      context: unknown,
      moduleName: string,
      platform: string
    ) => { filePath: string };
  };
};

describe('Ionicons wrapper', () => {
  it('hides the glyph from the accessibility tree by default', async () => {
    const view = await render(<Ionicons name="add" testID="icon" />);
    const icon = view.getByTestId('icon', { includeHiddenElements: true });
    expect(icon.props.accessibilityElementsHidden).toBe(true);
    expect(icon.props.importantForAccessibility).toBe('no');
  });

  it('lets a call site opt back in', async () => {
    const view = await render(
      <Ionicons name="add" testID="icon" accessibilityElementsHidden={false} />
    );
    const icon = view.getByTestId('icon', { includeHiddenElements: true });
    expect(icon.props.accessibilityElementsHidden).toBe(false);
  });
});

describe('metro resolver', () => {
  const fallthrough = { type: 'sourceFile', filePath: '/real/package' };
  const context = (origin: string) => ({
    originModulePath: origin,
    resolveRequest: () => fallthrough,
  });
  const resolve = (origin: string) =>
    metroConfig.resolver.resolveRequest(
      context(origin),
      '@react-native-vector-icons/ionicons',
      'ios'
    );

  it('routes app imports of the icon package to the wrapper', () => {
    const result = resolve('/app/components/chat/ThreadListDrawer.tsx');
    expect(result.filePath).toMatch(/components\/icons\/Ionicons\.tsx$/);
  });

  it('lets the wrapper itself reach the real package', () => {
    const wrapper = resolve('/x').filePath;
    expect(resolve(wrapper)).toBe(fallthrough);
  });
});
