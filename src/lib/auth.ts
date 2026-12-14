export type LocalUser = {
  id: string;
  email: string;
  name?: string;
  created_at: string;
};

export type LocalSession = {
  user: LocalUser;
  token: string;
};

type AuthListener = (
  event: "SIGNED_IN" | "SIGNED_OUT" | "USER_UPDATED",
  session: LocalSession | null,
) => void;

const SESSION_KEY = "shark_board_session";
const USERS_KEY = "shark_board_users";

function getStorage(): Storage | null {
  if (typeof window === "undefined") return null;
  return window.localStorage;
}

const listeners = new Set<AuthListener>();

function notify(event: "SIGNED_IN" | "SIGNED_OUT" | "USER_UPDATED", session: LocalSession | null) {
  for (const listener of listeners) {
    try {
      listener(event, session);
    } catch (e) {
      console.error("Auth listener error:", e);
    }
  }
}

export const localAuth = {
  getUser: async (): Promise<{ data: { user: LocalUser | null }; error: null }> => {
    const session = localAuth.getCurrentSession();
    return { data: { user: session?.user ?? null }, error: null };
  },

  getSession: async (): Promise<{ data: { session: LocalSession | null }; error: null }> => {
    return { data: { session: localAuth.getCurrentSession() }, error: null };
  },

  getCurrentSession: (): LocalSession | null => {
    const storage = getStorage();
    if (!storage) return null;
    try {
      const raw = storage.getItem(SESSION_KEY);
      return raw ? (JSON.parse(raw) as LocalSession) : null;
    } catch {
      return null;
    }
  },

  onAuthStateChange: (callback: AuthListener) => {
    listeners.add(callback);
    return {
      data: {
        subscription: {
          unsubscribe: () => {
            listeners.delete(callback);
          },
        },
      },
    };
  },

  signInWithPassword: async ({
    email,
    password,
  }: {
    email: string;
    password?: string;
  }): Promise<{ data: { user: LocalUser; session: LocalSession }; error: Error | null }> => {
    const trimmedEmail = email.trim().toLowerCase();
    if (!trimmedEmail) throw new Error("Email is required");

    const storage = getStorage();
    let user: LocalUser = {
      id: "usr_" + trimmedEmail.replace(/[^a-z0-9]/g, "_"),
      email: trimmedEmail,
      // split() always yields at least one element; ?? only satisfies noUncheckedIndexedAccess.
      name: trimmedEmail.split("@")[0] ?? "",
      created_at: new Date().toISOString(),
    };

    if (storage) {
      try {
        const rawUsers = storage.getItem(USERS_KEY);
        const users: Record<string, { user: LocalUser; password?: string }> = rawUsers
          ? JSON.parse(rawUsers)
          : {};
        if (users[trimmedEmail]) {
          user = users[trimmedEmail].user;
        } else {
          users[trimmedEmail] = password === undefined ? { user } : { user, password };
          storage.setItem(USERS_KEY, JSON.stringify(users));
        }
      } catch {
        // storage error fallback
      }
    }

    const session: LocalSession = {
      user,
      token: "tok_" + Date.now(),
    };

    if (storage) {
      storage.setItem(SESSION_KEY, JSON.stringify(session));
    }
    notify("SIGNED_IN", session);
    return { data: { user, session }, error: null };
  },

  signUp: async ({
    email,
    password,
  }: {
    email: string;
    password?: string;
  }): Promise<{ data: { user: LocalUser; session: LocalSession }; error: Error | null }> => {
    return localAuth.signInWithPassword(password === undefined ? { email } : { email, password });
  },

  signInAsGuest: async (): Promise<{
    data: { user: LocalUser; session: LocalSession };
    error: Error | null;
  }> => {
    return localAuth.signInWithPassword({ email: "guest@sharkboard.sea" });
  },

  signOut: async (): Promise<{ error: null }> => {
    const storage = getStorage();
    if (storage) {
      storage.removeItem(SESSION_KEY);
    }
    notify("SIGNED_OUT", null);
    return { error: null };
  },

  resetPasswordForEmail: async (
    _email: string,
    _options?: { redirectTo?: string },
  ): Promise<{ error: null }> => {
    return { error: null };
  },

  updateUser: async ({
    password,
  }: {
    password?: string;
  }): Promise<{ data: { user: LocalUser | null }; error: null }> => {
    const session = localAuth.getCurrentSession();
    if (!session) return { data: { user: null }, error: null };
    const storage = getStorage();
    if (storage) {
      try {
        const rawUsers = storage.getItem(USERS_KEY);
        const users: Record<string, { user: LocalUser; password?: string }> = rawUsers
          ? JSON.parse(rawUsers)
          : {};
        const entry = users[session.user.email];
        if (entry) {
          if (password === undefined) delete entry.password;
          else entry.password = password;
          storage.setItem(USERS_KEY, JSON.stringify(users));
        }
      } catch {
        // ignore
      }
    }
    notify("USER_UPDATED", session);
    return { data: { user: session.user }, error: null };
  },
};
