/* Отделки (контракт 1.3): подписи и порядок; состав («что входит») приходит из GET /finishes. */
import type { FinishId } from '../api/client';

export const FINISH_ORDER: FinishId[] = ['rough', 'whitebox', 'turnkey'];
export const FINISH_LABEL: Record<FinishId, string> = { rough: 'Черновая', whitebox: 'Предчистовая', turnkey: 'Чистовая' };
