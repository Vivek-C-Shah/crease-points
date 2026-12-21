import { useQueryClient } from "@tanstack/react-query";
import * as SecureStore from "expo-secure-store";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { Platform } from "react-native";

import { api, setToken, setUnauthorizedHandler } from "./api";
import type { User } from "./schemas";

const TOKEN_KEY = "creasepoints.token";
const PENDING_INVITE_KEY = "creasepoints.pendingInvite";

// SecureStore has no web implementation; fall back to localStorage so `expo start --web` works for dev.
const store = {
  get: (k: string) =>
    Platform.OS === "web" ? Promise.resolve(globalThis.localStorage?.getItem(k) ?? null) : SecureStore.getItemAsync(k),
  set: (k: string, v: string) =>
    Platform.OS === "web" ? Promise.resolve(globalThis.localStorage?.setItem(k, v)) : SecureStore.setItemAsync(k, v),
  del: (k: string) =>
    Platform.OS === "web" ? Promise.resolve(globalThis.localStorage?.removeItem(k)) : SecureStore.deleteItemAsync(k),
};

type AuthState = {
  ready: boolean;
  user: User | null;
  signIn: (token: string, user: User) => Promise<void>;
  signOut: () => Promise<void>;
  setUser: (u: User) => void;
  /** Invite opened before sign-in; accepted right after. */
  pendingInvite: string | null;
  setPendingInvite: (token: string | null) => Promise<void>;
};

const Ctx = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const qc = useQueryClient();
  const [ready, setReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [pendingInvite, setPending] = useState<string | null>(null);

  const signOut = useCallback(async () => {
    setToken(null);
    await store.del(TOKEN_KEY);
    setUser(null);
    qc.clear();
  }, [qc]);

  useEffect(() => {
    setUnauthorizedHandler(() => void signOut());
    (async () => {
      try {
        const [t, inv] = await Promise.all([store.get(TOKEN_KEY), store.get(PENDING_INVITE_KEY)]);
        setPending(inv);
        if (t) {
          setToken(t);
          setUser(await api.me());
        }
      } catch {
        // Expired or revoked token, or server unreachable: start signed out.
        setToken(null);
      } finally {
        setReady(true);
      }
    })();
    return () => setUnauthorizedHandler(null);
  }, [signOut]);

  const value = useMemo<AuthState>(
    () => ({
      ready,
      user,
      setUser,
      signOut,
      signIn: async (t, u) => {
        setToken(t);
        await store.set(TOKEN_KEY, t);
        setUser(u);
      },
      pendingInvite,
      setPendingInvite: async (t) => {
        setPending(t);
        if (t) await store.set(PENDING_INVITE_KEY, t);
        else await store.del(PENDING_INVITE_KEY);
      },
    }),
    [ready, user, signOut, pendingInvite],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAuth(): AuthState {
  const v = useContext(Ctx);
  if (!v) throw new Error("useAuth outside AuthProvider");
  return v;
}
