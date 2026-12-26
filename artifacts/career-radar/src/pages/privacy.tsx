import type { ReactNode } from "react";
import { Link } from "wouter";
import { LogoMark } from "@/components/logo-mark";
import { AUTHOR_NAME, REPO_URL } from "@/components/landing/links";

const LINK = "text-foreground underline underline-offset-4";

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-3">
      <h2 className="text-[20px] font-medium tracking-[-0.02em] text-foreground">
        {title}
      </h2>
      {children}
    </section>
  );
}

function Points({ children }: { children: ReactNode }) {
  return <ul className="list-disc space-y-2 pl-5">{children}</ul>;
}

/**
 * What CareerRadar does with a student's details. Every line describes the
 * code as it is, so a change to what is stored, sent or shared changes this
 * page in the same pull request.
 */
export function PrivacyPage() {
  return (
    <div className="min-h-[100dvh] bg-background px-5 text-foreground">
      <header className="mx-auto flex max-w-[68ch] items-center py-6">
        <Link
          href="/"
          className="flex items-center gap-2 text-[15px] font-medium"
        >
          <LogoMark className="h-5 w-5" />
          <span translate="no">CareerRadar</span>
        </Link>
      </header>
      <main className="mx-auto max-w-[68ch] space-y-10 pb-20 pt-8 text-[16px] leading-relaxed text-muted-foreground">
        <div className="space-y-4">
          <h1 className="text-[clamp(2rem,1.5rem+2vw,2.75rem)] font-medium leading-[1.05] tracking-[-0.035em] text-foreground text-balance">
            What happens to your details
          </h1>
          <p>
            CareerRadar is a free, open-source project run by {AUTHOR_NAME}. It
            has no ads and no analytics, and your details are not sold.
          </p>
        </div>

        <Section title="What is stored">
          <Points>
            <li>Your name and email, from the account you sign in with.</li>
            <li>
              What you add to your profile: college, degree, branch, graduation
              year, CGPA, skills, and your resume, LinkedIn and GitHub links.
              All of it is optional. CareerRadar keeps the link to your resume,
              not the file.
            </li>
            <li>
              What you do here: applications with their notes, contacts and
              dates, bookmarks, jobs you dismissed, reminders, and your
              settings.
            </li>
            <li>
              Your browser keeps you signed in and remembers light or dark mode.
            </li>
          </Points>
        </Section>

        <Section title="Who can see it">
          <p>
            Other students cannot see your profile, applications or notes. As
            the person who runs CareerRadar, {AUTHOR_NAME} can reach the
            database.
          </p>
          <p>
            <strong className="font-medium text-foreground">
              Capture is the exception.
            </strong>{" "}
            A job you save with Capture joins the list everyone sees, with the
            description you pasted. Leave out anything private, such as a
            recruiter’s phone number. Your name is not shown on it.
          </p>
        </Section>

        <Section title="Which services handle it">
          <Points>
            <li>Clerk handles sign-in and holds your email.</li>
            <li>Render runs the app, and Neon hosts its database.</li>
            <li>
              Google’s Gemini writes the AI match and reads what you paste into
              Capture. For a match it gets your skills, degree, branch and
              graduation year, without your name, email, college, CGPA or links.
              On the free plan CareerRadar uses, Google may use what it is sent
              to improve its products, and people may review it.
            </li>
            <li>
              Company logos load from other websites, which see your IP address
              as any website does.
            </li>
          </Points>
        </Section>

        <Section title="Your choices">
          <p>
            In{" "}
            <Link href="/settings" className={LINK}>
              Settings
            </Link>{" "}
            you can download everything stored about you, or delete your
            account. Deleting removes your records and your sign-in at once.
            Jobs you added with Capture stay in the shared list, and copies in
            the database’s backups go when those expire.
          </p>
          <p>
            A question, or something here that looks wrong?{" "}
            <a href={`${REPO_URL}/issues`} className={LINK}>
              Open an issue on GitHub
            </a>
            . Issues are public, so leave personal details out.
          </p>
        </Section>

        <p className="text-[14px]">Last updated 26 December 2026.</p>
      </main>
    </div>
  );
}
