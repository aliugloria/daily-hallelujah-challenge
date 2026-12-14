import type { Metadata } from "next";
import { Suspense } from "react";
import { Completion } from "../../components/completion";

export const metadata: Metadata = { title: "Challenge complete" };

export default function CompletePage() {
  return <Suspense><Completion /></Suspense>;
}
