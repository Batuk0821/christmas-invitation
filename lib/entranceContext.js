'use client';

import { createContext, useContext } from 'react';

/**
 * The door's phase: 'closed', 'revealing' (the door hands over to the
 * invitation), 'entered' or 'leaving' («Буцах»). Defaults to 'entered', so
 * components also work without a door.
 */
export const EntranceContext = createContext('entered');

/** Whether the invitation behind the door is showing (true from the moment the door hands over). */
export function useInvitationShowing() {
  return useContext(EntranceContext) !== 'closed';
}

/** Whether the visitor is fully inside: the walk through the door has finished. */
export function useInvitationEntered() {
  return useContext(EntranceContext) === 'entered';
}
