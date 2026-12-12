import Link from "next/link";
import { Logo } from "@/components/logo";
import { LocaleSwitcher } from "@/components/preferences";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col px-5 pt-[max(1.25rem,env(safe-area-inset-top))] pb-8">
      <header className="mx-auto flex w-full max-w-md items-center justify-between">
        <Link href="/" aria-label="NIS Pulse">
          <Logo />
        </Link>
        <LocaleSwitcher compact />
      </header>
      <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center py-10">{children}</main>
    </div>
  );
}
