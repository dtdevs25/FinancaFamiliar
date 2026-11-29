// Authentication hook for traditional email/password auth - based on blueprint:javascript_auth_all_persistance
import { useContext } from "react";
import { AuthContext } from "@/contexts/AuthContext";

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return context;
}

// Legacy compatibility for existing code
export function useUserId(): string | null {
  const { user } = useAuth();
  return user?.id != null ? String(user.id) : null;
}

export function useRequireAuth() {
  const auth = useAuth();
  return auth;
}

// For backward compatibility with existing components
export interface AuthUser {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  profileImageUrl?: string | null;
}