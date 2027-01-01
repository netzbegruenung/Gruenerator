export type NotificationChannel = 'email' | 'push' | 'in_app';

// 'push' is deliberately absent: push only reaches the mobile app and needs
// consent per device, so it is switched on there (`PushSettingsSection` in
// apps/mobile), not on the web.
export const CHANNEL_ORDER: NotificationChannel[] = ['in_app', 'email'];
