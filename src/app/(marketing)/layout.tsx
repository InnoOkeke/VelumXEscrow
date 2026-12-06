import { Instrument_Serif } from "next/font/google";
import "@/components/marketing/marketing.css";
import { Shell } from "@/components/marketing/Shell";

const serif = Instrument_Serif({ subsets: ["latin"], weight: "400", style: "italic", variable: "--font-serif" });

export default function MarketingLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <div className={serif.variable}>
      <Shell>{children}</Shell>
    </div>
  );
}
