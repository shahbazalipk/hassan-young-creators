import type { Metadata } from "next";
import Link from "next/link";
import { FunQuiz } from "@/components/public/FunQuiz";
import { BRAND_LOGO, BRAND_NAME } from "@/lib/brand";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "How Well Do You Know Hassaan? — Fun Quiz",
  description: "Take a fun quiz and discover how well you know Hassaan on Hassaan FunLab.",
  alternates: {
    canonical: "/fun-quiz",
  },
  openGraph: {
    url: "/fun-quiz",
  },
};

export default function FunQuizPage() {
  return (
    <div className="fun-quiz-page">
      <header className="site-header">
        <nav className="navbar" aria-label="Fun Quiz">
          <Link className="brand" href="/" data-cursor="link">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img className="brand-logo" src={BRAND_LOGO} alt="" width={42} height={42} />
            <span className="brand-text">{BRAND_NAME}</span>
          </Link>
          <Link className="btn btn-ghost" href="/#fun-quiz" data-cursor="link">
            Back to homepage
          </Link>
        </nav>
      </header>
      <main className="section" id="fun-quiz">
        <div className="container">
          <header className="section-header">
            <p className="eyebrow">Fun Quiz</p>
            <h1>How Well Do You Know Hassaan?</h1>
            <p className="section-lead">
              Take a fun quiz and discover how well you know Hassaan.
            </p>
          </header>
          <FunQuiz headingId="fun-quiz-page-title" />
        </div>
      </main>
    </div>
  );
}
