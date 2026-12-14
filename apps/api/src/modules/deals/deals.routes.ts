import { Router } from 'express';
import { authenticate } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import * as c from './deals.controller.js';
import {
  boardColumnRequest,
  boardRequest,
  dealIdRequest,
  loseRequest,
  patchRequest,
  reopenRequest,
  spamRequest,
  stageRequest,
  unsortedRequest,
  winRequest,
} from './deals.schemas.js';

/** 1.6, 1.7, 1.9: ko'rish huquqi servisda (1.5), maxsus amallar ruxsati servisda tekshiriladi. */
export const dealsRouter = Router();
dealsRouter.use(authenticate);

dealsRouter.get('/board', validate(boardRequest), c.getBoard);
dealsRouter.get('/board/stages/:stageId', validate(boardColumnRequest), c.getColumn);
dealsRouter.get('/unsorted', validate(unsortedRequest), c.unsorted);
dealsRouter.get('/:id', validate(dealIdRequest), c.get);
dealsRouter.patch('/:id', validate(patchRequest), c.patch);
dealsRouter.patch('/:id/stage', validate(stageRequest), c.changeStage);
dealsRouter.post('/:id/win', validate(winRequest), c.win);
dealsRouter.post('/:id/lose', validate(loseRequest), c.lose);
dealsRouter.post('/:id/spam', validate(spamRequest), c.spam);
dealsRouter.post('/:id/reopen', validate(reopenRequest), c.reopen);
dealsRouter.post('/:id/mark-unread', validate(dealIdRequest), c.markUnread);
dealsRouter.post('/:id/accept', validate(dealIdRequest), c.accept);
