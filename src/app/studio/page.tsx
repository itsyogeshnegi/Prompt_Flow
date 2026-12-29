import { Suspense } from "react";
import { Loader2 } from "lucide-react";
import { CameraStudio } from "@/components/studio/camera-studio";

export const metadata = {
  title: "Recording Studio",
};

export default function StudioPage() {
  return (
    <Suspense
      fallback={
        <div className="flex h-dvh w-screen items-center justify-center bg-[#09090B] text-zinc-400">
          <Loader2 className="h-6 w-6 animate-spin" />
        </div>
      }
    >
      <CameraStudio />
    </Suspense>
  );
}
