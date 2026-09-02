'use client';

import { useSyncExternalStore } from 'react';
import type { User } from '@/types';
import { SEED_USERS } from '../seedData';

const STORAGE_KEY = 'rakshak.session.officer';

/**
 * The signed-in officer.
 *
 * Demo authentication resolves to one of the fixed personas; the officer id is
 * sent on every API call and the server re-derives identity from it. The client
 * never asserts permissions — it only remembers who is signed in.
 */

let currentUser: User = SEED_USERS[0];
let hydrated = false;
const listeners = new Set<() => void>();

function hydrate() {
  if (hydrated || typeof window === 'undefined') return;
  hydrated = true;
  const savedId = window.localStorage.getItem(STORAGE_KEY);
  const found = savedId ? SEED_USERS.find((user) => user.id === savedId) : undefined;
  if (found) currentUser = found;
}

function emit() {
  listeners.forEach((listener) => listener());
}

export function signIn(officerId: string): User {
  const user = SEED_USERS.find((candidate) => candidate.id === officerId) ?? SEED_USERS[0];
  currentUser = user;
  if (typeof window !== 'undefined') {
    window.localStorage.setItem(STORAGE_KEY, user.id);
  }
  emit();
  return user;
}

export function getCurrentUser(): User {
  hydrate();
  return currentUser;
}

function subscribe(listener: () => void) {
  hydrate();
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/**
 * The server snapshot is the first persona rather than the stored one: the
 * server cannot read localStorage, so returning anything else would produce a
 * hydration mismatch. The stored officer is applied on the client's first
 * subscription.
 */
export function useCurrentUser(): User {
  return useSyncExternalStore(subscribe, getCurrentUser, () => SEED_USERS[0]);
}
