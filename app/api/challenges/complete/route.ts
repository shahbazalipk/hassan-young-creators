import { NextRequest } from "next/server";
import { prisma } from "@/lib/db";
import { jsonError, jsonOk, requireCsrf } from "@/lib/api";
import { rateLimit } from "@/lib/rate-limit";
import { filterChildSafeText, getClientIp, hashIp } from "@/lib/security";
import { challengeCompleteSchema } from "@/lib/validation";

export async function POST(request: NextRequest) {
  const settings = await prisma.siteSettings.findUnique({ where: { id: 1 } });
  if (!settings?.challengeSubmissionsOn || !settings.publicSubmissionsEnabled) {
    return jsonError("Challenge submissions are currently turned off.");
  }

  const ip = getClientIp(request);
  const ipHash = hashIp(ip);
  const blocked = await prisma.blockedIp.findUnique({ where: { ipHash } });
  if (blocked) return jsonError("Unable to submit right now.", 403);

  const limit = await rateLimit(`challenge:${ipHash}`, 10, 60 * 60 * 1000);
  if (!limit.ok) return jsonError("Please wait before submitting again.", 429);

  const body = await request.json().catch(() => null);
  const parsed = challengeCompleteSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError("Please fill in Nickname, What did you try?, and Why did you try it?.");
  }

  const csrfFail = requireCsrf(parsed.data.csrfToken);
  if (csrfFail) return csrfFail;

  const challenge = await prisma.challenge.findFirst({
    where: { id: parsed.data.challengeId, status: "PUBLISHED" },
  });
  if (!challenge) return jsonError("That challenge is not available.");

  const nickname = parsed.data.nickname.trim();
  const tried = (parsed.data.tried || parsed.data.note || "").trim();
  const why = (parsed.data.why || "").trim();
  if (!nickname || !tried || (!why && !parsed.data.note)) {
    return jsonError("Please fill in Nickname, What did you try?, and Why did you try it?.");
  }

  const nicknameCheck = filterChildSafeText(nickname);
  const triedCheck = filterChildSafeText(tried);
  const whyCheck = why ? filterChildSafeText(why) : { ok: true, cleaned: "" };
  if (!nicknameCheck.ok) return jsonError(nicknameCheck.reason || "Please choose a different nickname.");
  if (!triedCheck.ok) return jsonError(triedCheck.reason || "Please rewrite what you tried.");
  if (!whyCheck.ok) return jsonError(whyCheck.reason || "Please rewrite why you tried it.");

  let submission;
  try {
    submission = await prisma.challengeSubmission.create({
      data: {
        challengeId: challenge.id,
        nickname: nicknameCheck.cleaned,
        note: triedCheck.cleaned,
        reason: whyCheck.cleaned,
        status: "PENDING",
        ipHash,
      },
    });
  } catch {
    return jsonError("Could not save your submission. Please try again.", 500);
  }

  return jsonOk({
    submissionId: submission.id,
    status: "PENDING",
    message: "Your submission has been sent to the admin for approval.",
  });
}
