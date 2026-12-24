import type { Metadata } from "next";
import Link from "next/link";
import { FunQuiz } from "@/components/public/FunQuiz";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "How Well Do You Know Hassan? — Fun Quiz",
  description: "Take a fun quiz and discover how well you know Hassan.",
};

export default function FunQuizPage() {
  return (
    <div className="fun-quiz-page">
      <header className="site-header">
        <nav className="navbar" aria-label="Fun Quiz">
          <Link className="brand" href="/" data-cursor="link">
            <span className="brand-mark" aria-hidden="true">
              H
            </span>
            <span className="brand-text">Hassan</span>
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
            <h1>How Well Do You Know Hassan?</h1>
            <p className="section-lead">
              Take a fun quiz and discover how well you know Hassan.
            </p>
          </header>
          <FunQuiz headingId="fun-quiz-page-title" />
        </div>
      </main>
    </div>
  );
}
