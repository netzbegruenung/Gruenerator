import { createContext, useContext } from 'react';

/** Das Board steht in einer anderen Seite (Projekt → Aufgaben) und übernimmt deren ruhigen Stil. */
export const BoardEmbedContext = createContext(false);

export const useBoardEmbedded = () => useContext(BoardEmbedContext);
