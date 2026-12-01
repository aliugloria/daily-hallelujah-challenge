import { ScriptureFooter } from "../components/scripture-footer";
import { Today } from "../components/today";

export default function HomePage() {
  return (
    <div className="flex min-h-svh flex-col">
      <Today />
      <ScriptureFooter />
    </div>
  );
}
