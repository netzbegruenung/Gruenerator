import AsyncStorage from '@react-native-async-storage/async-storage';
import { beforeEach, describe, expect, it } from 'vitest';

import { __resetAsyncStorage } from '../test/stubs/async-storage';

import { useCalendarChoiceStore } from './calendarChoiceStore';

const KEY = 'calendar-choice';

beforeEach(() => {
  __resetAsyncStorage();
  useCalendarChoiceStore.setState({ hidden: [], projects: [] });
});

describe('calendarChoiceStore', () => {
  it('remembers what is switched off and which projects are on', async () => {
    const { setShown } = useCalendarChoiceStore.getState();
    setShown('card', false, false);
    setShown('g1', true, true);
    setShown('poll', false, false);
    setShown('poll', true, false);
    expect(JSON.parse((await AsyncStorage.getItem(KEY)) ?? '')).toEqual({
      state: { hidden: ['card'], projects: ['g1'] },
      version: 1,
    });
  });

  it('takes only what it can read from the device', async () => {
    await AsyncStorage.setItem(
      KEY,
      JSON.stringify({ state: { hidden: ['card', 7], projects: 'x' }, version: 9 })
    );
    await useCalendarChoiceStore.persist.rehydrate();
    expect(useCalendarChoiceStore.getState()).toMatchObject({ hidden: ['card'], projects: [] });
  });
});
