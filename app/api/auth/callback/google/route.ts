import { timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { createSession } from "@/lib/auth";
import { sql } from "@/lib/db";
import {
  GOOGLE_STATE_COOKIE,
  getGoogleConfig,
  getRequestOrigin,
  type GoogleProfile,
} from "@/lib/google";
import { seedDefaultData } from "@/lib/seed";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const origin = getRequestOrigin(request);
  const store = await cookies();

  function redirectToLogin(error: string) {
    store.delete(GOOGLE_STATE_COOKIE);
    return NextResponse.redirect(`${origin}/login?error=${error}`);
  }

  if (url.searchParams.get("error")) return redirectToLogin("google_cancelled");

  const config = getGoogleConfig(request);
  if (!config) return redirectToLogin("google_config");

  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const cookieState = store.get(GOOGLE_STATE_COOKIE)?.value;
  if (
    !code ||
    !state ||
    !cookieState ||
    state.length !== cookieState.length ||
    !timingSafeEqual(Buffer.from(state), Buffer.from(cookieState))
  ) {
    return redirectToLogin("google_state");
  }

  let profile: GoogleProfile;
  try {
    const tokenResponse = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code,
        client_id: config.clientId,
        client_secret: config.clientSecret,
        redirect_uri: config.redirectUri,
        grant_type: "authorization_code",
      }),
      cache: "no-store",
    });
    if (!tokenResponse.ok) return redirectToLogin("google_token");
    const tokens = (await tokenResponse.json()) as { access_token?: string };
    if (!tokens.access_token) return redirectToLogin("google_token");

    const profileResponse = await fetch("https://openidconnect.googleapis.com/v1/userinfo", {
      headers: { Authorization: `Bearer ${tokens.access_token}` },
      cache: "no-store",
    });
    if (!profileResponse.ok) return redirectToLogin("google_profile");
    profile = (await profileResponse.json()) as GoogleProfile;
  } catch (error) {
    console.error("Google OAuth error:", error);
    return redirectToLogin("google_token");
  }

  if (!profile.sub || !profile.email) return redirectToLogin("google_profile");
  if (profile.email_verified === false) return redirectToLogin("google_unverified");

  const email = profile.email.toLowerCase();
  const name = (profile.name?.trim() || email.split("@")[0]).slice(0, 100);
  const avatarUrl = profile.picture ?? null;

  try {
    const byGoogle = await sql`SELECT id FROM users WHERE google_id = ${profile.sub} LIMIT 1`;
    let userId: string;

    if (byGoogle.length > 0) {
      userId = String(byGoogle[0].id);
      await sql`UPDATE users SET avatar_url = ${avatarUrl} WHERE id = ${userId}`;
    } else {
      const byEmail = await sql`SELECT id FROM users WHERE email = ${email} LIMIT 1`;
      if (byEmail.length > 0) {
        userId = String(byEmail[0].id);
        await sql`UPDATE users SET google_id = ${profile.sub}, avatar_url = ${avatarUrl}
                  WHERE id = ${userId} AND google_id IS NULL`;
      } else {
        const inserted = await sql`
          INSERT INTO users (name, email, google_id, avatar_url)
          VALUES (${name}, ${email}, ${profile.sub}, ${avatarUrl})
          RETURNING id`;
        userId = String(inserted[0].id);
        await seedDefaultData(userId);
      }
    }

    await createSession(userId);
    store.delete(GOOGLE_STATE_COOKIE);
    return NextResponse.redirect(`${origin}/dashboard`);
  } catch (error) {
    console.error("Google login database error:", error);
    return redirectToLogin("google_error");
  }
}
