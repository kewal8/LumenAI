import { LiveMockup } from "./LiveMockup";

export const metadata = {
  title: "Radmatic on the phone",
  robots: { index: false, follow: false },
};

// A clickable dummy of Radmatic on the phone, to show investors: Start →
// dictating → report ready → check → signed. Made-up content, no microphone,
// nothing saved. Follows the device's light or dark setting. Open to anyone
// with the link (see proxy.ts) and kept out of search engines. Delete this
// folder and its line in proxy.ts when it is no longer needed.
export default function TestHomePage() {
  return (
    <>
      <link
        rel="stylesheet"
        href="https://fonts.googleapis.com/css2?family=Hanken+Grotesk:wght@400;500;600;700&display=swap"
        precedence="default"
      />
      <LiveMockup />
    </>
  );
}
