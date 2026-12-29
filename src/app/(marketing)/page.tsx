import Link from "next/link";
import { redirect } from "next/navigation";
import { getSessionFromCookies } from "@/lib/auth/session";
import {
  ArrowRight,
  Camera,
  Check,
  Download,
  FileText,
  FlipHorizontal2,
  Gauge,
  Mic,
  ShieldCheck,
  Smartphone,
  WifiOff,
  Share,
  PlusSquare,
  Bell,
} from "lucide-react";
import { Logo } from "@/components/layout/logo";
import { ThemeToggle } from "@/components/layout/theme-toggle";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { LandingDemo } from "@/components/marketing/landing-demo";

const FEATURES = [
  {
    icon: Gauge,
    title: "Silky 60fps Teleprompter",
    description:
      "Hardware-smooth requestAnimationFrame scrolling with adjustable speed, font size, line spacing, text width, alignment, and optional line focus.",
  },
  {
    icon: Camera,
    title: "Built-in Recording Studio",
    description:
      "Record directly with your phone's front or rear camera using native Web APIs. Dynamic 720p/1080p/4K and 24/30/60 FPS capability detection.",
  },
  {
    icon: FlipHorizontal2,
    title: "Lens-Aligned & Mirror Mode",
    description:
      "Keep scripts tucked right beneath your front camera for natural eye contact—or flip horizontally for physical glass teleprompter rigs.",
  },
  {
    icon: Mic,
    title: "Optional Voice Tracking",
    description:
      "Use Web Speech API voice-following where supported to match your speaking pace smoothly, with instant manual or speed-based fallback.",
  },
  {
    icon: FileText,
    title: "Distraction-Free Script Editor",
    description:
      "Folders, favourites, search, rich formatting, undo/redo, live word count, speaking duration estimates, autosave, and local draft recovery.",
  },
  {
    icon: WifiOff,
    title: "Offline-First IndexedDB",
    description:
      "Keep scripts and recordings available offline on your phone. Changes sync cleanly to MongoDB Atlas as soon as you're back online.",
  },
];

const STEPS = [
  {
    step: "01",
    title: "Write or paste your script",
    description:
      "Draft inside the clean editor or paste an existing outline. Word count and estimated speaking time calculate automatically.",
  },
  {
    step: "02",
    title: "Frame near the lens",
    description:
      "Choose your recording layout, adjust text size, overlay opacity, and reading speed—and preview your framing before you roll.",
  },
  {
    step: "03",
    title: "Record, review & download",
    description:
      "Hit record with an optional countdown, read naturally at your pace, then preview, rename, and save your video directly to your device.",
  },
];

export default async function LandingPage() {
  const session = await getSessionFromCookies();
  if (session) {
    redirect("/dashboard");
  }

  return (
    <div className="min-h-screen w-full max-w-full overflow-x-clip bg-background text-foreground">
      {/* Header */}
      <header className="sticky top-0 z-30 border-b border-border/80 bg-background/85 backdrop-blur-md pt-safe">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
          <Link href="/" className="focus-visible:outline-none">
            <Logo />
          </Link>
          <nav className="hidden items-center gap-6 text-sm text-muted-foreground md:flex">
            <a href="#features" className="hover:text-foreground transition-colors">
              Features
            </a>
            <a href="#demo" className="hover:text-foreground transition-colors">
              Studio Preview
            </a>
            <a href="#install" className="hover:text-foreground transition-colors">
              Install App
            </a>
            <a href="#pricing" className="hover:text-foreground transition-colors">
              Pricing
            </a>
          </nav>
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <ThemeToggle />
            <Button variant="ghost" size="sm" asChild className="hidden sm:inline-flex">
              <Link href="/login">Sign in</Link>
            </Button>
            <Button size="sm" asChild className="px-3 text-xs sm:px-3.5 sm:text-sm">
              <Link href="/signup">
                <span className="sm:hidden">Start</span>
                <span className="hidden sm:inline">Start Recording</span>
              </Link>
            </Button>
          </div>
        </div>
      </header>

      <main>
        {/* Hero */}
        <section className="mx-auto max-w-6xl px-4 pb-16 pt-16 sm:px-6 sm:pb-24 sm:pt-24">
          <div className="mx-auto max-w-3xl text-center">
            <Badge variant="secondary" className="mb-6">
              <Smartphone className="h-3.5 w-3.5 text-accent" />
              Installable PWA for iPhone, Android & Desktop
            </Badge>
            <h1 className="text-[2rem] leading-[1.12] font-semibold tracking-tight text-foreground sm:text-6xl sm:leading-[1.08]">
              Your Words. Your Camera. Your Moment.
            </h1>
            <p className="mx-auto mt-6 max-w-2xl text-base leading-relaxed text-muted-foreground sm:text-lg">
              A smarter teleprompter for creators who want to record confidently, naturally, and
              without memorizing scripts.
            </p>
            <div className="mt-9 flex flex-col items-center justify-center gap-3 sm:flex-row">
              <Button size="lg" asChild className="w-full sm:w-auto">
                <Link href="/studio">
                  Start Recording
                  <ArrowRight className="h-4 w-4" />
                </Link>
              </Button>
              <Button size="lg" variant="secondary" asChild className="w-full sm:w-auto">
                <a href="#features">Explore Features</a>
              </Button>
            </div>
            <p className="mt-5 text-xs text-muted-foreground">
              100% browser-native · No AI gimmicks · Private local-first video storage
            </p>
          </div>
        </section>

        {/* Interactive Demo */}
        <section id="demo" className="mx-auto max-w-5xl px-4 pb-20 sm:px-6 sm:pb-28">
          <div className="mb-6 text-center">
            <p className="text-xs font-medium uppercase tracking-widest text-accent">
              Camera Recording Studio
            </p>
            <h2 className="mt-2 text-2xl font-semibold tracking-tight sm:text-3xl">
              Three flexible layouts built for eye contact
            </h2>
            <p className="mx-auto mt-2 max-w-xl text-sm text-muted-foreground">
              Switch between floating script overlay, split view, or full-screen teleprompter mode
              without leaving the camera.
            </p>
          </div>
          <LandingDemo />
        </section>

        {/* Product Intro / Features */}
        <section id="features" className="border-t border-border py-20 sm:py-28">
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <div className="max-w-2xl">
              <p className="text-xs font-medium uppercase tracking-widest text-accent">
                Everything you need
              </p>
              <h2 className="mt-2 text-2xl font-semibold tracking-tight sm:text-4xl">
                Built like a quiet, dependable creator studio
              </h2>
              <p className="mt-3 text-muted-foreground">
                PromptFlow strips away clutter so you can focus on pacing, delivery, and recording
                in a single take.
              </p>
            </div>
            <div className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {FEATURES.map((feature) => {
                const Icon = feature.icon;
                return (
                  <div
                    key={feature.title}
                    className="rounded-2xl border border-border bg-surface p-6 transition-colors hover:border-border-strong"
                  >
                    <div className="mb-4 flex h-10 w-10 items-center justify-center rounded-xl border border-border bg-surface-secondary text-accent">
                      <Icon className="h-5 w-5" />
                    </div>
                    <h3 className="text-base font-semibold text-foreground">{feature.title}</h3>
                    <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                      {feature.description}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* How it works */}
        <section className="border-t border-border py-20 sm:py-28">
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <div className="text-center">
              <p className="text-xs font-medium uppercase tracking-widest text-accent">
                How it works
              </p>
              <h2 className="mt-2 text-2xl font-semibold tracking-tight sm:text-4xl">
                From draft to finished take in minutes
              </h2>
            </div>
            <div className="mt-12 grid gap-6 md:grid-cols-3">
              {STEPS.map((item) => (
                <div
                  key={item.step}
                  className="rounded-2xl border border-border bg-surface p-6"
                >
                  <span className="font-mono text-xs font-medium text-accent">{item.step}</span>
                  <h3 className="mt-3 text-lg font-semibold text-foreground">{item.title}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                    {item.description}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* PWA Installation Info */}
        <section id="install" className="border-t border-border py-20 sm:py-28">
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <div className="grid gap-8 lg:grid-cols-2 lg:items-center">
              <div>
                <Badge variant="default" className="mb-4">
                  <Download className="h-3.5 w-3.5" />
                  Progressive Web App
                </Badge>
                <h2 className="text-2xl font-semibold tracking-tight sm:text-4xl">
                  Installs cleanly on iPhone & Android
                </h2>
                <p className="mt-3 text-muted-foreground">
                  No app store wait or massive downloads. Launch PromptFlow full-screen from your
                  Home Screen with offline script access and optional studio reminders.
                </p>
                <div className="mt-6 space-y-3 text-sm text-muted-foreground">
                  <div className="flex items-center gap-2.5">
                    <ShieldCheck className="h-4 w-4 text-success shrink-0" />
                    <span>Recordings stay private on your device by default</span>
                  </div>
                  <div className="flex items-center gap-2.5">
                    <WifiOff className="h-4 w-4 text-success shrink-0" />
                    <span>Previously saved scripts open offline via IndexedDB</span>
                  </div>
                  <div className="flex items-center gap-2.5">
                    <Bell className="h-4 w-4 text-success shrink-0" />
                    <span>Optional Web Push notifications — only when you opt in</span>
                  </div>
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="rounded-2xl border border-border bg-surface p-5">
                  <h3 className="text-sm font-semibold text-foreground">On iPhone (Safari)</h3>
                  <ol className="mt-3 space-y-2.5 text-xs leading-relaxed text-muted-foreground">
                    <li className="flex gap-2">
                      <span className="font-mono text-accent">1.</span>
                      Open PromptFlow in Safari.
                    </li>
                    <li className="flex gap-2">
                      <span className="font-mono text-accent">2.</span>
                      <span>
                        Tap <strong className="text-foreground">Share</strong>{" "}
                        <Share className="inline h-3.5 w-3.5" />.
                      </span>
                    </li>
                    <li className="flex gap-2">
                      <span className="font-mono text-accent">3.</span>
                      <span>
                        Choose <strong className="text-foreground">Add to Home Screen</strong>{" "}
                        <PlusSquare className="inline h-3.5 w-3.5" />.
                      </span>
                    </li>
                    <li className="flex gap-2">
                      <span className="font-mono text-accent">4.</span>
                      Tap <strong className="text-foreground">Add</strong> to finish.
                    </li>
                  </ol>
                </div>
                <div className="rounded-2xl border border-border bg-surface p-5">
                  <h3 className="text-sm font-semibold text-foreground">
                    On Android & Desktop
                  </h3>
                  <ol className="mt-3 space-y-2.5 text-xs leading-relaxed text-muted-foreground">
                    <li className="flex gap-2">
                      <span className="font-mono text-accent">1.</span>
                      Open PromptFlow in Chrome or Edge.
                    </li>
                    <li className="flex gap-2">
                      <span className="font-mono text-accent">2.</span>
                      Click the <strong className="text-foreground">Install App</strong> banner.
                    </li>
                    <li className="flex gap-2">
                      <span className="font-mono text-accent">3.</span>
                      Confirm installation in the browser prompt.
                    </li>
                    <li className="flex gap-2">
                      <span className="font-mono text-accent">4.</span>
                      Launch from your app drawer or dock.
                    </li>
                  </ol>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Pricing */}
        <section id="pricing" className="border-t border-border py-20 sm:py-28">
          <div className="mx-auto max-w-4xl px-4 sm:px-6">
            <div className="text-center">
              <p className="text-xs font-medium uppercase tracking-widest text-accent">Pricing</p>
              <h2 className="mt-2 text-2xl font-semibold tracking-tight sm:text-4xl">
                Simple and creator-friendly
              </h2>
              <p className="mt-2 text-sm text-muted-foreground">
                Start free today. Optional cloud storage tiers are planned for future releases.
              </p>
            </div>
            <div className="mt-12 grid gap-5 md:grid-cols-2">
              <div className="flex flex-col rounded-2xl border border-accent/40 bg-surface p-7">
                <div className="flex items-center justify-between">
                  <h3 className="text-lg font-semibold">Creator</h3>
                  <Badge variant="default">Current</Badge>
                </div>
                <div className="mt-4 flex items-baseline gap-1">
                  <span className="text-4xl font-semibold tracking-tight">$0</span>
                  <span className="text-sm text-muted-foreground">/ forever</span>
                </div>
                <p className="mt-2 text-sm text-muted-foreground">
                  Everything you need to write scripts, run the teleprompter, and record locally.
                </p>
                <ul className="mt-6 space-y-2.5 text-sm text-foreground">
                  {[
                    "Unlimited scripts & folders",
                    "Full-screen & mirror teleprompter",
                    "Optional Web Speech voice tracking",
                    "Camera recording studio (up to device max)",
                    "Local IndexedDB offline storage",
                    "Installable iPhone & Android PWA",
                  ].map((item) => (
                    <li key={item} className="flex items-center gap-2.5">
                      <Check className="h-4 w-4 text-success shrink-0" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
                <Button className="mt-8 w-full" asChild>
                  <Link href="/signup">Create Free Account</Link>
                </Button>
              </div>

              <div className="flex flex-col rounded-2xl border border-border bg-surface p-7">
                <div className="flex items-center justify-between">
                  <h3 className="text-lg font-semibold">Studio Cloud</h3>
                  <Badge variant="secondary">Planned</Badge>
                </div>
                <div className="mt-4 flex items-baseline gap-1">
                  <span className="text-4xl font-semibold tracking-tight">TBD</span>
                  <span className="text-sm text-muted-foreground">/ optional</span>
                </div>
                <p className="mt-2 text-sm text-muted-foreground">
                  Designed for teams and high-volume creators wanting managed video backups.
                </p>
                <ul className="mt-6 space-y-2.5 text-sm text-muted-foreground">
                  {[
                    "Everything in Creator",
                    "Encrypted cloud video library",
                    "Cross-device take sync",
                    "Shared team script folders",
                    "Version history & archive",
                  ].map((item) => (
                    <li key={item} className="flex items-center gap-2.5">
                      <Check className="h-4 w-4 text-muted-foreground shrink-0" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
                <Button variant="secondary" className="mt-8 w-full" asChild>
                  <Link href="/signup">Start with Creator Free</Link>
                </Button>
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="border-t border-border py-10 pb-safe">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-4 px-4 sm:flex-row sm:px-6">
          <Logo />
          <p className="text-xs text-muted-foreground">
            PromptFlow · Your Words. Your Camera. Your Moment.
          </p>
          <div className="flex items-center gap-5 text-xs text-muted-foreground">
            <Link href="/login" className="hover:text-foreground">
              Sign in
            </Link>
            <Link href="/signup" className="hover:text-foreground">
              Sign up
            </Link>
            <Link href="/studio" className="hover:text-foreground">
              Studio
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
