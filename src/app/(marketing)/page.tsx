import { Hero } from "@/components/marketing/Hero";
import { GateToy } from "@/components/marketing/GateToy";
import { Steps, Proofs, Reputation, Stack, DevPreview, FinalCta } from "@/components/marketing/Sections";

export default function Home() {
  return (
    <>
      <Hero />
      <Steps />
      <GateToy />
      <Proofs />
      <Reputation />
      <Stack />
      <DevPreview />
      <FinalCta />
    </>
  );
}
