import { createContext, useContext } from 'react';

/** The window a component is drawn in: the main one, or the detached chat window. */
export const HostWindowContext = createContext<Window>(window);

export const useHostWindow = (): Window => useContext(HostWindowContext);
