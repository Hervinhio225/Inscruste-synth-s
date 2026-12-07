import { insertMacro } from './actions';

export const NODE_DND = 'application/x-incruste-node';
export const MACRO_DND = 'application/x-incruste-macro';

export function addMacroDrop(id: string, x: number, y: number) {
  insertMacro(id, x, y);
}
