// src/components/DemoCTA.tsx
import React from "react";
import Link from "next/link";

export default function DemoCTA() {
  return (
    <section className="max-w-md mx-auto bg-blue-700 bg-opacity-90 rounded-xl p-6 shadow-lg mt-12 text-center">
      <h3 className="text-2xl font-semibold mb-3">Not ready to register yet?</h3>
      <p className="mb-4 text-gray-200">
        Explore AI-powered workouts and nutrition with our demo account.
      </p>
      <p className="mb-4 font-mono bg-blue-800 p-2 rounded">
        Email: demo@example.com <br />
        Password: password123
      </p>
      <Link href="/signin" className="btn btn-primary px-6 py-2">
        Use Demo Account
      </Link>
    </section>
  );
}
