import Link from "next/link";
import { Logo } from "@/components/layout/logo";
import { ThemeToggle } from "@/components/layout/theme-toggle";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col bg-background text-foreground">
      <header className="flex h-16 items-center justify-between px-4 sm:px-6 pt-safe">
        <Link href="/">
          <Logo />
        </Link>
        <ThemeToggle />
      </header>
      <main className="flex flex-1 items-center justify-center px-4 pb-[calc(env(safe-area-inset-bottom,0px)+2rem)] pt-2">
        <div className="w-full max-w-[400px]">{children}</div>
      </main>
    </div>
  );
}
