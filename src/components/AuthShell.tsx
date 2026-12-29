import Link from "next/link";
import InstallRepmark from "@/components/InstallRepmark";
import RepmarkBrand from "@/components/RepmarkBrand";
import ThemeToggle from "@/components/ThemeToggle";

export default function AuthShell({ children }: { children: React.ReactNode }) {
  return <div className="min-h-screen grid lg:grid-cols-[1.1fr_1fr]">
    <aside className="gym-photo-panel hidden lg:flex flex-col justify-between p-12 xl:p-16 bg-[linear-gradient(180deg,#0d0e10c9,#0d0e1020,#0d0e10e8),url('/gym-bg.webp')] bg-cover bg-center">
      <Link href="/signin" className="gym-brand"><RepmarkBrand className="w-52"/></Link>
      <div className="max-w-lg"><h2 className="text-5xl xl:text-6xl font-black tracking-tight leading-tight">Train with a plan.<br/><span className="text-orange-400">Build your strength.</span></h2><p className="text-zinc-300 mt-5 text-lg">Live exercise tracking, personalized plans and nutrition in one workspace.</p></div>
    </aside>
    <section className="gym-auth-surface grid place-items-center px-5 py-6 sm:px-8 sm:py-12"><div className="gym-auth-panel w-full max-w-[430px]"><div className="mb-6 flex justify-between items-center gap-3 lg:justify-end"><RepmarkBrand className="gym-auth-mark w-36 lg:hidden"/><ThemeToggle/></div>{children}<p className="mt-5 text-center text-sm"><Link className="underline" href="/privacy">Privacy and your data</Link></p><InstallRepmark/></div></section>
  </div>;
}

