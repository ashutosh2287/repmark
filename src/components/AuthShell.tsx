import Link from "next/link";
import InstallRepmark from "@/components/InstallRepmark";
import RepmarkBrand from "@/components/RepmarkBrand";

export default function AuthShell({ children }: { children: React.ReactNode }) {
  return <div className="min-h-screen grid lg:grid-cols-[1.1fr_1fr]">
    <aside className="hidden lg:flex flex-col justify-between p-12 xl:p-16 bg-[linear-gradient(180deg,#0d0e10c9,#0d0e1020,#0d0e10e8),url('/gym-bg.jpg')] bg-cover bg-center">
      <Link href="/signin" className="gym-brand"><RepmarkBrand className="w-52"/></Link>
      <div className="max-w-lg"><h2 className="text-5xl xl:text-6xl font-black tracking-tight leading-tight">Train with a plan.<br/><span className="text-orange-400">Build your strength.</span></h2><p className="text-zinc-300 mt-5 text-lg">Live exercise tracking, personalized plans and nutrition in one workspace.</p></div>
    </aside>
    <section className="grid place-items-center px-6 py-12 bg-[#101113]"><div className="gym-auth-panel w-full max-w-[430px]"><div className="gym-brand lg:hidden"><RepmarkBrand className="w-44"/></div>{children}<InstallRepmark/></div></section>
  </div>;
}

