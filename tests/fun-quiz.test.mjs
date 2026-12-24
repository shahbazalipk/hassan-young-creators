import test from "node:test";
import assert from "node:assert/strict";
import {
  FUN_QUIZ_QUESTIONS,
  getFunQuizResultMessage,
  scoreFunQuiz,
} from "../lib/fun-quiz/questions.ts";

test("fun quiz has 8 to 10 questions with valid answers", () => {
  assert.ok(FUN_QUIZ_QUESTIONS.length >= 8 && FUN_QUIZ_QUESTIONS.length <= 10);
  for (const question of FUN_QUIZ_QUESTIONS) {
    assert.equal(question.choices.length, 4);
    assert.ok(question.answerIndex >= 0 && question.answerIndex < question.choices.length);
  }
});

test("result messages follow the required score bands", () => {
  assert.equal(getFunQuizResultMessage(0), "You are just getting to know Hassaan!");
  assert.equal(getFunQuizResultMessage(30), "You are just getting to know Hassaan!");
  assert.equal(getFunQuizResultMessage(31), "Great effort! You know Hassaan fairly well.");
  assert.equal(getFunQuizResultMessage(70), "Great effort! You know Hassaan fairly well.");
  assert.equal(getFunQuizResultMessage(71), "Amazing! You really know Hassaan!");
  assert.equal(getFunQuizResultMessage(100), "Amazing! You really know Hassaan!");
});

test("scoreFunQuiz counts correct answers and percentage", () => {
  const perfect = FUN_QUIZ_QUESTIONS.map((question) => question.answerIndex);
  const scored = scoreFunQuiz(perfect);
  assert.equal(scored.score, FUN_QUIZ_QUESTIONS.length);
  assert.equal(scored.percentage, 100);
  assert.equal(scored.message, "Amazing! You really know Hassaan!");
});
