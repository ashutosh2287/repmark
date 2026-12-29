import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = {
  title: "Create an account | Repmark",
  description: "Create a Repmark account to log workouts and track your progress.",
};

export default function RegisterLayout({ children }: { children: ReactNode }) {
  return children;
}
