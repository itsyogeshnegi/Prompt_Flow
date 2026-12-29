import { getSessionFromCookies } from "@/lib/auth/session";
import { AppShell } from "./app-shell";

export async function AuthenticatedShell({ children }: { children: React.ReactNode }) {
  const session = await getSessionFromCookies();
  return (
    <AppShell userName={session?.name} userEmail={session?.email}>
      {children}
    </AppShell>
  );
}
