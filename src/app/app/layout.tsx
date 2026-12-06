import { Instrument_Serif } from "next/font/google";
import "@/components/marketing/marketing.css";
import { AppProviders } from "@/components/app/AppProviders";
import { AppShell } from "@/components/app/AppShell";

const serif = Instrument_Serif({
  subsets: ["latin"],
  weight: "400",
  style: "italic",
  variable: "--font-serif",
});

export default function AppConsoleLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <div className={serif.variable}>
      <AppProviders>
        <AppShell>{children}</AppShell>
      </AppProviders>
    </div>
  );
}
