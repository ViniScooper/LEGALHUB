import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { api, TOKEN_KEY } from '../services/api';

export const AuthContext = createContext(null);

function extractAuthPayload(res) {
  if (!res || typeof res !== 'object') return { user: null, firm: null, token: null };
  const user = res.user || null;
  const firm = res.firm || user?.firm || null;
  const token = res.token || null;
  return { user, firm, token };
}

export function AuthProvider({ children }) {
  const [token, setToken] = useState(() => {
    try {
      return localStorage.getItem(TOKEN_KEY) || null;
    } catch {
      return null;
    }
  });
  const [user, setUser] = useState(null);
  const [firm, setFirm] = useState(null);
  const [loading, setLoading] = useState(() => {
    try {
      return Boolean(localStorage.getItem(TOKEN_KEY));
    } catch {
      return false;
    }
  });
  const hydratedRef = useRef(false);

  const persistSession = useCallback((nextToken, nextUser, nextFirm) => {
    setToken(nextToken);
    setUser(nextUser);
    setFirm(nextFirm);
    try {
      if (nextToken) {
        localStorage.setItem(TOKEN_KEY, nextToken);
      } else {
        localStorage.removeItem(TOKEN_KEY);
      }
    } catch {
      // ignore storage errors
    }
  }, []);

  const logout = useCallback(() => {
    persistSession(null, null, null);
  }, [persistSession]);

  useEffect(() => {
    if (hydratedRef.current) return;
    hydratedRef.current = true;

    let active = true;

    async function hydrateSession() {
      if (!token) {
        setLoading(false);
        return;
      }
      setLoading(true);
      try {
        const res = await api.me();
        if (!active) return;
        const { user: meUser, firm: meFirm } = extractAuthPayload(res);
        setUser(meUser || (res && res.email ? res : null));
        setFirm(meFirm);
      } catch {
        if (!active) return;
        persistSession(null, null, null);
      } finally {
        if (active) setLoading(false);
      }
    }

    hydrateSession();

    return () => {
      active = false;
    };
  }, [token, persistSession]);

  useEffect(() => {
    const handleUnauthorized = () => {
      logout();
    };
    window.addEventListener('legalhub:unauthorized', handleUnauthorized);
    return () => window.removeEventListener('legalhub:unauthorized', handleUnauthorized);
  }, [logout]);

  const login = useCallback(
    async (email, password) => {
      const res = await api.login(email, password);
      const { user: nextUser, firm: nextFirm, token: nextToken } = extractAuthPayload(res);
      if (!nextToken) {
        throw new Error('Token de autenticação não retornado pelo servidor.');
      }
      persistSession(nextToken, nextUser, nextFirm);
      setLoading(false);
      return { user: nextUser, firm: nextFirm, token: nextToken };
    },
    [persistSession]
  );

  const register = useCallback(
    async (payload) => {
      const res = await api.register(payload);
      const { user: nextUser, firm: nextFirm, token: nextToken } = extractAuthPayload(res);
      if (!nextToken) {
        throw new Error('Token de autenticação não retornado pelo servidor.');
      }
      persistSession(nextToken, nextUser, nextFirm);
      setLoading(false);
      return { user: nextUser, firm: nextFirm, token: nextToken };
    },
    [persistSession]
  );

  const value = useMemo(
    () => ({
      user,
      firm,
      token,
      loading,
      login,
      register,
      logout,
      isAuthenticated: Boolean(token && user),
    }),
    [user, firm, token, loading, login, register, logout]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth deve ser usado dentro de <AuthProvider>');
  }
  return ctx;
}

export default AuthProvider;
