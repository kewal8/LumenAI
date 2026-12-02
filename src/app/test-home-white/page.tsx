import { LiveMockup } from "../test-home/LiveMockup";

export const metadata = {
  title: "Radmatic on the phone",
  robots: { index: false, follow: false },
};

// The same clickable phone mockup as /test-home, always in light mode.
export default function TestHomeWhitePage() {
  return (
    <>
      <link
        rel="stylesheet"
        href="https://fonts.googleapis.com/css2?family=Hanken+Grotesk:wght@400;500;600;700&display=swap"
        precedence="default"
      />
      <LiveMockup theme="light" />
    </>
  );
}
