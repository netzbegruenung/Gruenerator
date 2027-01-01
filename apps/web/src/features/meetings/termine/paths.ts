export const POLLS_PATH = '/meetings/termine';
export const NEW_POLL_PATH = '/meetings/termine/neu';
export const pollPath = (token: string): string => `/termine/${token}`;
export const editPollPath = (token: string): string => `/termine/${token}/bearbeiten`;
