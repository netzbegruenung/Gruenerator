'use client';

/**
 * Der Besuch: beim Start und bei Rückkehr einmal am Berliner Tag den Friends
 * Bescheid sagen, damit Groala das Briefing gleich schreibt. Die Antwort kommt
 * erst nach dem Lauf (bis etwa 30 s) — nichts wartet darauf. Im Browser löst
 * der sichtbar gewordene Tab aus; die App ruft `requestFriendVisit` über
 * `AppState`.
 */
import { getContractsClient } from '@gruenerator/shared/api';
import { FRIENDS_LIST_KEY } from '@gruenerator/shared/hooks';
import { QueryClientContext } from '@tanstack/react-query';
import { useContext, useEffect } from 'react';

import { hasFriends } from '../lib/instanceState';
import { requestThreadListReload } from '../runtime/threadListReload';

const STORAGE_KEY = 'gruenerator.friendVisit.day';

let memoryDay: string | null = null;
let inFlight = false;
let askAgain = false;
const postedListeners = new Set<() => void>();

function berlinDay(): string {
  try {
    return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Berlin' }).format(new Date());
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

function readVisitedDay(): string | null {
  try {
    return globalThis.localStorage?.getItem(STORAGE_KEY) ?? memoryDay;
  } catch {
    return memoryDay;
  }
}

function writeVisitedDay(day: string): void {
  memoryDay = day;
  try {
    globalThis.localStorage?.setItem(STORAGE_KEY, day);
  } catch {
    // Ohne Speicher gilt die Merkzeile im Modul für diese Sitzung.
  }
}

function forgetVisitedDay(): void {
  memoryDay = null;
  try {
    globalThis.localStorage?.removeItem(STORAGE_KEY);
  } catch {
    // Ohne Speicher reicht die Merkzeile im Modul.
  }
}

async function visit(): Promise<void> {
  const day = berlinDay();
  if (!hasFriends() || inFlight || readVisitedDay() === day) return;
  inFlight = true;
  try {
    const res = await getContractsClient().friends.visit();
    // `too_early`: nicht abhaken, der nächste Start fragt wieder.
    if (res.status !== 200 || res.body.status === 'too_early') return;
    writeVisitedDay(day);
    if (res.body.status !== 'posted') return;
    requestThreadListReload();
    postedListeners.forEach((listener) => listener());
  } catch {
    // Der Besuch hält die App nie auf.
  } finally {
    inFlight = false;
    if (askAgain) {
      askAgain = false;
      forgetVisitedDay();
      void visit();
    }
  }
}

/** Fragt, falls heute noch nicht gefragt wurde. */
export function requestFriendVisit(): void {
  void visit();
}

/** Fragt sofort, auch wenn heute schon gefragt wurde — nach dem Einschalten. */
export function requestFriendVisitNow(): void {
  // Ein laufender Besuch kennt die neue Einstellung nicht: danach noch einmal.
  if (inFlight) {
    askAgain = true;
    return;
  }
  forgetVisitedDay();
  void visit();
}

export function useFriendVisit(): void {
  // Ohne react-query gibt es keine Friends-Liste, die neu geladen werden müsste.
  const queryClient = useContext(QueryClientContext);

  useEffect(() => {
    if (!queryClient) return;
    const reload = () => void queryClient.invalidateQueries({ queryKey: FRIENDS_LIST_KEY });
    postedListeners.add(reload);
    return () => void postedListeners.delete(reload);
  }, [queryClient]);

  useEffect(() => {
    requestFriendVisit();
    if (typeof document === 'undefined') return;
    const onVisibility = () => {
      if (document.visibilityState === 'visible') requestFriendVisit();
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, []);
}
