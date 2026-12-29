import { AuthenticatedShell } from "@/components/layout/authenticated-shell";
import { ScriptEditor } from "@/components/scripts/script-editor";

export const metadata = {
  title: "Edit Script",
};

export default async function EditScriptPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return (
    <AuthenticatedShell>
      <ScriptEditor scriptId={id} />
    </AuthenticatedShell>
  );
}
