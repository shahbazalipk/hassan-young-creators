import { z } from "zod";

export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email().max(200),
  password: z.string().min(8).max(200),
  totpCode: z
    .union([z.literal(""), z.string().regex(/^\d{6}$/), z.undefined()])
    .optional(),
  csrfToken: z.string().min(10),
});

export const challengeCompleteSchema = z
  .object({
    challengeId: z.string().min(1),
    nickname: z.string().trim().min(1).max(40),
    tried: z.string().trim().min(1).max(300).optional(),
    why: z.string().trim().min(1).max(300).optional(),
    note: z.string().trim().min(1).max(300).optional(),
    csrfToken: z.string().min(10),
  })
  .refine((value) => Boolean(value.tried || value.note), {
    message: "Please say what you tried.",
  })
  .refine((value) => Boolean(value.why || value.note), {
    message: "Please say why you tried it.",
  });

export const projectSchema = z.object({
  title: z.string().min(2).max(120),
  description: z.string().min(10).max(2000),
  technologies: z.array(z.string().min(1).max(40)).max(12),
  url: z.string().url().optional().nullable().or(z.literal("")),
  accent: z.enum(["cyan", "violet", "amber", "mint", "coral"]).default("cyan"),
  status: z.enum(["DRAFT", "PUBLISHED"]),
  featured: z.boolean().default(false),
  completedAt: z.string().optional().nullable(),
  sortOrder: z.number().int().min(0).max(9999).optional(),
  csrfToken: z.string().min(10),
});

export const settingsSchema = z.object({
  contactFormEnabled: z.boolean(),
  guestbookEnabled: z.boolean(),
  challengeSubmissionsOn: z.boolean(),
  publicSubmissionsEnabled: z.boolean(),
  visitorMessagingEnabled: z.boolean(),
  maintenanceMode: z.boolean(),
  showParentEmailPublicly: z.boolean(),
  themeDefault: z.enum(["dark", "light"]),
  accentCyan: z.string().min(4).max(20),
  accentViolet: z.string().min(4).max(20),
  accentAmber: z.string().min(4).max(20),
  accentCoral: z.string().min(4).max(20),
  privacyNotice: z.string().min(20).max(4000),
  homepageAnnouncement: z.string().max(500),
  footerText: z.string().min(5).max(300),
  socialLinksJson: z.string().max(4000),
  csrfToken: z.string().min(10),
});

export const visitorChatSendSchema = z.object({
  message: z.string().min(1).max(1000),
  website: z.string().max(0).optional().or(z.literal("")),
  csrfToken: z.string().min(10),
});

export const visitorChatSeenSchema = z.object({
  csrfToken: z.string().min(10),
});
