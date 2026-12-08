const fromVercel = process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : "";

/** Canonical public origin, used for social cards, sitemap and canonical links. Override with NEXT_PUBLIC_SITE_URL. */
export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || fromVercel || "https://coderoomx.vercel.app").replace(/\/$/, "");
export const SITE_NAME = "CodeRoom";
export const SITE_TITLE = "CodeRoom: live technical interviews with replay and AI feedback";
export const SITE_DESCRIPTION =
  "Run live coding interviews with a real-time collaborative editor, a sandboxed multi-language runner, hidden-test grading, session replay and AI-written feedback. Candidates join with a link, no sign-up.";
