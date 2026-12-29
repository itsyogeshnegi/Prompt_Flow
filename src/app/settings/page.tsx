import { getSessionFromCookies } from "@/lib/auth/session";
import { AuthenticatedShell } from "@/components/layout/authenticated-shell";
import { SettingsClient } from "@/components/settings/settings-client";

export const metadata = {
  title: "Settings",
};

export default async function SettingsPage() {
  const session = await getSessionFromCookies();
  return (
    <AuthenticatedShell>
      <SettingsClient initialName={session?.name} initialEmail={session?.email} />
    </AuthenticatedShell>
  );
}
