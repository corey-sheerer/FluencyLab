export interface AuthUser {
  readonly uid: string;
  readonly email: string | null;
  readonly displayName: string | null;
  readonly photoURL: string | null;
}

export type AuthStatus = "initializing" | "authenticated" | "unauthenticated";

export type AuthErrorCode =
  | "popup_closed"
  | "popup_blocked"
  | "webview_disallowed"
  | "network_error"
  | "unauthorized"
  | "not_configured"
  | "unknown";

export class AuthError extends Error {
  readonly code: AuthErrorCode;

  constructor(code: AuthErrorCode, message: string, options?: ErrorOptions) {
    super(message, options);
    Object.setPrototypeOf(this, new.target.prototype);
    this.name = "AuthError";
    this.code = code;
  }
}

export interface GetIdTokenOptions {
  forceRefresh?: boolean;
}

export interface SignInOptions {
  mode?: "popup" | "redirect";
}

export interface AuthAdapter {
  readonly isEmulator?: boolean;
  subscribe(callback: (user: AuthUser | null) => void): () => void;
  getIdToken(options?: GetIdTokenOptions): Promise<string | null>;
  signInWithGoogle(options?: SignInOptions): Promise<void>;
  consumeRedirectResult(): Promise<void>;
  signOut(): Promise<void>;
}
