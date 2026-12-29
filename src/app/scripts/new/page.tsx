import { AuthenticatedShell } from "@/components/layout/authenticated-shell";
import { ScriptEditor } from "@/components/scripts/script-editor";

export const metadata = {
  title: "New Script",
};

export default function NewScriptPage() {
  return (
    <AuthenticatedShell>
      <ScriptEditor />
    </AuthenticatedShell>
  );
}
