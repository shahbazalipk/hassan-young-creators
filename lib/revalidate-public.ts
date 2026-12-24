import { revalidatePath } from "next/cache";

/** Refresh public pages immediately after an Admin Panel content save. */
export function revalidatePublicSite() {
  revalidatePath("/");
  revalidatePath("/fun-quiz");
  revalidatePath("/admin");
}
