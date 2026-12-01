import type { Metadata } from "next";
import { Completion } from "../../components/completion";

export const metadata: Metadata = { title: "Today is complete" };

export default function CompletePage() {
  return <Completion />;
}
