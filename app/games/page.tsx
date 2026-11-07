"use client";

import {
  useState,
  useEffect,
  useRef,
  useCallback,
  type ChangeEvent,
  type ReactNode,
} from "react";
import dynamic from "next/dynamic";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import {
  Trophy, Target, Calendar, Clock, Download, Trash2,
  Search, TrendingUp, Eye, ChevronLeft, ChevronRight,
  CheckSquare, Square, X, Upload, Loader2
} from "lucide-react";
import {
  getUserGames,
  getGamesStats,
  deleteGame,
  saveGameToCloud,
  type DbGame,
  isArenaBotVsBotGame,
} from "@/lib/supabase-storage";
import { arenaBotVsBotSide } from "@/lib/arena-move-limit";
import { isSupabaseConfigured } from "@/lib/supabase";
import { useLanguage } from "@/lib/language-context";
import { usePremium } from "@/hooks/usePremium";
import Image from "next/image";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import {
  MAX_PGN_FILE_BYTES,
  listPlayerNamesFromPgn,
  parsePgnFileForGames,
  splitPgnDatabase,
  parsePgnTagInBlock,
  tryBuildCloudSavePayloadFromPgn,
  tryBuildCloudSavePayloadFromSide,
  type PgnGameSavePayload,
} from "@/lib/pgn-import";
import { isDbGameAnalyzed } from "@/lib/game-analyzed-badge";
import {
  getMonthThemeSummary,
  type MonthThemeRow,
} from "@/lib/review-themes-month";
import PgnImportCard from "@/components/PgnImportCard";
import UpgradeModal from "@/components/UpgradeModal";

/** Same Game Review tiering as /review/page.tsx so behavior stays consistent. */
const FREE_MAX_PLIES = 60;

/** Revue : titre lisible « Blancs vs Noirs » depuis le PGN (évite d’associer le badge résultat au seul adversaire). */
function matchupTitleFromStoredGame(game: DbGame): string {
  const raw = game.pgn?.trim();
  if (!raw) return game.opponent_name;
  const block = splitPgnDatabase(raw)[0];
  if (!block) return game.opponent_name;
  const w = parsePgnTagInBlock(block, "White")?.trim();
  const b = parsePgnTagInBlock(block, "Black")?.trim();
  if (w && b && w !== "?" && b !== "?") {
    return `${w} vs ${b}`;
  }
  return game.opponent_name;
}

function buildPlatformSavePayload(
  pgn: string,
  username: string,
  platform: "lichess" | "chesscom"
): PgnGameSavePayload | null {
  const fromName = tryBuildCloudSavePayloadFromPgn(pgn, username);
  if (fromName) {
    return { ...fromName, opponentPlatform: platform };
  }
  const block = splitPgnDatabase(pgn.trim())[0];
  if (!block) return null;
  const u = username.trim().toLowerCase();
  const white = parsePgnTagInBlock(block, "White")?.trim() ?? "";
  const black = parsePgnTagInBlock(block, "Black")?.trim() ?? "";
  if (white.toLowerCase() === u) {
    const p = tryBuildCloudSavePayloadFromSide(pgn, "white");
    if (p) return { ...p, opponentPlatform: platform };
  }
  if (black.toLowerCase() === u) {
    const p = tryBuildCloudSavePayloadFromSide(pgn, "black");
    if (p) return { ...p, opponentPlatform: platform };
  }
  return null;
}

const GameReviewer = dynamic(() => import("@/components/GameReviewer"), {
  ssr: false,
  loading: () => (
    <div className="w-full h-[60dvh] lg:h-[600px] bg-slate-900 rounded-lg animate-pulse flex items-center justify-center text-slate-700">
      Loading…
    </div>
  ),
});

export default function GamesPage() {
  const { t, lang } = useLanguage();
  const { isPremium, userId, email } = usePremium();
  const [games, setGames] = useState<DbGame[]>([]);
  const [filteredGames, setFilteredGames] = useState<DbGame[]>([]);
  const [stats, setStats] = useState({ total: 0, wins: 0, losses: 0, draws: 0, winRate: 0 });
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState("");
  const [filterResult, setFilterResult] = useState<'all' | 'win' | 'loss' | 'draw'>('all');
  const [gameKindFilter, setGameKindFilter] = useState<"all" | "human" | "arena">(
    "all"
  );
  const [selectedGame, setSelectedGame] = useState<DbGame | null>(null);
  // Active PGN being reviewed inline (either a saved game or an ad-hoc import).
  const [reviewPgn, setReviewPgn] = useState<string | null>(null);
  const [reviewSandbox, setReviewSandbox] = useState(false);
  const [reviewForceKey, setReviewForceKey] = useState(0);
  const [reviewSourceLabel, setReviewSourceLabel] = useState<string>("");
  const [showUpgrade, setShowUpgrade] = useState(false);
  const [currentPage, setCurrentPage] = useState(1);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [compactMobile, setCompactMobile] = useState(true);
  const gamesPerPage = 10;

  const reviewMaxPlies = isPremium ? Number.POSITIVE_INFINITY : FREE_MAX_PLIES;
  const reviewShowAllArrows = isPremium;
  const reviewCacheUserId = isPremium ? userId : null;

  const openReviewForGame = (game: DbGame) => {
    setReviewForceKey(0);
    setSelectedGame(game);
    setReviewSourceLabel(matchupTitleFromStoredGame(game));
    setReviewSandbox(false);
    setReviewPgn(game.pgn);
  };

  const openReviewForAdhoc = (pgn: string) => {
    setReviewForceKey(0);
    setSelectedGame(null);
    setReviewSourceLabel(t.review.import.adhocLabel);
    setReviewSandbox(false);
    setReviewPgn(pgn);
  };

  const openFreeAnalysis = () => {
    setReviewForceKey(0);
    setSelectedGame(null);
    setReviewSourceLabel(t.review.sandbox.title);
    setReviewPgn(null);
    setReviewSandbox(true);
  };

  const closeReview = () => {
    setReviewPgn(null);
    setReviewSandbox(false);
    setSelectedGame(null);
    setReviewSourceLabel("");
  };

  const pgnFileInputRef = useRef<HTMLInputElement>(null);
  const pgnScanGen = useRef(0);
  const [pgnImportOpen, setPgnImportOpen] = useState(false);
  const [pgnPlayerName, setPgnPlayerName] = useState("");
  const [pgnNameOptions, setPgnNameOptions] = useState<string[]>([]);
  const [pgnFileScanning, setPgnFileScanning] = useState(false);
  const [pgnSelectedFile, setPgnSelectedFile] = useState<File | null>(null);
  const [pgnImporting, setPgnImporting] = useState(false);

  const [platformImportUser, setPlatformImportUser] = useState("");
  const [platformImportKind, setPlatformImportKind] = useState<"lichess" | "chesscom">(
    "lichess"
  );
  const [platformImporting, setPlatformImporting] = useState(false);
  const [monthThemes, setMonthThemes] = useState<MonthThemeRow[]>([]);

  const analyzedBadge = (game: DbGame) =>
    isDbGameAnalyzed(game) ? (
      <Badge
        variant="outline"
        className="text-xs border-cyan-500/50 text-cyan-300 shrink-0"
      >
        {t.games.analyzedBadge}
      </Badge>
    ) : null;

  function matchesArenaAwareResult(
    game: DbGame,
    filter: "win" | "loss" | "draw"
  ): boolean {
    if (isArenaBotVsBotGame(game)) {
      const side = arenaBotVsBotSide(game.result_type, game.result);
      if (filter === "win") return side === "white";
      if (filter === "loss") return side === "black";
      return side === "draw";
    }
    return game.result === filter;
  }

  const loadGames = useCallback(async () => {
    setLoading(true);
    try {
      const data = await getUserGames();
      setGames(data);
    } catch (error) {
      console.error('Error loading games:', error);
    } finally {
      setLoading(false);
    }
  }, []);

  const loadStats = useCallback(async () => {
    const data = await getGamesStats();
    setStats(data);
  }, []);

  const handleSavedToGamesCloud = useCallback(
    (game?: DbGame) => {
      if (game) {
        setSelectedGame((prev) =>
          prev && prev.id === game.id ? { ...prev, ...game } : prev ?? game
        );
      }
      void loadGames();
      void loadStats();
    },
    [loadGames, loadStats]
  );

  useEffect(() => {
    void loadGames();
    void loadStats();
  }, [loadGames, loadStats]);

  useEffect(() => {
    applyFilters();
  }, [games, searchTerm, filterResult, gameKindFilter]);

  useEffect(() => {
    if (reviewPgn || reviewSandbox) return;
    setMonthThemes(getMonthThemeSummary(5));
  }, [reviewPgn, reviewSandbox, games.length]);

  const handlePgnFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    setPgnSelectedFile(f ?? null);
    setPgnPlayerName("");
    setPgnNameOptions([]);
    if (!f) {
      setPgnFileScanning(false);
      return;
    }
    if (f.size > MAX_PGN_FILE_BYTES) {
      setPgnFileScanning(false);
      toast.error(t.games.importPgnFileTooLarge);
      if (pgnFileInputRef.current) pgnFileInputRef.current.value = "";
      setPgnSelectedFile(null);
      return;
    }
    const gen = ++pgnScanGen.current;
    setPgnFileScanning(true);
    void f.text().then(
      (text) => {
        if (gen !== pgnScanGen.current) return;
        const names = listPlayerNamesFromPgn(text);
        setPgnNameOptions(names);
        if (names.length === 1) setPgnPlayerName(names[0]);
        setPgnFileScanning(false);
      },
      () => {
        if (gen !== pgnScanGen.current) return;
        setPgnNameOptions([]);
        setPgnFileScanning(false);
        toast.error(t.games.importPgnGenericError);
      }
    );
  };

  const handlePgnImport = async () => {
    if (!pgnSelectedFile) {
      toast.error(t.games.importPgnNoFile);
      return;
    }
    if (pgnFileScanning) return;
    if (pgnNameOptions.length === 0) {
      toast.error(t.games.importPgnNoNamesInFile);
      return;
    }
    if (!pgnPlayerName.trim()) {
      toast.error(t.games.importPgnSelectPlayer);
      return;
    }
    if (pgnSelectedFile.size > MAX_PGN_FILE_BYTES) {
      toast.error(t.games.importPgnFileTooLarge);
      return;
    }
    setPgnImporting(true);
    try {
      const text = await pgnSelectedFile.text();
      const { games } = parsePgnFileForGames(text, pgnPlayerName);
      if (games.length === 0) {
        toast.error(t.games.importPgnNoValidGames);
        return;
      }
      let ok = 0;
      let fail = 0;
      for (const payload of games) {
        try {
          await saveGameToCloud(payload);
          ok++;
        } catch {
          fail++;
        }
      }
      await loadGames();
      await loadStats();
      setPgnImportOpen(false);
      setPgnSelectedFile(null);
      setPgnPlayerName("");
      setPgnNameOptions([]);
      if (pgnFileInputRef.current) pgnFileInputRef.current.value = "";
      if (fail === 0) {
        toast.success(t.games.importPgnSuccess.replace("{count}", String(ok)));
      } else {
        toast.message(
          t.games.importPgnPartial.replace("{ok}", String(ok)).replace("{fail}", String(fail))
        );
      }
    } catch {
      toast.error(t.games.importPgnGenericError);
    } finally {
      setPgnImporting(false);
    }
  };

  const handlePlatformImport = async () => {
    const username = platformImportUser.trim();
    if (!username) {
      toast.error(t.games.platformImportUser);
      return;
    }
    setPlatformImporting(true);
    try {
      const endpoint =
        platformImportKind === "lichess"
          ? `/api/lichess?username=${encodeURIComponent(username)}`
          : `/api/chesscom?username=${encodeURIComponent(username)}`;
      const response = await fetch(endpoint);
      const data: unknown = await response.json().catch(() => null);

      if (platformImportKind === "lichess") {
        if (!response.ok) throw new Error(t.errors.lichessPlayerNotFound);
      } else if (
        !response.ok ||
        !data ||
        typeof data !== "object" ||
        ("error" in data && (data as { error?: string }).error)
      ) {
        const errKey =
          data && typeof data === "object" && "errorKey" in data
            ? (data as { errorKey?: string }).errorKey
            : undefined;
        const msg =
          errKey && errKey in t.errors
            ? (t.errors as Record<string, string>)[errKey]
            : data &&
                typeof data === "object" &&
                "error" in data &&
                typeof (data as { error?: string }).error === "string"
              ? (data as { error: string }).error
              : t.errors.genericError;
        throw new Error(msg);
      }

      if (!data || typeof data !== "object" || !Array.isArray((data as { games?: unknown }).games)) {
        throw new Error(t.games.platformImportEmpty);
      }

      const gamesData = (data as { games: { pgn?: string }[] }).games;
      if (gamesData.length === 0) {
        toast.error(t.games.platformImportEmpty);
        return;
      }

      const saved: DbGame[] = [];
      for (const g of gamesData.slice(0, 5)) {
        const pgn = typeof g.pgn === "string" ? g.pgn.trim() : "";
        if (!pgn) continue;
        const payload = buildPlatformSavePayload(pgn, username, platformImportKind);
        if (!payload) continue;
        try {
          const row = await saveGameToCloud(payload);
          if (row) saved.push(row);
        } catch {
          // continue with remaining games
        }
      }

      if (saved.length === 0) {
        toast.error(t.games.platformImportEmpty);
        return;
      }

      await loadGames();
      await loadStats();
      toast.success(
        t.games.platformImportSuccess.replace("{count}", String(saved.length))
      );
      openReviewForGame(saved[0]);
    } catch {
      toast.error(t.games.platformImportFailed);
    } finally {
      setPlatformImporting(false);
    }
  };

  const applyFilters = () => {
    let filtered = [...games];

    if (gameKindFilter === "human") {
      filtered = filtered.filter((g) => !isArenaBotVsBotGame(g));
    } else if (gameKindFilter === "arena") {
      filtered = filtered.filter(isArenaBotVsBotGame);
    }

    if (filterResult !== "all") {
      filtered = filtered.filter((g) =>
        matchesArenaAwareResult(g, filterResult)
      );
    }

    if (searchTerm) {
      filtered = filtered.filter((g) =>
        g.opponent_name.toLowerCase().includes(searchTerm.toLowerCase())
      );
    }

    setFilteredGames(filtered);
    setCurrentPage(1);
  };

  const handleDelete = async (gameId: string) => {
    if (!confirm(t.games.confirmDelete)) return;
    
    const success = await deleteGame(gameId);
    if (success) {
      loadGames();
      loadStats();
    }
  };

  // Multi-select helpers
  const toggleSelectGame = (gameId: string) => {
    setSelectedIds(prev => {
      const next = new Set(prev);
      if (next.has(gameId)) {
        next.delete(gameId);
      } else {
        next.add(gameId);
      }
      return next;
    });
  };

  const toggleSelectAll = () => {
    if (selectedIds.size === currentGames.length) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(currentGames.map(g => g.id)));
    }
  };

  const clearSelection = () => setSelectedIds(new Set());

  const handleBulkDelete = async () => {
    if (selectedIds.size === 0) return;
    const msg = t.games.confirmDeleteMultiple.replace('{count}', String(selectedIds.size));
    if (!confirm(msg)) return;

    for (const id of selectedIds) {
      await deleteGame(id);
    }
    setSelectedIds(new Set());
    loadGames();
    loadStats();
  };

  const handleBulkDownload = () => {
    if (selectedIds.size === 0) return;
    const selectedGames = filteredGames.filter(g => selectedIds.has(g.id));
    
    // Combine all PGNs into a single file
    const combinedPGN = selectedGames
      .map(g => g.pgn)
      .join('\n\n');
    
    const blob = new Blob([combinedPGN], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `chess-avatar_${selectedGames.length}-games_${new Date().toISOString().slice(0, 10)}.pgn`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const downloadPGN = (game: DbGame) => {
    const blob = new Blob([game.pgn], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${game.opponent_name}_${new Date(game.created_at).toLocaleDateString()}.pgn`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const getGameResultBadge = (game: DbGame) => {
    if (isArenaBotVsBotGame(game)) {
      let outcomeBadge: ReactNode;
      const side = arenaBotVsBotSide(game.result_type, game.result);
      if (side === "white") {
        outcomeBadge = (
          <Badge className="bg-slate-100 text-slate-900">
            {t.games.arenaOutcomeWhite}
          </Badge>
        );
      } else if (side === "black") {
        outcomeBadge = (
          <Badge className="bg-slate-800 text-slate-100">
            {t.games.arenaOutcomeBlack}
          </Badge>
        );
      } else {
        outcomeBadge = (
          <Badge className="bg-amber-700 text-white">
            {t.games.arenaOutcomeDraw}
          </Badge>
        );
      }
      return (
        <div className="flex flex-wrap items-center gap-1">
          <Badge
            variant="outline"
            className="border-violet-500 text-violet-300"
          >
            {t.games.badgeArenaBot}
          </Badge>
          {outcomeBadge}
        </div>
      );
    }
    switch (game.result) {
      case "win":
        return (
          <Badge className="bg-green-600 text-white">
            {t.games.resultBadgeYouWon}
          </Badge>
        );
      case "loss":
        return (
          <Badge className="bg-red-600 text-white">
            {t.games.resultBadgeYouLost}
          </Badge>
        );
      case "draw":
        return (
          <Badge className="bg-amber-600 text-white">
            {t.games.resultBadgeYouDraw}
          </Badge>
        );
      default:
        return <Badge>{game.result}</Badge>;
    }
  };

  const formatDuration = (seconds?: number) => {
    if (!seconds) return 'N/A';
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins}m ${secs}s`;
  };

  const formatDate = (dateString: string) => {
    return new Date(dateString).toLocaleDateString(lang === 'fr' ? 'fr-FR' : 'en-US', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });
  };

  // Pagination
  const indexOfLastGame = currentPage * gamesPerPage;
  const indexOfFirstGame = indexOfLastGame - gamesPerPage;
  const currentGames = filteredGames.slice(indexOfFirstGame, indexOfLastGame);
  const totalPages = Math.ceil(filteredGames.length / gamesPerPage);

  if (!isSupabaseConfigured) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-slate-950 via-blue-950 to-slate-900 py-8 px-4">
        <div className="max-w-7xl mx-auto">
          <Card className="bg-slate-900 border-amber-500/20">
            <CardContent className="pt-6">
              <p className="text-amber-300">⚠️ {t.games.supabaseNotConfigured}</p>
            </CardContent>
          </Card>
        </div>
      </div>
    );
  }

  if (reviewPgn || reviewSandbox) {
    return (
      <div className="bg-gradient-to-br from-slate-950 via-blue-950 to-slate-900 p-2 md:px-3 lg:h-[calc(100dvh-4rem)] lg:overflow-hidden">
        <div className="w-full max-w-[1920px] mx-auto flex flex-col gap-1 lg:h-full min-h-0">
          <div className="flex items-center justify-between gap-2 flex-wrap shrink-0">
            <Button
              onClick={closeReview}
              className="border-cyan-500/50 text-cyan-300 hover:bg-cyan-500/10 h-7"
              variant="outline"
              size="sm"
            >
              <ChevronLeft className="mr-1.5 h-4 w-4" />
              {t.games.backToHub}
            </Button>
            <div className="flex items-center gap-3 min-w-0">
              {selectedGame?.opponent_avatar && (
                <Image
                  src={selectedGame.opponent_avatar}
                  alt={selectedGame.opponent_name}
                  width={36}
                  height={36}
                  className="rounded-full shrink-0"
                />
              )}
              <div className="min-w-0">
                <h1 className="text-sm md:text-base font-bold text-cyan-300 truncate">
                  {t.games.reviewing} · {reviewSourceLabel}
                </h1>
                {selectedGame && (
                  <div className="text-xs text-slate-400 mt-0.5 flex items-center gap-2 flex-wrap">
                    <span>{formatDate(selectedGame.created_at)}</span>
                    <span>•</span>
                    {getGameResultBadge(selectedGame)}
                    {analyzedBadge(selectedGame)}
                  </div>
                )}
              </div>
            </div>
            <div className="flex items-center gap-2">
              {selectedGame && isDbGameAnalyzed(selectedGame) && (
                <Button
                  type="button"
                  onClick={() => setReviewForceKey(Date.now())}
                  variant="outline"
                  size="sm"
                  className="h-7 border-cyan-500/50 text-cyan-300 hover:bg-cyan-500/10"
                >
                  {t.games.reanalyze}
                </Button>
              )}
              {selectedGame && (
                <Button
                  onClick={() => downloadPGN(selectedGame)}
                  variant="outline"
                  size="sm"
                  className="h-7 border-cyan-500/50 text-cyan-300 hover:bg-cyan-500/10"
                >
                  <Download className="mr-2 h-4 w-4" />
                  PGN
                </Button>
              )}
            </div>
          </div>

          <div className="flex-1 min-h-0">
          <GameReviewer
            key={
              reviewSandbox && !reviewPgn
                ? "sandbox"
                : `${reviewPgn ?? "sandbox"}-${reviewForceKey}`
            }
            pgn={reviewPgn ?? ""}
            sandbox={reviewSandbox && !reviewPgn}
            isPremium={isPremium}
            maxPlies={reviewMaxPlies}
            showAllBestArrows={reviewShowAllArrows}
            cacheUserId={reviewCacheUserId}
            onRequestUpgrade={() => setShowUpgrade(true)}
            showSavedInGamesList={!!selectedGame}
            authUserId={userId}
            existingCloudGameId={selectedGame?.id ?? null}
            reviewCloudSavePlayerHint={null}
            opponentCoachConfig={selectedGame?.bot_config ?? null}
            cloudSaveContext={{
              playerColor:
                selectedGame?.player_color === "white" || selectedGame?.player_color === "black"
                  ? selectedGame.player_color
                  : undefined,
              emailLocalPart: email?.split("@")[0] ?? null,
            }}
            onSavedToGamesCloud={handleSavedToGamesCloud}
          />
        </div>

        <UpgradeModal
          open={showUpgrade}
          onOpenChange={setShowUpgrade}
          userId={userId}
          email={email}
          reason="coach"
        />
      </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-950 via-blue-950 to-slate-900 py-8 px-4">
      <div className="max-w-7xl mx-auto space-y-6">
        {/* Header */}
        <div className="text-center max-w-2xl mx-auto">
          <h1 className="text-3xl font-bold neon-cyan mb-2">{t.games.title}</h1>
          <p className="text-cyan-400/70">{t.games.subtitle}</p>
        </div>

        {/* Primary: import + review — job #1 of this page */}
        <section
          aria-label={t.games.quickReviewSection}
          className="space-y-3 rounded-xl border border-cyan-500/25 bg-slate-900/60 p-4 md:p-5"
        >
          <div className="space-y-1">
            <h2 className="text-lg md:text-xl font-bold text-cyan-300">
              {t.games.quickReviewSection}
            </h2>
            <p className="text-sm text-slate-400">
              {t.games.quickReviewSectionHint}
            </p>
          </div>
          <PgnImportCard onPgnReady={openReviewForAdhoc} />
          <div className="rounded-lg border border-slate-800 bg-slate-950/50 p-3 space-y-2">
            <p className="text-sm font-medium text-cyan-200">{t.games.platformImportTitle}</p>
            <div className="flex flex-col sm:flex-row gap-2">
              <Input
                value={platformImportUser}
                onChange={(e) => setPlatformImportUser(e.target.value)}
                placeholder={t.games.platformImportUser}
                className="bg-slate-900 border-slate-700 text-slate-200 h-9"
                disabled={platformImporting}
              />
              <select
                value={platformImportKind}
                onChange={(e) =>
                  setPlatformImportKind(e.target.value as "lichess" | "chesscom")
                }
                disabled={platformImporting}
                className="flex h-9 rounded-md border border-slate-700 bg-slate-900 px-3 text-sm text-slate-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-500/50 disabled:opacity-50 sm:min-w-[8.5rem]"
              >
                <option value="lichess">{t.games.platformImportLichess}</option>
                <option value="chesscom">{t.games.platformImportChesscom}</option>
              </select>
              <Button
                type="button"
                onClick={() => void handlePlatformImport()}
                disabled={platformImporting || !platformImportUser.trim()}
                className="bg-cyan-600 hover:bg-cyan-500 h-9 shrink-0"
              >
                {platformImporting ? (
                  <>
                    <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                    {t.analyzing}
                  </>
                ) : (
                  t.games.platformImportButton
                )}
              </Button>
            </div>
          </div>
          <Button
            type="button"
            variant="outline"
            onClick={openFreeAnalysis}
            className="border-cyan-500/50 text-cyan-200 hover:bg-cyan-500/10"
          >
            {t.review.sandbox.title}
          </Button>
          <p className="text-xs text-slate-500">{t.review.sandbox.hint}</p>
        </section>

        {/* Library — saved games */}
        <div className="pt-2 space-y-1">
          <h2 className="text-lg md:text-xl font-bold text-slate-200">
            {t.games.librarySection}
          </h2>
          <p className="text-sm text-slate-500">{t.games.librarySectionHint}</p>
        </div>

        {/* Statistiques */}
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          <Card className="bg-slate-900 border-cyan-500/20">
            <CardContent className="pt-6">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm text-slate-400">{t.games.totalGames}</p>
                  <p className="text-3xl font-bold text-cyan-300">{stats.total}</p>
                </div>
                <Trophy className="h-8 w-8 text-cyan-500/50" />
              </div>
            </CardContent>
          </Card>

          <Card className="bg-slate-900 border-green-500/20">
            <CardContent className="pt-6">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm text-slate-400">{t.games.victories}</p>
                  <p className="text-3xl font-bold text-green-400">{stats.wins}</p>
                </div>
                <TrendingUp className="h-8 w-8 text-green-500/50" />
              </div>
            </CardContent>
          </Card>

          <Card className="bg-slate-900 border-red-500/20">
            <CardContent className="pt-6">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm text-slate-400">{t.games.defeats}</p>
                  <p className="text-3xl font-bold text-red-400">{stats.losses}</p>
                </div>
                <Target className="h-8 w-8 text-red-500/50" />
              </div>
            </CardContent>
          </Card>

          <Card className="bg-slate-900 border-amber-500/20">
            <CardContent className="pt-6">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm text-slate-400">{t.games.winRate}</p>
                  <p className="text-3xl font-bold text-amber-400">{stats.winRate.toFixed(0)}%</p>
                </div>
                <Trophy className="h-8 w-8 text-amber-500/50" />
              </div>
            </CardContent>
          </Card>
        </div>
        <p className="text-xs text-slate-500 text-center -mt-2">
          {t.games.statsExcludeArena}
        </p>

        <Card className="bg-slate-900 border-violet-500/20">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm text-violet-200">
              {t.review.themes.monthTitle}
            </CardTitle>
          </CardHeader>
          <CardContent className="pt-0">
            {monthThemes.length === 0 ? (
              <p className="text-xs text-slate-500">{t.review.themes.monthEmpty}</p>
            ) : (
              <ul className="space-y-1">
                {monthThemes.map((th) => (
                  <li
                    key={th.theme}
                    className="flex items-center justify-between text-sm text-slate-200"
                  >
                    <span>
                      {(t.review.themes as Record<string, string>)[th.theme] ??
                        th.theme}
                    </span>
                    <span className="text-slate-400 text-xs">
                      ×{th.count} · {th.totalCpl} cpl
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        {/* Filtres et Recherche */}
        <Card className="bg-slate-900 border-cyan-500/20">
          <CardContent className="pt-6">
            <div className="flex flex-col md:flex-row gap-4">
              <div className="flex-1">
                <div className="relative">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                  <Input
                    placeholder={t.games.searchOpponent}
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    className="pl-10 bg-slate-950 border-slate-700 text-slate-200"
                  />
                </div>
              </div>
              <div className="flex gap-2">
                <Button
                  variant={filterResult === 'all' ? 'default' : 'outline'}
                  onClick={() => setFilterResult('all')}
                  className={filterResult === 'all' ? 'bg-cyan-600' : 'border-slate-600'}
                >
                  {t.games.all}
                </Button>
                <Button
                  variant={filterResult === 'win' ? 'default' : 'outline'}
                  onClick={() => setFilterResult('win')}
                  className={filterResult === 'win' ? 'bg-green-600' : 'border-slate-600'}
                >
                  {t.games.victories}
                </Button>
                <Button
                  variant={filterResult === 'loss' ? 'default' : 'outline'}
                  onClick={() => setFilterResult('loss')}
                  className={filterResult === 'loss' ? 'bg-red-600' : 'border-slate-600'}
                >
                  {t.games.defeats}
                </Button>
                <Button
                  variant={filterResult === 'draw' ? 'default' : 'outline'}
                  onClick={() => setFilterResult('draw')}
                  className={filterResult === 'draw' ? 'bg-amber-600' : 'border-slate-600'}
                >
                  {t.games.draws}
                </Button>
              </div>
            </div>
            <div className="flex flex-wrap gap-2 mt-4 pt-4 border-t border-slate-800">
              <Button
                type="button"
                variant={gameKindFilter === "all" ? "default" : "outline"}
                onClick={() => setGameKindFilter("all")}
                size="sm"
                className={
                  gameKindFilter === "all"
                    ? "bg-indigo-600 text-white"
                    : "border-slate-600"
                }
              >
                {t.games.filterGameKindAll}
              </Button>
              <Button
                type="button"
                variant={gameKindFilter === "human" ? "default" : "outline"}
                onClick={() => setGameKindFilter("human")}
                size="sm"
                className={
                  gameKindFilter === "human"
                    ? "bg-cyan-600 text-white"
                    : "border-slate-600"
                }
              >
                {t.games.filterGameKindHuman}
              </Button>
              <Button
                type="button"
                variant={gameKindFilter === "arena" ? "default" : "outline"}
                onClick={() => setGameKindFilter("arena")}
                size="sm"
                className={
                  gameKindFilter === "arena"
                    ? "bg-violet-600 text-white"
                    : "border-slate-600"
                }
              >
                {t.games.filterGameKindArena}
              </Button>
            </div>
            <div className="flex flex-col sm:flex-row sm:items-end gap-3 mt-4 pt-4 border-t border-slate-800">
              <Button
                type="button"
                variant="outline"
                onClick={() => setPgnImportOpen(true)}
                className="border-cyan-500/50 text-cyan-300 hover:bg-cyan-500/10 gap-2 w-full sm:w-auto"
              >
                <Upload className="h-4 w-4" />
                {t.games.importPgn}
              </Button>
            </div>
          </CardContent>
        </Card>

        {/* Liste des parties */}
        <Card className="bg-slate-900 border-cyan-500/20">
          <CardHeader>
            <div className="flex items-center justify-between">
              <CardTitle className="text-cyan-100">
                {t.games.history} ({filteredGames.length})
              </CardTitle>
              <div className="flex items-center gap-2">
                <Button
                  variant={compactMobile ? "default" : "outline"}
                  size="sm"
                  onClick={() => setCompactMobile((v) => !v)}
                  className={`md:hidden text-xs ${compactMobile ? "bg-cyan-600" : "border-slate-600"}`}
                >
                  {lang === "fr" ? "Compact" : "Compact"}
                </Button>
                {currentGames.length > 0 && (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={toggleSelectAll}
                    className="text-slate-400 hover:text-cyan-300 hover:bg-cyan-500/10 gap-2"
                  >
                    {selectedIds.size === currentGames.length && currentGames.length > 0 ? (
                      <CheckSquare className="h-4 w-4 text-cyan-400" />
                    ) : (
                      <Square className="h-4 w-4" />
                    )}
                    <span className="text-xs">
                      {selectedIds.size === currentGames.length && currentGames.length > 0
                        ? t.games.deselectAll
                        : t.games.selectAll}
                    </span>
                  </Button>
                )}
              </div>
            </div>
          </CardHeader>
          <CardContent>
            {loading ? (
              <div className="text-center py-12">
                <div className="inline-block animate-spin rounded-full h-12 w-12 border-b-2 border-cyan-500"></div>
                <p className="text-slate-400 mt-4">{t.games.loading}</p>
              </div>
            ) : currentGames.length === 0 ? (
              <div className="text-center py-12">
                <Trophy className="h-16 w-16 text-slate-600 mx-auto mb-4" />
                <p className="text-slate-400 mb-2">{t.games.noGamesFound}</p>
                <p className="text-sm text-slate-500">
                  {searchTerm || filterResult !== 'all' 
                    ? t.games.tryModifyFilters
                    : t.games.startPlaying}
                </p>
              </div>
            ) : (
              <>
                <div className="space-y-3">
                  {currentGames.map((game) => (
                    <div
                      key={game.id}
                      className={`${compactMobile ? "p-3" : "p-4"} bg-slate-950 rounded-lg border transition-all ${
                        selectedIds.has(game.id)
                          ? 'border-cyan-500 bg-cyan-500/5'
                          : 'border-slate-800 hover:border-cyan-500/50'
                      }`}
                    >
                      <div className={`flex ${compactMobile ? "flex-col" : "flex-col sm:flex-row"} sm:items-center justify-between gap-3`}>
                        <div className="flex items-center gap-3 flex-1 min-w-0">
                          {/* Checkbox */}
                          <button
                            onClick={() => toggleSelectGame(game.id)}
                            className="flex-shrink-0 text-slate-400 hover:text-cyan-400 transition-colors"
                          >
                            {selectedIds.has(game.id) ? (
                              <CheckSquare className={`${compactMobile ? "h-4 w-4" : "h-5 w-5"} text-cyan-400`} />
                            ) : (
                              <Square className={`${compactMobile ? "h-4 w-4" : "h-5 w-5"}`} />
                            )}
                          </button>
                          {game.opponent_avatar && (
                            <Image 
                              src={game.opponent_avatar} 
                              alt={game.opponent_name}
                              width={compactMobile ? 34 : 40}
                              height={compactMobile ? 34 : 40}
                              className="rounded-full"
                            />
                          )}
                          <div className="flex-1 min-w-0">
                            <div className={`flex items-center gap-2 mb-1 ${compactMobile ? "flex-wrap" : ""}`}>
                              <h3 className={`font-semibold text-slate-200 ${compactMobile ? "text-sm truncate max-w-[140px]" : ""}`}>{game.opponent_name}</h3>
                              {getGameResultBadge(game)}
                              {analyzedBadge(game)}
                              {game.opponent_platform && (
                                <Badge variant="outline" className="text-xs">
                                  {game.opponent_platform}
                                </Badge>
                              )}
                            </div>
                            <div className={`${compactMobile ? "grid grid-cols-2 gap-x-3 gap-y-1" : "flex items-center gap-4"} text-xs text-slate-400`}>
                              <span className="flex items-center gap-1">
                                <Calendar className="h-3 w-3" />
                                {formatDate(game.created_at)}
                              </span>
                              <span className="flex items-center gap-1">
                                <Clock className="h-3 w-3" />
                                {formatDuration(game.duration_seconds)}
                              </span>
                              <span>{t.games.moves}: {game.moves_count}</span>
                              <span className="capitalize">
                                {t.games.color}:{" "}
                                {isArenaBotVsBotGame(game)
                                  ? t.games.colorArenaBots
                                  : game.player_color === "white"
                                    ? t.games.white
                                    : t.games.black}
                              </span>
                            </div>
                          </div>
                        </div>
                        
                        <div className={`flex ${compactMobile ? "w-full justify-end" : ""} gap-1.5 sm:gap-2`}>
                          <Button
                            size={compactMobile ? "icon" : "sm"}
                            variant="outline"
                            onClick={() => openReviewForGame(game)}
                            className={`border-cyan-500/50 text-cyan-300 hover:bg-cyan-500/10 ${compactMobile ? "h-8 w-8" : ""}`}
                            title={t.games.viewGame}
                          >
                            <Eye className={`${compactMobile ? "h-3.5 w-3.5" : "h-4 w-4"}`} />
                          </Button>
                          <Button
                            size={compactMobile ? "icon" : "sm"}
                            variant="outline"
                            onClick={() => downloadPGN(game)}
                            className={`border-cyan-500/50 text-cyan-300 hover:bg-cyan-500/10 ${compactMobile ? "h-8 w-8" : ""}`}
                            title={t.games.downloadPGN}
                          >
                            <Download className={`${compactMobile ? "h-3.5 w-3.5" : "h-4 w-4"}`} />
                          </Button>
                          <Button
                            size={compactMobile ? "icon" : "sm"}
                            variant="outline"
                            onClick={() => handleDelete(game.id)}
                            className={`border-red-500/50 text-red-300 hover:bg-red-500/10 ${compactMobile ? "h-8 w-8" : ""}`}
                            title={t.games.delete}
                          >
                            <Trash2 className={`${compactMobile ? "h-3.5 w-3.5" : "h-4 w-4"}`} />
                          </Button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>

                {/* Pagination */}
                {totalPages > 1 && (
                  <div className="flex items-center justify-center gap-2 mt-6">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setCurrentPage(p => Math.max(1, p - 1))}
                      disabled={currentPage === 1}
                      className="border-slate-600"
                    >
                      <ChevronLeft className="h-4 w-4" />
                    </Button>
                    <span className="text-sm text-slate-400">
                      {t.games.page} {currentPage} {t.games.of} {totalPages}
                    </span>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))}
                      disabled={currentPage === totalPages}
                      className="border-slate-600"
                    >
                      <ChevronRight className="h-4 w-4" />
                    </Button>
                  </div>
                )}
              </>
            )}
          </CardContent>
        </Card>

        <Dialog
          open={pgnImportOpen}
          onOpenChange={(open) => {
            setPgnImportOpen(open);
            if (!open) {
              pgnScanGen.current += 1;
              setPgnSelectedFile(null);
              setPgnPlayerName("");
              setPgnNameOptions([]);
              setPgnFileScanning(false);
              if (pgnFileInputRef.current) pgnFileInputRef.current.value = "";
            }
          }}
        >
          <DialogContent className="border-slate-800 bg-slate-900 text-slate-100 sm:max-w-md">
            <DialogHeader>
              <DialogTitle>{t.games.importPgnTitle}</DialogTitle>
              <DialogDescription>{t.games.importPgnHint}</DialogDescription>
            </DialogHeader>
            <div className="space-y-4 py-2">
              <div className="space-y-2">
                <Label className="text-slate-300">{t.games.choosePgnFile}</Label>
                <input
                  ref={pgnFileInputRef}
                  type="file"
                  accept=".pgn,text/plain"
                  className="hidden"
                  onChange={handlePgnFileChange}
                />
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => pgnFileInputRef.current?.click()}
                  className="w-full border-slate-600 text-slate-200"
                >
                  {pgnSelectedFile ? pgnSelectedFile.name : t.games.choosePgnFile}
                </Button>
              </div>
              <div className="space-y-2">
                <Label htmlFor="pgn-player-select" className="text-slate-300">
                  {t.games.importPgnPickPlayer}
                </Label>
                {pgnFileScanning ? (
                  <p className="text-sm text-slate-500 flex items-center gap-2 min-h-10">
                    <Loader2 className="h-4 w-4 animate-spin shrink-0" />
                    {t.games.importPgnReadingFile}
                  </p>
                ) : (
                  <select
                    id="pgn-player-select"
                    value={pgnPlayerName}
                    onChange={(e) => setPgnPlayerName(e.target.value)}
                    disabled={!pgnSelectedFile || pgnNameOptions.length === 0}
                    className="flex h-10 w-full rounded-md border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-500/50 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <option value="">{t.games.importPgnPickPlaceholder}</option>
                    {pgnNameOptions.map((n) => (
                      <option key={n} value={n}>
                        {n}
                      </option>
                    ))}
                  </select>
                )}
              </div>
            </div>
            <DialogFooter className="gap-2 sm:gap-0">
              <Button
                type="button"
                variant="ghost"
                onClick={() => setPgnImportOpen(false)}
                disabled={pgnImporting}
                className="text-slate-400"
              >
                {t.games.cancelSelection}
              </Button>
              <Button
                type="button"
                onClick={() => void handlePgnImport()}
                disabled={
                  pgnImporting ||
                  pgnFileScanning ||
                  !pgnSelectedFile ||
                  !pgnPlayerName.trim()
                }
                className="bg-cyan-600 hover:bg-cyan-500"
              >
                {pgnImporting ? (
                  <>
                    <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                    {t.games.importPgnInProgress}
                  </>
                ) : (
                  t.games.importPgnButton
                )}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>


        {/* Floating bulk action bar */}
        {selectedIds.size > 0 && (
          <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50 animate-in slide-in-from-bottom-4 fade-in duration-200">
            <div className="flex items-center gap-3 px-5 py-3 bg-slate-900 border border-cyan-500/40 rounded-xl shadow-2xl shadow-cyan-900/30 backdrop-blur-sm">
              <span className="text-sm text-cyan-300 font-semibold whitespace-nowrap">
                {selectedIds.size} {t.games.selected}
              </span>
              
              <div className="w-px h-6 bg-slate-700" />

              <Button
                size="sm"
                variant="outline"
                onClick={handleBulkDownload}
                className="border-cyan-500/50 text-cyan-300 hover:bg-cyan-500/10 gap-1.5"
              >
                <Download className="h-4 w-4" />
                {t.games.downloadSelected}
              </Button>

              <Button
                size="sm"
                variant="outline"
                onClick={handleBulkDelete}
                className="border-red-500/50 text-red-300 hover:bg-red-500/10 gap-1.5"
              >
                <Trash2 className="h-4 w-4" />
                {t.games.deleteSelected}
              </Button>

              <div className="w-px h-6 bg-slate-700" />

              <Button
                size="sm"
                variant="ghost"
                onClick={clearSelection}
                className="text-slate-400 hover:text-slate-200 p-1.5"
                title={t.games.cancelSelection}
              >
                <X className="h-4 w-4" />
              </Button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
