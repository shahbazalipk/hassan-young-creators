"use client";

import { useMemo, useState } from "react";
import {
  FUN_QUIZ_QUESTIONS,
  scoreFunQuiz,
} from "@/lib/fun-quiz/questions";

type FunQuizProps = {
  headingId?: string;
};

export function FunQuiz({ headingId = "fun-quiz-title" }: FunQuizProps) {
  const total = FUN_QUIZ_QUESTIONS.length;
  const [started, setStarted] = useState(false);
  const [index, setIndex] = useState(0);
  const [selected, setSelected] = useState<number | null>(null);
  const [answers, setAnswers] = useState<Array<number | null>>(
    Array.from({ length: total }, () => null)
  );
  const [finished, setFinished] = useState(false);
  const [shareNote, setShareNote] = useState("");

  const question = FUN_QUIZ_QUESTIONS[index];
  const result = useMemo(() => scoreFunQuiz(answers), [answers]);
  const progress = finished ? 100 : Math.round((index / total) * 100);

  function startQuiz() {
    setStarted(true);
    setFinished(false);
    setIndex(0);
    setSelected(null);
    setAnswers(Array.from({ length: total }, () => null));
    setShareNote("");
  }

  function goNext() {
    if (selected == null) return;
    const nextAnswers = [...answers];
    nextAnswers[index] = selected;
    setAnswers(nextAnswers);

    if (index + 1 >= total) {
      setFinished(true);
      return;
    }

    setIndex((current) => current + 1);
    setSelected(null);
  }

  async function shareResult() {
    const text = `I scored ${result.score}/${result.total} (${result.percentage}%) on “How Well Do You Know Hassaan?”`;
    const url = `${window.location.origin}/#fun-quiz`;
    try {
      if (navigator.share) {
        await navigator.share({ title: "How Well Do You Know Hassaan?", text, url });
        setShareNote("Result shared.");
        return;
      }
      await navigator.clipboard.writeText(`${text} ${url}`);
      setShareNote("Result copied. You can paste it to share.");
    } catch {
      setShareNote("Sharing was cancelled.");
    }
  }

  return (
    <div className="fun-quiz-card glass-card">
      <div className="fun-quiz-card-top">
        <span className="fun-quiz-icon" aria-hidden="true">
          ❓
        </span>
        <div>
          <p className="eyebrow">Fun Quiz</p>
          <h3 id={headingId}>How Well Do You Know Hassaan?</h3>
        </div>
      </div>

      {!started ? (
        <div className="fun-quiz-start">
          <p>Take a fun quiz and discover how well you know Hassaan.</p>
          <button className="btn btn-primary" type="button" onClick={startQuiz} data-cursor="link">
            Start the Quiz
          </button>
        </div>
      ) : null}

      {started && !finished && question ? (
        <div className="fun-quiz-play" key={question.id}>
          <div className="fun-quiz-progress" aria-live="polite">
            <div className="fun-quiz-progress-meta">
              <span>
                Question {index + 1} of {total}
              </span>
              <span>{progress}%</span>
            </div>
            <div
              className="fun-quiz-progress-bar"
              role="progressbar"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={progress}
              aria-label="Quiz progress"
            >
              <span style={{ width: `${Math.max(progress, 8)}%` }} />
            </div>
          </div>

          <p className="fun-quiz-prompt">{question.prompt}</p>
          <div className="fun-quiz-choices" role="listbox" aria-label="Answer choices">
            {question.choices.map((choice, choiceIndex) => {
              const isSelected = selected === choiceIndex;
              return (
                <button
                  key={choice}
                  type="button"
                  className={`fun-quiz-choice${isSelected ? " is-selected" : ""}`}
                  aria-pressed={isSelected}
                  onClick={() => setSelected(choiceIndex)}
                  data-cursor="link"
                >
                  <span className="fun-quiz-choice-letter" aria-hidden="true">
                    {String.fromCharCode(65 + choiceIndex)}
                  </span>
                  <span>{choice}</span>
                </button>
              );
            })}
          </div>

          <button
            className="btn btn-primary"
            type="button"
            onClick={goNext}
            disabled={selected == null}
            data-cursor="link"
          >
            {index + 1 === total ? "See Result" : "Next"}
          </button>
        </div>
      ) : null}

      {finished ? (
        <div className="fun-quiz-result" aria-live="polite">
          <p className="fun-quiz-score">
            {result.score} / {result.total}
          </p>
          <p className="fun-quiz-percent">{result.percentage}%</p>
          <p className="fun-quiz-message">{result.message}</p>
          <div className="fun-quiz-result-actions">
            <button className="btn btn-primary" type="button" onClick={startQuiz} data-cursor="link">
              Restart Quiz
            </button>
            <button className="btn btn-ghost" type="button" onClick={shareResult} data-cursor="link">
              Share Result
            </button>
          </div>
          {shareNote ? <p className="fun-quiz-share-note">{shareNote}</p> : null}
        </div>
      ) : null}
    </div>
  );
}
