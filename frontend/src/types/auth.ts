export type UserRole = "owner" | "security_admin";

export interface UserProfile {
  id: string;
  email: string;
  full_name: string;
  role: UserRole;
  created_at?: string;
}

export interface AuthResponse {
  user: UserProfile;
  csrf_token: string;
}

export interface LogoutResponse {
  status: string;
}

export interface ApiErrorDetail {
  code: string;
  message: string;
}

export interface RegisterPayload {
  full_name: string;
  email: string;
  password: string;
}

export interface LoginPayload {
  email: string;
  password: string;
}
