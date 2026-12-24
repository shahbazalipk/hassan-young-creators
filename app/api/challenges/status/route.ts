import { NextRequest } from "next/server";
import { prisma } from "@/lib/db";
import { jsonError, jsonOk } from "@/lib/api";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const id = request.nextUrl.searchParams.get("id")?.trim() || "";
  if (!id) return jsonError("Missing submission id.");

  const submission = await prisma.challengeSubmission.findUnique({
    where: { id },
    select: { id: true, status: true, challengeId: true },
  });
  if (!submission) return jsonError("Submission not found.", 404);

  return jsonOk({
    submissionId: submission.id,
    challengeId: submission.challengeId,
    status: submission.status,
    message:
      submission.status === "APPROVED"
        ? "Admin approved your submission. Thanks for completing this!"
        : submission.status === "PENDING"
          ? "Your submission has been sent to the admin for approval."
          : "This submission was not approved.",
  });
}
