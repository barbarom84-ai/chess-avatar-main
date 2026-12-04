import { NextRequest, NextResponse } from "next/server";
import { isValidChessUsername } from "@/lib/chess-username";
import { rateLimit } from "@/lib/rate-limit";
import { pickLichessPlatformRating } from "@/lib/platform-rating";

import type { PlatformGamesResponse } from "@/lib/api-contract";
import { fetchWithTimeout } from "@/lib/external-fetch";
export async function GET(request: NextRequest) {
  const limited = await rateLimit(request, { windowMs: 60_000, max: 40 });
  if (!limited.ok) {
    return NextResponse.json(
      { error: "Too many requests" },
      {
        status: 429,
        headers: { "Retry-After": String(limited.retryAfterSec) },
      }
    );
  }

  const { searchParams } = new URL(request.url);
  const username = searchParams.get("username");

  if (!username) {
    return NextResponse.json({ error: "Username is required" }, { status: 400 });
  }

  if (!isValidChessUsername(username)) {
    return NextResponse.json({ error: "Invalid username" }, { status: 400 });
  }

  try {
    // 1. Récupérer le profil utilisateur pour l'avatar
    const profileResponse = await fetchWithTimeout(`https://lichess.org/api/user/${encodeURIComponent(username)}`);
    let avatarUrl = `https://lichess.org/assets/logo/lichess-pad3.svg`; // Avatar par défaut
    let platformRating: number | undefined;

    if (profileResponse.ok) {
      const profileData: unknown = await profileResponse.json().catch(() => null);
      if (profileData && typeof profileData === "object" && profileData !== null) {
        const profile = profileData as { profile?: { avatar?: string }; perfs?: unknown };
        avatarUrl =
          profile.profile?.avatar ||
          `https://lichess1.org/assets/_Qr0fOa/logo/lichess-favicon-512.png`;
        platformRating = pickLichessPlatformRating(profile.perfs);
      }
    }

    // 2. Récupérer les parties
    const response = await fetchWithTimeout(
      `https://lichess.org/api/games/user/${encodeURIComponent(username)}?max=10&opening=true&pgnInJson=true`,
      {
        headers: {
          Accept: "application/x-ndjson",
        },
      }
    );

    if (response.status === 404) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }

    if (!response.ok) {
      return NextResponse.json(
        { error: `Lichess API Error: ${response.statusText}` },
        { status: response.status }
      );
    }

    const textData = await response.text();

    const games = textData
      .trim()
      .split("\n")
      .filter((line) => line !== "")
      .map((line) => {
        try {
          return JSON.parse(line);
        } catch {
          return null;
        }
      })
      .filter((game) => game !== null);

    return NextResponse.json({ games, avatarUrl, platformRating: platformRating ?? null } satisfies PlatformGamesResponse);
  } catch (error) {
    console.error("Server Error:", error);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}
