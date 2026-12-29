import { AuthenticatedShell } from "@/components/layout/authenticated-shell";
import { ScriptsListClient } from "@/components/scripts/scripts-list-client";

export const metadata = {
  title: "Scripts",
};

export default function ScriptsPage() {
  return (
    <AuthenticatedShell>
      <ScriptsListClient />
    </AuthenticatedShell>
  );
}
