-- Keep existing challenge submissions and add the visitor "why" answer.
ALTER TABLE "ChallengeSubmission" ADD COLUMN "reason" TEXT NOT NULL DEFAULT '';
