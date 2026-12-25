export type FunQuizQuestion = {
  id: string;
  prompt: string;
  choices: string[];
  answerIndex: number;
  topic: "achievements" | "skills" | "goals" | "websites" | "journey" | "fun-facts" | "about";
};

/**
 * Fun Quiz questions based only on Hassaan’s public website content.
 * Update this list to change the quiz later.
 */
export const FUN_QUIZ_QUESTIONS: FunQuizQuestion[] = [
  {
    id: "class-level",
    prompt: "What class does Hassaan study in?",
    choices: ["Class 3", "Class 5", "Class 7", "Class 9"],
    answerIndex: 1,
    topic: "about",
  },
  {
    id: "website-count",
    prompt: "How many websites has Hassaan created?",
    choices: ["One", "Two", "Five", "Ten"],
    answerIndex: 1,
    topic: "achievements",
  },
  {
    id: "kidmind",
    prompt: "Which of these is one of Hassaan’s websites?",
    choices: ["KidMind AI", "Weather Bot", "Recipe Book", "Space Chat"],
    answerIndex: 0,
    topic: "websites",
  },
  {
    id: "flash-cards",
    prompt: "What does Hassaan’s Flash Cards website help students do?",
    choices: [
      "Practise topics and remember what they learn",
      "Order food online",
      "Edit holiday videos",
      "Book travel tickets",
    ],
    answerIndex: 0,
    topic: "websites",
  },
  {
    id: "top-skill",
    prompt: "Which skill does Hassaan list at 90%?",
    choices: ["Basic JavaScript", "Communication", "Creative Thinking", "Problem Solving"],
    answerIndex: 2,
    topic: "skills",
  },
  {
    id: "journey-start",
    prompt: "What first sparked Hassaan’s journey?",
    choices: [
      "Becoming interested in technology",
      "Winning a sports cup",
      "Moving to a new city",
      "Starting a cooking club",
    ],
    answerIndex: 0,
    topic: "journey",
  },
  {
    id: "goal",
    prompt: "Which of these is one of Hassaan’s goals?",
    choices: [
      "Encouraging other young creators",
      "Becoming a professional footballer",
      "Opening a toy shop",
      "Learning to fly planes",
    ],
    answerIndex: 0,
    topic: "goals",
  },
  {
    id: "mistakes",
    prompt: "What does Hassaan believe about mistakes?",
    choices: [
      "Every mistake teaches something",
      "Mistakes should be hidden",
      "Mistakes mean you should stop",
      "Mistakes do not matter at all",
    ],
    answerIndex: 0,
    topic: "fun-facts",
  },
  {
    id: "tech",
    prompt: "Which technologies does Hassaan use to build his websites?",
    choices: [
      "HTML, CSS, and JavaScript",
      "Only paper and crayons",
      "Spreadsheets only",
      "Photo filters only",
    ],
    answerIndex: 0,
    topic: "websites",
  },
  {
    id: "learning",
    prompt: "How does Hassaan enjoy learning?",
    choices: [
      "By creating",
      "By never asking questions",
      "By avoiding new challenges",
      "By copying without trying",
    ],
    answerIndex: 0,
    topic: "fun-facts",
  },
];

export function getFunQuizResultMessage(percentage: number): string {
  if (percentage <= 30) return "You are just getting to know Hassaan!";
  if (percentage <= 70) return "Great effort! You know Hassaan fairly well.";
  return "Amazing! You really know Hassaan!";
}

export function scoreFunQuiz(answers: Array<number | null>): {
  score: number;
  total: number;
  percentage: number;
  message: string;
} {
  const total = FUN_QUIZ_QUESTIONS.length;
  const score = FUN_QUIZ_QUESTIONS.reduce((sum, question, index) => {
    return sum + (answers[index] === question.answerIndex ? 1 : 0);
  }, 0);
  const percentage = total === 0 ? 0 : Math.round((score / total) * 100);
  return {
    score,
    total,
    percentage,
    message: getFunQuizResultMessage(percentage),
  };
}
