// TraceIQ Session and Theme Storage Service

const USER_KEY = 'traceiq_user';
const THEME_KEY = 'traceiq_theme';

export const getUser = () => {
  try {
    const data = localStorage.getItem(USER_KEY);
    if (data) {
      const parsed = JSON.parse(data);
      if (parsed && (parsed.email || parsed.firstName)) {
        return parsed;
      }
    }
  } catch (e) {
    console.error('Failed to parse user session:', e);
  }
  return null;
};

export const setUser = (userData) => {
  try {
    const firstName = userData.firstName?.trim() || 'Architect';
    const lastName = userData.lastName?.trim() || 'User';
    const initials = (
      (firstName[0] || 'T') + (lastName[0] || 'Q')
    ).toUpperCase();
    
    const session = {
      firstName,
      lastName,
      email: userData.email?.trim() || 'architect@traceiq.com',
      initials,
      authenticatedAt: new Date().toISOString()
    };
    localStorage.setItem(USER_KEY, JSON.stringify(session));
    return session;
  } catch (e) {
    console.error('Failed to save user session:', e);
    return null;
  }
};

export const logout = () => {
  try {
    localStorage.removeItem(USER_KEY);
    sessionStorage.clear();
  } catch (e) {
    console.error('Failed to clear session:', e);
  }
};

export const isAuthenticated = () => {
  try {
    const data = localStorage.getItem(USER_KEY);
    if (!data) return false;
    const parsed = JSON.parse(data);
    return !!(parsed && parsed.email);
  } catch {
    return false;
  }
};

export const getTheme = () => {
  try {
    return localStorage.getItem(THEME_KEY) || 'light';
  } catch {
    return 'light';
  }
};

export const setTheme = (theme) => {
  try {
    localStorage.setItem(THEME_KEY, theme);
  } catch (e) {
    console.error('Failed to save theme:', e);
  }
};
