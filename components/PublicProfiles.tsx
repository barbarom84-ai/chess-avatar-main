"use client";

import { useLanguage } from "@/lib/language-context";
import { useState, useEffect, useCallback, useRef } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Alert, AlertDescription } from "@/components/ui/alert";
import {
  Library,
  Search,
  Play,
  Download,
  Loader2,
  Globe,
  Database,
  Settings,
  Filter,
  ArrowUpDown,
  Lock,
  Unlock,
  Users,
  User,
  CopyMinus,
  MessageCircle,
} from "lucide-react";
import {
  getFilteredProfiles,
  updateProfile,
  type ProfileFilter,
  type ProfilePlatformFilter,
  type ProfileSort,
} from "@/lib/supabase-storage";
import {
  classifyFetchFailure,
  fetchErrorCopy,
  withTimeout,
} from "@/lib/fetch-errors";
import { isSupabaseConfigured, supabase, type DbProfile } from "@/lib/supabase";
import { prepareConfigForExport } from "@/lib/forced-line-utils";
import { OPENINGS_DATABASE } from "@/lib/openings-library";
import { useRouter } from "next/navigation";
import ProfileDetailsModal from "./ProfileDetailsModal";
import FetchErrorState from "@/components/FetchErrorState";
import AvatarCardViewToggle from "@/components/AvatarCardViewToggle";
import AvatarLibraryCard from "@/components/AvatarLibraryCard";
import { AvatarTradingCardGrid } from "@/components/AvatarTradingCard";
import {
  readPlayViewMode,
  writePlayViewMode,
  type LibraryViewMode,
} from "@/lib/library-view-mode";
import { toast } from "sonner";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";

const LIBRARY_STORAGE_PLATFORM = "chess-avatar.library.platform";
const LIBRARY_STORAGE_DEDUPE = "chess-avatar.library.dedupe";
const LIBRARY_STORAGE_LIMIT = "chess-avatar.library.limit";
const PAGE_SIZE_OPTIONS = [25, 50, 100, 150] as const;

function playStyleLabel(
  playStyle: string,
  t: ReturnType<typeof useLanguage>["t"]
): string {
  const map: Record<string, string> = {
    agressif: t.engineConfig.playStyleAggressive,
    solide: t.engineConfig.playStyleSolid,
    équilibré: t.engineConfig.playStyleBalanced,
    positionnel: t.engineConfig.playStylePositional,
    tactique: t.engineConfig.playStyleTactical,
  };
  return map[playStyle] || playStyle;
}

export default function PublicProfiles() {
  const { lang, t } = useLanguage();
  const router = useRouter();
  const [profiles, setProfiles] = useState<DbProfile[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [filter, setFilter] = useState<ProfileFilter>("all");
  const [sort, setSort] = useState<ProfileSort>("date");
  const [platformFilter, setPlatformFilter] =
    useState<ProfilePlatformFilter>("all");
  /** Réduit les doublons (même pseudo + plateforme). Activé par défaut. */
  const [dedupeByIdentity, setDedupeByIdentity] = useState(true);
  const [pageLimit, setPageLimit] = useState<number>(50);
  const [viewMode, setViewMode] = useState<LibraryViewMode>("cards");
  const [selectedProfile, setSelectedProfile] = useState<DbProfile | null>(null);
  const [showDetailsModal, setShowDetailsModal] = useState(false);
  const [currentUserId, setCurrentUserId] = useState<string | null>(null);
  const searchQueryRef = useRef(searchQuery);

  useEffect(() => {
    searchQueryRef.current = searchQuery;
  }, [searchQuery]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      const p = localStorage.getItem(LIBRARY_STORAGE_PLATFORM);
      if (p === "lichess" || p === "chesscom" || p === "all") {
        setPlatformFilter(p);
      }
      const d = localStorage.getItem(LIBRARY_STORAGE_DEDUPE);
      if (d === "1") setDedupeByIdentity(true);
      else if (d === "0") setDedupeByIdentity(false);
      const l = localStorage.getItem(LIBRARY_STORAGE_LIMIT);
      const n = l ? parseInt(l, 10) : NaN;
      if (PAGE_SIZE_OPTIONS.includes(n as (typeof PAGE_SIZE_OPTIONS)[number])) {
        setPageLimit(n);
      }
      setViewMode(readPlayViewMode());
    } catch {
      /* ignore */
    }
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    localStorage.setItem(LIBRARY_STORAGE_PLATFORM, platformFilter);
  }, [platformFilter]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    localStorage.setItem(LIBRARY_STORAGE_DEDUPE, dedupeByIdentity ? '1' : '0');
  }, [dedupeByIdentity]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    localStorage.setItem(LIBRARY_STORAGE_LIMIT, String(pageLimit));
  }, [pageLimit]);

  const loadProfiles = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const data = await withTimeout(
        getFilteredProfiles(
          filter,
          sort,
          pageLimit,
          searchQueryRef.current,
          {
            platform: platformFilter,
            dedupeByUsernamePlatform: dedupeByIdentity,
            throwOnError: true,
          }
        ),
        15_000,
        "Library request timed out"
      );
      setProfiles(data);
    } catch (err) {
      setProfiles([]);
      setLoadError(
        fetchErrorCopy(classifyFetchFailure(err).kind, {
          offline: t.library.offlineError,
          timeout: t.library.timeoutError,
          network: t.library.networkError,
          generic: t.library.loadError,
        })
      );
    } finally {
      setLoading(false);
    }
  }, [
    filter,
    sort,
    pageLimit,
    platformFilter,
    dedupeByIdentity,
    t.library.offlineError,
    t.library.timeoutError,
    t.library.networkError,
    t.library.loadError,
  ]);

  useEffect(() => {
    if (isSupabaseConfigured && supabase) {
      void loadProfiles();
      supabase.auth.getUser().then(({ data }) => {
        setCurrentUserId(data.user?.id ?? null);
      });
    } else {
      setLoading(false);
    }
  }, [filter, sort, loadProfiles]);

  const handleSearch = async () => {
    loadProfiles();
  };

  const handleFilterChange = (newFilter: ProfileFilter) => {
    setFilter(newFilter);
  };

  const handleSortChange = (newSort: ProfileSort) => {
    setSort(newSort);
  };

  const handlePlayAgainst = (profile: DbProfile) => {
    const configParam = encodeURIComponent(JSON.stringify(profile.config));
    router.push(`/play?config=${configParam}`);
  };

  const handleDownload = (profile: DbProfile) => {
    const exportConfig = prepareConfigForExport(profile.config, {
      openingsDatabase: OPENINGS_DATABASE,
    });
    const dataStr = "data:text/json;charset=utf-8," + encodeURIComponent(JSON.stringify(exportConfig, null, 2));
    const downloadAnchorNode = document.createElement('a');
    downloadAnchorNode.setAttribute("href", dataStr);
    downloadAnchorNode.setAttribute("download", `${profile.username}_profile.json`);
    document.body.appendChild(downloadAnchorNode);
    downloadAnchorNode.click();
    downloadAnchorNode.remove();
  };

  const handleViewDetails = (profile: DbProfile) => {
    setSelectedProfile(profile);
    setShowDetailsModal(true);
  };

  const handleUpdateProfile = async (id: string, updates: Partial<DbProfile>): Promise<boolean> => {
    const res = await updateProfile(id, updates);
    if (res.success) {
      setSelectedProfile((prev) => {
        if (!prev || prev.id !== id) return prev;
        return {
          ...prev,
          ...updates,
          config: updates.config !== undefined ? updates.config : prev.config,
          stats: updates.stats !== undefined ? updates.stats : prev.stats,
          is_public: updates.is_public !== undefined ? updates.is_public : prev.is_public,
          updated_at: new Date().toISOString(),
        };
      });
      await loadProfiles();
      toast.success(t.profile.profileUpdated);
      return true;
    }
    toast.error(res.error || 'Error');
    return false;
  };

  const isOwner = (profile: DbProfile) => currentUserId === profile.user_id;

  const chipActive = (active: boolean, tone: "purple" | "cyan" | "indigo") => {
    if (!active) {
      return "bg-slate-950 border-slate-700 text-slate-300 hover:border-slate-500";
    }
    if (tone === "cyan") return "bg-cyan-600 text-white border-cyan-700";
    if (tone === "indigo") return "bg-indigo-600 text-white border-indigo-700";
    return "bg-purple-600 text-white border-purple-700";
  };

  return (
    <Card className="bg-slate-900 border-slate-800">
      <CardHeader className="pb-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle className="flex items-center gap-2">
            <Library className="h-5 w-5 text-purple-400" />
            {t.library.title}
          </CardTitle>
          <div className="flex items-center gap-2">
            <AvatarCardViewToggle
              mode={viewMode}
              onChange={(m) => {
                setViewMode(m);
                writePlayViewMode(m);
              }}
            />
            <Badge variant="outline" className="text-purple-400 border-purple-400">
              {t.library.profilesShown.replace("{count}", String(profiles.length))}
            </Badge>
          </div>
        </div>
      </CardHeader>

      <CardContent className="space-y-3">
        <div className="rounded-xl border border-slate-800/80 bg-slate-950/40 p-3 space-y-3">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <div className="relative min-w-0 flex-1">
              <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-500 pointer-events-none" />
              <Input
                placeholder={t.library.searchPlaceholder}
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && handleSearch()}
                className="pl-9 bg-slate-950 border-slate-700 text-slate-100"
              />
            </div>
            <Button
              onClick={handleSearch}
              disabled={loading}
              className="bg-purple-600 hover:bg-purple-500 text-white shrink-0"
            >
              {loading ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Search className="h-4 w-4" />
              )}
            </Button>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <Filter className="h-3.5 w-3.5 text-slate-500 shrink-0" />
            {(
              [
                ["all", t.library.all, Users],
                ["public", t.library.public, Unlock],
                ["private", t.library.private, Lock],
                ["my", t.library.myProfiles, User],
              ] as const
            ).map(([key, label, Icon]) => (
              <Button
                key={key}
                size="sm"
                variant={filter === key ? "default" : "outline"}
                onClick={() => handleFilterChange(key)}
                className={chipActive(filter === key, "purple")}
              >
                <Icon className="h-3 w-3" />
                <span className="hidden sm:inline">{label}</span>
              </Button>
            ))}
            <span className="mx-1 h-4 w-px bg-slate-700 hidden sm:block" />
            <ArrowUpDown className="h-3.5 w-3.5 text-slate-500 shrink-0" />
            {(
              [
                ["date", t.library.date],
                ["elo", t.library.elo],
                ["name", t.library.name],
                ["difficulty", t.library.difficulty],
              ] as const
            ).map(([key, label]) => (
              <Button
                key={key}
                size="sm"
                variant={sort === key ? "default" : "outline"}
                onClick={() => handleSortChange(key)}
                className={chipActive(sort === key, "cyan")}
              >
                {label}
              </Button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-slate-800">
            <Globe className="h-3.5 w-3.5 text-slate-500 shrink-0" />
            {(
              [
                ["all", t.library.platformAll, "indigo"],
                ["lichess", t.library.platformLichess, "indigo"],
                ["chesscom", t.library.platformChesscom, "indigo"],
              ] as const
            ).map(([key, label]) => (
              <Button
                key={key}
                size="sm"
                variant={platformFilter === key ? "default" : "outline"}
                onClick={() => setPlatformFilter(key)}
                className={chipActive(platformFilter === key, "indigo")}
              >
                {label}
              </Button>
            ))}
            <div className="flex items-center gap-2 ml-auto min-w-0">
              <div className="flex items-center gap-2 rounded-md border border-slate-800 bg-slate-950/60 px-2 py-1">
                <CopyMinus className="h-3.5 w-3.5 text-amber-400 shrink-0" />
                <Label
                  htmlFor="library-dedupe"
                  className="text-[11px] text-slate-300 cursor-pointer whitespace-nowrap"
                >
                  {t.library.dedupeTitle}
                </Label>
                <Switch
                  id="library-dedupe"
                  checked={dedupeByIdentity}
                  onCheckedChange={setDedupeByIdentity}
                />
              </div>
              <select
                id="library-page-limit"
                aria-label={t.library.pageSize}
                className="rounded-md border border-slate-700 bg-slate-950 px-2 py-1.5 text-sm text-slate-100"
                value={pageLimit}
                onChange={(e) => setPageLimit(Number(e.target.value))}
              >
                {PAGE_SIZE_OPTIONS.map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>

        {!isSupabaseConfigured ? (
          <Alert className="bg-orange-900/10 border-orange-700">
            <Database className="h-4 w-4 text-orange-400" />
            <AlertDescription className="text-orange-300 text-sm">
              {t.library.needsSupabase} {t.library.checkDocs}
            </AlertDescription>
          </Alert>
        ) : loading ? (
          <div className="flex items-center justify-center py-12">
            <Loader2 className="h-8 w-8 animate-spin text-slate-400" />
          </div>
        ) : loadError ? (
          <FetchErrorState
            title={t.library.title}
            message={loadError}
            offline={/offline|hors ligne/i.test(loadError)}
            retryLabel={t.library.retry}
            onRetry={() => void loadProfiles()}
            compact
          />
        ) : profiles.length === 0 ? (
          <Alert className="bg-slate-950 border-slate-800">
            <AlertDescription className="text-slate-400 text-sm">
              {searchQuery ? t.library.noProfiles : t.library.noPublicProfiles}
            </AlertDescription>
          </Alert>
        ) : viewMode === "cards" || viewMode === "compact" ? (
          <AvatarTradingCardGrid compact={viewMode === "compact"}>
            {profiles.map((profile) => (
              <AvatarLibraryCard
                key={profile.id}
                profile={profile}
                size={viewMode === "compact" ? "sm" : "lg"}
                onPlay={handlePlayAgainst}
                onDetails={handleViewDetails}
                onDownload={handleDownload}
              />
            ))}
          </AvatarTradingCardGrid>
        ) : (
          <div className="space-y-2">
            {profiles.map((profile) => (
              <div
                key={profile.id}
                className="rounded-xl border border-slate-800 bg-slate-950/80 p-3 hover:border-purple-600/50 transition-colors"
              >
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between min-w-0">
                  <div className="min-w-0 flex-1 space-y-2">
                    <div className="flex flex-wrap items-center gap-2 min-w-0">
                      <h3
                        className="font-semibold text-slate-100 truncate"
                        title={profile.username}
                      >
                        {profile.username}
                      </h3>
                      <Badge
                        variant="outline"
                        className={`text-[10px] shrink-0 ${
                          profile.platform === "chesscom"
                            ? "border-green-500 text-green-300 bg-green-500/10"
                            : "border-blue-500 text-blue-300 bg-blue-500/10"
                        }`}
                      >
                        {profile.platform === "chesscom" ? "Chess.com" : "Lichess"}
                      </Badge>
                      {profile.is_public ? (
                        <Unlock className="h-3.5 w-3.5 text-green-400 shrink-0" />
                      ) : (
                        <Lock className="h-3.5 w-3.5 text-orange-400 shrink-0" />
                      )}
                      <Badge
                        variant="outline"
                        className="text-[10px] text-amber-400 border-amber-400 shrink-0"
                      >
                        ELO {profile.config.elo}
                      </Badge>
                    </div>
                    <div className="grid grid-cols-3 gap-2 text-xs max-w-lg">
                      <div className="rounded-md bg-slate-900/80 px-2 py-1.5 min-w-0">
                        <div className="text-slate-500 truncate">{t.library.style}</div>
                        <div className="font-medium text-slate-200 truncate">
                          {playStyleLabel(profile.config.playStyle, t)}
                        </div>
                      </div>
                      <div className="rounded-md bg-slate-900/80 px-2 py-1.5 min-w-0">
                        <div className="text-slate-500 truncate">
                          {t.library.aggression}
                        </div>
                        <div className="font-medium text-red-400 tabular-nums">
                          {profile.config.aggressiveness}%
                        </div>
                      </div>
                      <div className="rounded-md bg-slate-900/80 px-2 py-1.5 min-w-0">
                        <div className="text-slate-500 truncate">{t.library.depth}</div>
                        <div className="font-medium text-purple-300 tabular-nums">
                          {profile.config.depth}
                        </div>
                      </div>
                    </div>
                    <p className="text-[11px] text-slate-500 truncate">
                      {profile.config.creatorName ? (
                        <>
                          <User className="inline h-3 w-3 mr-1 align-text-bottom" />
                          {profile.config.creatorName}
                          <span className="mx-1">·</span>
                        </>
                      ) : null}
                      {t.library.createdOn}{" "}
                      {new Date(profile.created_at).toLocaleDateString(
                        lang === "fr" ? "fr-FR" : "en-US"
                      )}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <Button
                      size="sm"
                      onClick={() => handlePlayAgainst(profile)}
                      className="bg-blue-600 hover:bg-blue-500 h-8 w-8 px-0"
                      title={t.profile.playAgainst}
                    >
                      <Play className="h-3.5 w-3.5" />
                    </Button>
                    <Button
                      size="sm"
                      onClick={() => router.push(`/coach/${profile.id}`)}
                      className="bg-cyan-700 hover:bg-cyan-600 h-8 w-8 px-0"
                      title={t.profileDetails.coach}
                    >
                      <MessageCircle className="h-3.5 w-3.5" />
                    </Button>
                    <Button
                      size="sm"
                      onClick={() => handleViewDetails(profile)}
                      className="bg-purple-600 hover:bg-purple-500 h-8 w-8 px-0"
                      title={t.engineConfig.viewDetails}
                    >
                      <Settings className="h-3.5 w-3.5" />
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => handleDownload(profile)}
                      className="border-green-500/50 h-8 w-8 px-0"
                      title={t.engineConfig.exportJsonLabel}
                    >
                      <Download className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </CardContent>

      <ProfileDetailsModal
        open={showDetailsModal}
        onOpenChange={setShowDetailsModal}
        profile={selectedProfile}
        onUpdate={selectedProfile && isOwner(selectedProfile) ? handleUpdateProfile : undefined}
        onPlay={handlePlayAgainst}
      />
    </Card>
  );
}
