import { getSessionFromCookies } from "@/lib/auth/session";
import { AuthenticatedShell } from "@/components/layout/authenticated-shell";
import { DashboardClient } from "@/components/dashboard/dashboard-client";

export const metadata = {
  title: "Dashboard",
};

export default async function DashboardPage() {
  const session = await getSessionFromCookies();
  return (
    <AuthenticatedShell>
      <DashboardClient userName={session?.name} />
    </AuthenticatedShell>
  );
}
