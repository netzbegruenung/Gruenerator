import { describe, expect, it, jest } from '@jest/globals';
import { fireEvent, render, screen } from '@testing-library/react-native';
import * as Haptics from 'expo-haptics';

import { ProjectTabBar } from './ProjectTabBar';

describe('ProjectTabBar', () => {
  const tabs = ['uebersicht', 'austausch', 'office'] as const;

  it('renders the tabs and marks the active one as selected', async () => {
    await render(<ProjectTabBar tabs={tabs} active="austausch" onSelect={() => {}} dots={{}} />);
    expect(screen.getAllByRole('tab')).toHaveLength(3);
    expect(screen.getByRole('tab', { name: 'Austausch' })).toHaveProp('accessibilityState', {
      selected: true,
    });
    expect(screen.getByRole('tab', { name: 'Office' })).toHaveProp('accessibilityState', {
      selected: false,
    });
  });

  it('reports the tapped tab', async () => {
    const onSelect = jest.fn();
    await render(<ProjectTabBar tabs={tabs} active="uebersicht" onSelect={onSelect} dots={{}} />);
    await fireEvent.press(screen.getByRole('tab', { name: 'Office' }));
    expect(onSelect).toHaveBeenCalledWith('office');
    expect(Haptics.selectionAsync).not.toHaveBeenCalled();
  });

  it('shows a dot only for tabs with news', async () => {
    await render(
      <ProjectTabBar
        tabs={tabs}
        active="uebersicht"
        onSelect={() => {}}
        dots={{ office: 2, austausch: 0 }}
      />
    );
    expect(screen.getByRole('tab', { name: 'Office, 2 neu' })).toBeTruthy();
    expect(screen.getByRole('tab', { name: 'Austausch' })).toBeTruthy();
    expect(screen.queryByRole('tab', { name: 'Austausch, 0 neu' })).toBeNull();
  });
});
