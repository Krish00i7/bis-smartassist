import { useCallback, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { useAppState } from '../context/AppStateContext';

/**
 * Signs the user out of Supabase Auth and clears local preview data.
 * The route guard then sends the user to the login screen.
 */
export function useLogout() {
  const { signOut } = useAuth();
  const { resetLocalData } = useAppState();
  const [loggingOut, setLoggingOut] = useState(false);

  const logout = useCallback(async (): Promise<string | null> => {
    if (loggingOut) return null;
    setLoggingOut(true);
    const { error } = await signOut();
    setLoggingOut(false);
    if (error) return error;
    resetLocalData();
    return null;
  }, [loggingOut, signOut, resetLocalData]);

  return { logout, loggingOut };
}
