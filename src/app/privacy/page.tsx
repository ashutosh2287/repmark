import Link from "next/link";
import RepmarkBrand from "@/components/RepmarkBrand";

export const metadata={title:"Privacy and your data | Repmark",description:"Learn what Repmark stores and how to manage or export your fitness records."};

export default function PrivacyPage(){
  return <div className="mx-auto max-w-3xl space-y-6 px-4 py-8 sm:px-8 sm:py-12">
    <Link href="/signin" aria-label="Repmark sign in"><RepmarkBrand className="w-40"/></Link>
    <header><h1 className="gym-title">Privacy and your data</h1><p className="gym-subtitle">How Repmark uses your information and the controls available in your workspace.</p></header>
    <section className="gym-card space-y-3"><h2>Account and fitness records</h2>
      <p>Your email, display name, fitness profile, optional photo, completed workouts, gym check-ins, walking activity and walking goals, saved meal plans and saved camera session totals are stored using Supabase. Repmark uses them for sign-in, fitness features and synchronization across devices.</p>
      <p>Your profile measurements and goals help calculate estimates and personalize the workspace. These estimates are general fitness information.</p>
    </section>
    <section className="gym-card space-y-3"><h2>Information on this device</h2>
      <p>Repmark stores unfinished workouts, pending changes, recovered workout edits, favorites, nutrition preferences, meal check-offs, saved Coach chats and personal Form Trainer calibration and history in your browser. Some of these records are device-specific.</p>
      <p>Form Trainer uses your camera after you grant permission. The standard tracking flow processes pose measurements in the browser and can save session totals to your account. Optional development data collection exports consented measurements separately.</p>
      <p>Outdoor walks record a GPS route on this device after you allow location access. In the web app, tracking pauses when the page is hidden.</p>
      <p>During review you can keep the route on this device. Choose “Sync route to my account” on a saved walk to include its coordinates in private account synchronization. Loading the street map requests tiles for the displayed area from OpenStreetMap. Activity JSON and stats stories omit the route by default. You can include a route outline in a story before sharing it.</p>
    </section>
    <section className="gym-card space-y-3"><h2>Services used</h2>
      <p>Vercel hosts the website. Supabase provides authentication, database and private photo storage. When you use the hosted AI Coach, your conversation and training preferences are sent through Repmark to Groq to generate a response. Avoid entering private information in the chat unless it is necessary.</p>
    </section>
    <section className="gym-card space-y-3"><h2>Manage and export your records</h2>
      <ul className="list-disc pl-5 space-y-2">
        <li>In <Link href="/workouts" className="underline">Workout Log</Link>, use Export workout history to download a JSON file containing workout records, routines and local draft or pending changes. A device-only export is labeled when cloud history cannot be loaded.</li>
        <li>In Profile → Account, choose Clear this device and sign out to remove local drafts, unsynced records, and preferences for your account on this browser.</li>
        <li>In Profile, update your measurements or remove your photo. Changes are saved when you choose Save changes.</li>
        <li>Use the available History and saved-plan controls to remove workouts and meal plans, and Saved responses to remove saved Coach answers.</li>
        <li>In Activity, edit or delete saved walking records and export walking activity and goals.</li>
      </ul>
      <p>Exported files contain fitness information. Keep them private. Clearing browser storage can remove local drafts and preferences, so export or sync important records first.</p>
    </section>
    <section className="gym-card space-y-3"><h2>Account deletion and retention</h2>
      <p>Where account deletion is enabled, Profile → Account includes a password-confirmed deletion control for your account, synced records, profile photos and data on the current device. Export records you want to keep before using it. Cloud backup expiry, provider retention and removal of data on other devices still require verification.</p>
      <p>Signing out ends your session on this device. Saved cloud records remain available to your account. Some device-local feature preferences may remain until cleared.</p>
    </section>
    <div className="flex flex-wrap gap-3"><Link className="gym-primary" href="/signin">Sign in</Link><Link className="gym-secondary" href="/register">Create account</Link></div>
  </div>;
}
