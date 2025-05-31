import React, { createContext, useContext, useState, useEffect, ReactNode } from 'react';
import { User } from '@/types/api';
import apiClient from '@/lib/api';

interface AuthContextType {
  user: User | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  login: (username: string, password: string) => Promise<void>;
  register: (username: string, email: string, password: string) => Promise<void>;
  logout: () => void;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function useAuth() {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}

interface AuthProviderProps {
  children: ReactNode;
}

// Helper functions for user data storage
const USER_STORAGE_KEY = 'auth_user';

interface StoredUserData {
  user: User;
  expiry: number;
}

const storeUser = (user: User): void => {
  const expiry = Date.now() + (24 * 60 * 60 * 1000); // 24 hours from now (matching cookie expiry)
  const data: StoredUserData = { user, expiry };
  localStorage.setItem(USER_STORAGE_KEY, JSON.stringify(data));
};

const getStoredUser = (): User | null => {
  try {
    const stored = localStorage.getItem(USER_STORAGE_KEY);
    if (!stored) return null;

    const data: StoredUserData = JSON.parse(stored);

    // Check if data has expired
    if (Date.now() > data.expiry) {
      clearStoredUser();
      return null;
    }

    return data.user;
  } catch (error) {
    console.error('Error parsing stored user:', error);
    clearStoredUser();
    return null;
  }
};

const clearStoredUser = (): void => {
  localStorage.removeItem(USER_STORAGE_KEY);
};

export function AuthProvider({ children }: AuthProviderProps) {
  const [user, setUser] = useState<User | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const isAuthenticated = isLoading ? false : (!!user && apiClient.isAuthenticated());

  useEffect(() => {
    // Check if user is authenticated on app start
    const checkAuth = async () => {
      if (apiClient.isAuthenticated()) {
        try {
          // Validate the token with a health check
          await apiClient.health();

          // If token is valid, get stored user data
          const storedUser = getStoredUser();
          if (storedUser) {
            setUser(storedUser);
          } else {
            // Token is valid but no user data stored - this shouldn't happen
            // Clear the token and redirect to login
            apiClient.clearAllAuthData();
            setUser(null);
          }
        } catch (error) {
          // Token is invalid, clear everything
          console.log('Health check failed - clearing auth data');
          apiClient.clearAllAuthData();
          setUser(null);
        }
      } else {
        // No token, make sure user data is also cleared
        clearStoredUser();
        setUser(null);
      }
      setIsLoading(false);
    };

    checkAuth();
  }, []);

  const login = async (username: string, password: string) => {
    setIsLoading(true);
    try {
      const response = await apiClient.login({ username, password });
      if (response.success && response.user) {
        setUser(response.user);
        storeUser(response.user); // Store user data in localStorage
      } else {
        throw new Error(response.message || 'Login failed');
      }
    } finally {
      setIsLoading(false);
    }
  };

  const register = async (username: string, email: string, password: string) => {
    setIsLoading(true);
    try {
      const response = await apiClient.register({ username, email, password });
      if (response.success && response.user) {
        setUser(response.user);
        storeUser(response.user); // Store user data in localStorage
      } else {
        throw new Error(response.message || 'Registration failed');
      }
    } finally {
      setIsLoading(false);
    }
  };

  const logout = () => {
    apiClient.clearAllAuthData();
    setUser(null);
  };

  const value: AuthContextType = {
    user,
    isAuthenticated,
    isLoading,
    login,
    register,
    logout,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
} 