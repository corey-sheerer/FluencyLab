import { SignInPanel, type SignInBackLink } from "@/domains/auth/components/SignInPanel";

export interface LoginPageProps {
  redirect?: string;
  contextLabel?: string | null;
  backLink?: SignInBackLink | null;
}

export function LoginPage({ redirect, contextLabel, backLink }: LoginPageProps) {
  return (
    <div className="flex min-h-[calc(100dvh-4rem)] items-center justify-center px-4 py-6">
      <SignInPanel redirect={redirect} contextLabel={contextLabel} backLink={backLink} />
    </div>
  );
}
