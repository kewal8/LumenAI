import { LockSimple } from "@phosphor-icons/react/dist/ssr";
import Link from "next/link";
import { redirect } from "next/navigation";
import { PlansClient } from "@/components/app/PlansClient";
import { ReferralCodeEntry } from "@/components/app/Referrals";
import { Page, PageHeader, Section, buttonClass } from "@/components/app/ui";
import { requireUser } from "@/lib/auth/session";
import { SHOW_PRICING, SHOW_REFERRALS } from "@/lib/plans";
import { loadAppliedReferral } from "@/lib/referrals";
import { editorLocked, loadSubscription, type Subscription } from "@/lib/subscription";
import { canManageTeam } from "@/lib/team";

// Reads the signed-in user's organisation on every request, so it is rendered on demand.
export const instant = false;

export const metadata = { title: SHOW_PRICING ? "Plans · Radmatic" : "Your account · Radmatic" };

const PILOT: Subscription = { plan: null, cycle: null, periodEnd: null, requested: null, locked: false };

export default async function PlansPage() {
  const user = await requireUser();
  if (!SHOW_PRICING) {
    // The editor sends accounts with no active plan here: they are told so, without prices.
    if (!(await editorLocked(user))) redirect("/report");
    return (
      <Page>
        <PageHeader title="Your account" description="Your account is ready. The report editor is not open yet." />
        <Section
          icon={<LockSimple weight="fill" className="h-5 w-5" />}
          title="Your editor opens once our team activates your account"
          description="Everything you have set up is kept. Book a demo and we will open it with you."
        >
          <Link href="/book-a-demo" className={buttonClass.primary}>
            Book a demo
          </Link>
        </Section>
      </Page>
    );
  }
  const [subscription, applied] = user.org
    ? await Promise.all([loadSubscription(user.org.id), loadAppliedReferral(user.org.id)])
    : [PILOT, null];
  const canChoose = Boolean(user.org) && canManageTeam(user.org?.role);

  return (
    <PlansClient
      subscription={subscription}
      canChoose={canChoose}
      referral={SHOW_REFERRALS && applied && <ReferralCodeEntry applied={applied} canEdit={canChoose} />}
    />
  );
}
