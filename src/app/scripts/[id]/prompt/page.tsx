import { StandalonePrompter } from "@/components/teleprompter/standalone-prompter";

export const metadata = {
  title: "Teleprompter",
};

export default async function ScriptPrompterPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <StandalonePrompter scriptId={id} />;
}
