export function FunQuizBadge({ href = "/#fun-quiz" }: { href?: string }) {
  return (
    <a className="fun-quiz-badge glass-card reveal" href={href} data-cursor="link">
      <span className="fun-quiz-badge-icon" aria-hidden="true">
        🧠
      </span>
      <span className="fun-quiz-badge-copy">
        <span className="eyebrow">Fun Quiz</span>
        <strong>How Well Do You Know Hassaan?</strong>
        <span>Take a fun quiz and discover how well you know Hassaan.</span>
      </span>
      <span className="btn btn-primary fun-quiz-badge-btn">Start the Quiz</span>
    </a>
  );
}
