/**
 * The three presets of „Wie viel wir melden", shared by the web dialog and the
 * app's settings page so the two name and explain them alike. The tiering
 * behind them is the backend's (`apps/api/services/notifications/notificationPreferences.ts`).
 */
export interface NotificationLevelOption {
  value: 'low' | 'medium' | 'high';
  label: string;
  description: string;
}

export const NOTIFICATION_LEVEL_OPTIONS: readonly NotificationLevelOption[] = [
  {
    value: 'low',
    label: 'Wenig',
    description: 'Nur kritische & persönliche Benachrichtigungen',
  },
  {
    value: 'medium',
    label: 'Mittel',
    description: 'Empfohlen – wichtige Ereignisse',
  },
  {
    value: 'high',
    label: 'Viele',
    description: 'Alle Benachrichtigungen',
  },
];
