export type NotificationChannel = 'email' | 'push' | 'in_app';

// 'push' is deliberately absent: push notifications were removed, so the
// toggle would promise a delivery that never happens. The channel itself stays
// in the type and in the contract enum — stored preferences still carry it.
export const CHANNEL_ORDER: NotificationChannel[] = ['in_app', 'email'];
