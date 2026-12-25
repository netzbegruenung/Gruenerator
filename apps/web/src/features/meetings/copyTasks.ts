import { type MeetingTask } from '@gruenerator/contracts';

export const tasksAsList = (tasks: MeetingTask[]): string =>
  tasks.map(({ text, person }) => `- ${person ? `${person}: ` : ''}${text}`).join('\n');
