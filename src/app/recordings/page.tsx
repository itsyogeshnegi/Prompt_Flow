import { Suspense } from "react";
import { AuthenticatedShell } from "@/components/layout/authenticated-shell";
import { RecordingsClient } from "@/components/recordings/recordings-client";

export const metadata = {
  title: "Recordings",
};

export default function RecordingsPage() {
  return (
    <AuthenticatedShell>
      <Suspense fallback={null}>
        <RecordingsClient />
      </Suspense>
    </AuthenticatedShell>
  );
}
