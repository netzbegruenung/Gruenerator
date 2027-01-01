import { describe, expect, it } from 'vitest';

import { FRIEND_POSES, friendPose } from './friendPoses';

const base = {
  off: false,
  cheering: false,
  gesture: null,
  open: false,
  hover: false,
  day: '2027-01-04',
};

describe('friendPose', () => {
  it('schläft ausgeschaltet, egal was sonst ist', () => {
    expect(friendPose({ ...base, friendId: 'assistenz', off: true, cheering: true })).toBe(
      'schlaeft'
    );
    expect(friendPose({ ...base, friendId: 'social', off: true, day: '2027-05-09' })).toBe('zu');
  });

  it('jubelt vor der Geste, Geste vor den Einstellungen, Einstellungen vor der Maus', () => {
    const all = { ...base, gesture: 'kopf', open: true, hover: true } as const;
    expect(friendPose({ ...all, friendId: 'assistenz', cheering: true })).toBe('jubelt');
    expect(friendPose({ ...all, friendId: 'assistenz' })).toBe('kopf');
    expect(friendPose({ ...base, friendId: 'assistenz', open: true, hover: true })).toBe('schaut');
    expect(friendPose({ ...base, friendId: 'social', open: true })).toBe('pinsel');
    expect(friendPose({ ...base, friendId: 'social', hover: true })).toBe('winkt');
  });

  it('gibt Soli am 9. Mai die Europaflagge', () => {
    expect(friendPose({ ...base, friendId: 'social', day: '2027-05-09' })).toBe('flagge');
    expect(friendPose({ ...base, friendId: 'assistenz', day: '2027-05-09' })).toBe('ruhe');
    expect(friendPose({ ...base, friendId: 'social' })).toBe('ruhe');
  });

  it('hat zu jeder Pose ein Bild', () => {
    const images = Object.values(FRIEND_POSES).flatMap((poses) => poses.map((p) => p.src));
    expect(images).toHaveLength(15);
    expect(images.every((src) => /\.webp/.test(src))).toBe(true);
  });
});
