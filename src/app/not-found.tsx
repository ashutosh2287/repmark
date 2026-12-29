import Link from "next/link";

export default function NotFound() {
  return <section className="gym-card mx-auto max-w-lg space-y-4">
    <h1 className="gym-title">Page not found</h1>
    <p className="gym-subtitle">This page may have moved. Return to your workspace to continue training.</p>
    <div className="flex flex-wrap gap-3">
      <Link className="gym-primary" href="/dashboard">Dashboard</Link>
      <Link className="gym-secondary" href="/workouts">Workout Log</Link>
    </div>
  </section>;
}
