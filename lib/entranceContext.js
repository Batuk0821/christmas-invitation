'use client';

import { createContext, useContext } from 'react';

/**
 * Whether the invitation behind the door is showing (true from the moment the
 * door hands over). Defaults to true, so components also work without a door.
 */
export const EntranceContext = createContext(true);

export function useInvitationShowing() {
  return useContext(EntranceContext);
}
