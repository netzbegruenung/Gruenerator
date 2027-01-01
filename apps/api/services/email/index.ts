export {
  sendEmail,
  sendDocumentShareEmail,
  sendBoardNotificationEmail,
  sendDocumentNotificationEmail,
  sendNotificationEmail,
  sendGroupInviteEmail,
  verifyEmailConnection,
  isEmailConfigured,
  type SendEmailOptions,
  type DocumentShareEmailParams,
  type BoardNotificationEmailParams,
  type DocumentNotificationEmailParams,
  type NotificationEmailParams,
  type GroupInviteEmailParams,
} from './emailService.js';

export { shouldSendNotification } from './notificationPreferences.js';
