import { isIOS } from './theme';

/** Voor elke laag op de grote kaart, op Android: zie vasteVolgorde.ts. Leeg op iOS. */
export const LAAG: object = isIOS ? {} : { style: { position: 'static', alignSelf: 'flex-start' } };
