/**
 * Aufgaben-Board eines Projekts. Logik und Rechte in
 * `services/groups/projectTaskBoard.ts`; hier nur die Abbildung auf HTTP.
 */
import { groupsContract } from '@gruenerator/contracts';

import {
  ProjectTaskBoardError,
  loadProjectTaskBoardWithChoices,
  setProjectTaskBoard,
} from '../../../../services/groups/projectTaskBoard.js';
import { toUserFacingMessage } from '../../../../utils/errors/index.js';

import { getUserId, groupErrorResponse, s } from './shared.js';

export const taskBoardRoutes = {
  getGroupTaskBoard: s.route(groupsContract.getGroupTaskBoard, async (args) => {
    try {
      const taskBoard = await loadProjectTaskBoardWithChoices(
        args.params.groupId,
        getUserId(args.req)
      );
      return { status: 200 as const, body: { success: true as const, ...taskBoard } };
    } catch (error) {
      return groupErrorResponse(
        'getGroupTaskBoard',
        'Die Aufgaben konnten nicht geladen werden.',
        error
      );
    }
  }),

  setGroupTaskBoard: s.route(groupsContract.setGroupTaskBoard, async (args) => {
    try {
      await setProjectTaskBoard(args.params.groupId, getUserId(args.req), args.body.boardId);
      return { status: 200 as const, body: { success: true as const } };
    } catch (error) {
      if (error instanceof ProjectTaskBoardError) {
        return {
          status: 400 as const,
          body: { success: false as const, message: toUserFacingMessage(error) },
        };
      }
      return groupErrorResponse(
        'setGroupTaskBoard',
        'Das Board ließ sich nicht verknüpfen.',
        error
      );
    }
  }),
};
