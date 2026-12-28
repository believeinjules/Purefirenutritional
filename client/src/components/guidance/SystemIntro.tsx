import { Link } from "wouter";
import { SYSTEM_HELP_LINE, type ShopSystem } from "@/data/systems";

/** Category intro: title, a short description, and one compact Pepita line. */
export default function SystemIntro({ system }: { system: ShopSystem }) {
  if (!system.intro.trim()) return null;
  return (
    <section className="mb-4" data-testid="system-intro">
      <h2 className="text-xl font-semibold text-gray-900">{system.name}</h2>
      <p className="text-sm text-gray-600 leading-relaxed max-w-2xl">{system.intro}</p>
      <p className="mt-1 text-sm text-gray-500">
        {SYSTEM_HELP_LINE.before}{" "}
        <Link href="/ai-assistant" className="text-orange-700 hover:underline">
          {SYSTEM_HELP_LINE.askPeppy}
        </Link>
      </p>
    </section>
  );
}
