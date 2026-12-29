import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = {
  title: "Sign in | Repmark",
  description: "Sign in to your Repmark fitness workspace.",
};

export default function SignInLayout({ children }: { children: ReactNode }) {
  return children;
}
