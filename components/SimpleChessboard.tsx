"use client";

import { Chess, type Square, type Piece } from "chess.js";
import Image from "next/image";
import { memo, useEffect, useId, useMemo, useRef, useState, useCallback } from "react";
import { useChessboardSettings, getPieceImagePath } from "@/contexts/ChessboardSettingsContext";
import {
  LICHESS_ARROW_COLORS,
  getLichessArrowColorFromModifiers,
  applyArrowOpacityPercent,
  shortenArrowEndpoints,
} from "@/lib/chess-arrows";
import {
  expectSyntheticClick,
  isSyntheticClick,
  type PendingSyntheticClick,
} from "@/lib/board-synthetic-click";
import { premoveDestinations } from "@/lib/pvp-premove";
import { resolveScaledBoardMaxWidth } from "@/lib/board-scale";
import BoardScaleQuickControl from "@/components/BoardScaleQuickControl";

const FILES = ["a", "b", "c", "d", "e", "f", "g", "h"];
const RANKS = ["8", "7", "6", "5", "4", "3", "2", "1"];

interface SimpleChessboardProps {
  position: string;
  onDrop?: (sourceSquare: string, targetSquare: string) => boolean;
  orientation?: "white" | "black";
  lastMove?: { from: string; to: string } | null;
  arrows?: Array<{ from: string; to: string; color?: string }>;
  /** Émojis affichés sur des cases (ex. case d’arrivée d’un coup annoté) */
  squareEmojis?: Record<string, string>;
  /** Cases spéciales Fantasy : anneau coloré + icône (explosive/trap/tunnel). */
  squareEffects?: Record<
    string,
    {
      icon: string;
      variant: "explosive" | "trap" | "tunnel";
      /** Center of a triggered explosion. */
      exploded?: boolean;
      /** Neighbour caught in blast radius. */
      blastRadius?: boolean;
    }
  >;
  /** Optional wrapper class (e.g. play-board-container for viewport-fit sizing). */
  className?: string;
  /** Override default max-width; omit to use className-based sizing or the default cap. */
  boardMaxWidth?: string;
  /** Skip the global board-scale preference (mini boards, previews). */
  ignoreBoardScale?: boolean;
  /** Hide the on-board +/- size control (defaults to hidden when ignoreBoardScale or compact). */
  showScaleControl?: boolean;
  /** Override the global coordinates setting (e.g. hide files/ranks on a mini board). */
  showCoordinates?: boolean;
  /** Tighter padding so a small board does not eat piece space. */
  compact?: boolean;
  /** Side whose pieces may also be picked while it is not their turn (premove); targets use premove geometry. */
  premoveColor?: "w" | "b" | null;
  /** Every tap or click on a square, before the board handles it. */
  onSquareTap?: (square: string) => void;
}

export default memo(SimpleChessboard);

function SimpleChessboard({
  position,
  onDrop,
  orientation = "white",
  lastMove,
  arrows = [],
  squareEmojis,
  squareEffects,
  className,
  boardMaxWidth,
  ignoreBoardScale = false,
  showScaleControl,
  showCoordinates: showCoordinatesProp,
  compact = false,
  premoveColor = null,
  onSquareTap,
}: SimpleChessboardProps) {
  const scaleControlVisible =
    showScaleControl ?? (!ignoreBoardScale && !compact);
  const { settings } = useChessboardSettings();
  const {
    boardTheme,
    pieceSet,
    showCoordinates,
    showLegalMoves,
    highlightLastMove,
    lastMoveArrowOpacityPercent,
    animationSpeed,
  } = settings;
  const coordsVisible = showCoordinatesProp ?? showCoordinates;
  const arrowMarkerPrefix = useId().replace(/:/g, "");
  
  const { game, board, checkedKingColor, checkedKingSquare } = useMemo(() => {
    const g = new Chess(position === "start" ? undefined : position);
    const b = g.board();
    const kingColor = g.inCheck() ? g.turn() : null;
    let kingSquare: string | null = null;
    if (kingColor) {
      const files = ["a", "b", "c", "d", "e", "f", "g", "h"];
      const ranks = ["8", "7", "6", "5", "4", "3", "2", "1"];
      for (let r = 0; r < 8; r++) {
        for (let f = 0; f < 8; f++) {
          const piece = b[r][f];
          if (piece && piece.type === "k" && piece.color === kingColor) {
            kingSquare = `${files[f]}${ranks[r]}`;
            break;
          }
        }
        if (kingSquare) break;
      }
    }
    return {
      game: g,
      board: b,
      checkedKingColor: kingColor,
      checkedKingSquare: kingSquare,
    };
  }, [position]);

  const [draggedSquare, setDraggedSquare] = useState<string | null>(null);
  const [pickedSquare, setPickedSquare] = useState<string | null>(null);
  const [manualArrows, setManualArrows] = useState<Array<{ from: string; to: string; color?: string }>>([]);
  const [manualCircles, setManualCircles] = useState<Array<{ square: string; color?: string }>>([]);
  const [arrowStart, setArrowStart] = useState<{ square: string; color: string } | null>(null);
  const [dragClientPos, setDragClientPos] = useState<{ x: number; y: number } | null>(null);
  const [dragPiece, setDragPiece] = useState<{ type: string; color: string } | null>(null);
  const [dragGhostSize, setDragGhostSize] = useState<{ width: number; height: number } | null>(null);

  const dragMovedRef = useRef(false);
  const pendingSyntheticClickRef = useRef<PendingSyntheticClick>(null);
  const activeDragSquareRef = useRef<string | null>(null);
  const dragStartClientRef = useRef<{ x: number; y: number } | null>(null);
  const boardRootRef = useRef<HTMLDivElement>(null);
  const [keyboardSquare, setKeyboardSquare] = useState("e4");

  const files = FILES;
  const ranks = RANKS;
  // Inverser l'échiquier si orientation = black
  const displayFiles = orientation === "black" ? [...files].reverse() : [...files];
  const displayRanks = orientation === "black" ? [...ranks].reverse() : [...ranks];

  const getPieceImage = (piece: { type: string; color: string }) => {
    const color = piece.color === 'w' ? 'w' : 'b';
    const type = piece.type.toUpperCase();
    return getPieceImagePath(pieceSet, color, type);
  };

  // Durée d'animation en fonction des paramètres
  const getAnimationDuration = () => {
    switch (animationSpeed) {
      case "none":
        return "0ms";
      case "fast":
        return "100ms";
      case "normal":
        return "200ms";
      case "slow":
        return "400ms";
      default:
        return "200ms";
    }
  };

  const animDur = getAnimationDuration();
  const isBoardDragging = draggedSquare !== null;

  const canPickPiece = useCallback(
    (piece: { color: string } | null | undefined) =>
      piece != null && (piece.color === game.turn() || piece.color === premoveColor),
    [game, premoveColor]
  );

  // A selection made off-turn stays meaningful after the opponent replies: targets follow the live position.
  const selectedSquare =
    pickedSquare && canPickPiece(game.get(pickedSquare as Square)) ? pickedSquare : null;
  const activeSquare = draggedSquare ?? selectedSquare;
  const highlightedSquares = useMemo(() => {
    if (!activeSquare) return [];
    const piece = game.get(activeSquare as Square);
    if (!piece) return [];
    return piece.color === game.turn()
      ? game.moves({ square: activeSquare as Square, verbose: true }).map((m) => m.to as string)
      : premoveDestinations(position, activeSquare);
  }, [game, position, activeSquare]);

  const squareLabel = useCallback((square: string, piece: Piece | null | undefined) => {
    const label = square.toUpperCase();
    if (!piece) return `${label}, empty`;
    const color = piece.color === "w" ? "white" : "black";
    const names: Record<string, string> = {
      p: "pawn",
      n: "knight",
      b: "bishop",
      r: "rook",
      q: "queen",
      k: "king",
    };
    return `${label}, ${color} ${names[piece.type] ?? piece.type}`;
  }, []);

  const moveKeyboardSquare = useCallback(
    (deltaFile: number, deltaRank: number) => {
      const fileIdx = FILES.indexOf(keyboardSquare[0]);
      const rankIdx = RANKS.indexOf(keyboardSquare[1]);
      if (fileIdx < 0 || rankIdx < 0) return;
      const nextFile = FILES[Math.min(7, Math.max(0, fileIdx + deltaFile))];
      const nextRank = RANKS[Math.min(7, Math.max(0, rankIdx + deltaRank))];
      setKeyboardSquare(`${nextFile}${nextRank}`);
    },
    [keyboardSquare]
  );

  const resetPointerDrag = () => {
    activeDragSquareRef.current = null;
    setDraggedSquare(null);
    setDragClientPos(null);
    setDragPiece(null);
    setDragGhostSize(null);
    dragMovedRef.current = false;
    dragStartClientRef.current = null;
  };

  const beginPiecePointerDrag = (
    square: string,
    piece: { type: string; color: string },
    e: React.PointerEvent
  ) => {
    if (!onDrop || e.button !== 0) return;
    if (!canPickPiece(piece)) return;
    // An own piece can be a premove target (recapture square); let the tap complete the move instead.
    if (selectedSquare && selectedSquare !== square && highlightedSquares.includes(square)) return;

    e.preventDefault();
    e.stopPropagation();
    dragMovedRef.current = false;
    dragStartClientRef.current = { x: e.clientX, y: e.clientY };
    activeDragSquareRef.current = square;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
    setDraggedSquare(square);
    setDragPiece({ type: piece.type, color: piece.color });
    setDragClientPos({ x: e.clientX, y: e.clientY });
    setDragGhostSize({ width: rect.width, height: rect.height });
  };

  const suppressSyntheticClickAfterPointer = (square: string, eventTimeMs: number) => {
    pendingSyntheticClickRef.current = expectSyntheticClick(square, eventTimeMs);
  };

  const movePiecePointerDrag = (square: string, e: React.PointerEvent) => {
    if (activeDragSquareRef.current !== square) return;
    setDragClientPos({ x: e.clientX, y: e.clientY });
    const origin = dragStartClientRef.current;
    if (origin) {
      const dx = e.clientX - origin.x;
      const dy = e.clientY - origin.y;
      if (dx * dx + dy * dy > 36) {
        dragMovedRef.current = true;
      }
    }
  };

  const endPiecePointerDrag = (square: string, e: React.PointerEvent) => {
    if (!onDrop || activeDragSquareRef.current !== square) return;

    try {
      (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId);
    } catch {
      /* already released */
    }

    const fromSquare = square;
    const moved = dragMovedRef.current;
    const el = document.elementFromPoint(e.clientX, e.clientY);
    const cell = el?.closest("[data-chess-square]");
    const toSquare = cell?.getAttribute("data-chess-square") ?? null;

    resetPointerDrag();

    if (!moved && toSquare === fromSquare) {
      const p = game.get(fromSquare as Square);
      handleSquareClick(fromSquare, p);
      suppressSyntheticClickAfterPointer(fromSquare, e.timeStamp);
      return;
    }

    suppressSyntheticClickAfterPointer(fromSquare, e.timeStamp);

    if (toSquare && toSquare !== fromSquare) {
      onDrop(fromSquare, toSquare);
    }
  };

  const handlePieceLostPointerCapture = (square: string, e: React.PointerEvent) => {
    if (activeDragSquareRef.current !== square) return;
    resetPointerDrag();
    suppressSyntheticClickAfterPointer(square, e.timeStamp);
  };

  // Mode click-to-move
  const handleSquareClick = (
    square: string,
    piece: Piece | null | undefined
  ) => {
    if (!onDrop) return;
    onSquareTap?.(square);

    // Si une case est déjà sélectionnée
    if (selectedSquare) {
      // Si on clique sur la même case, on désélectionne
      if (selectedSquare === square) {
        setPickedSquare(null);
        return;
      }

      // Si on clique sur une case valide, on fait le coup
      if (highlightedSquares.includes(square)) {
        onDrop(selectedSquare, square);
        setPickedSquare(null);
        return;
      }

      // Sinon, si on clique sur une autre pièce jouable, on la sélectionne ; sinon on désélectionne
      setPickedSquare(canPickPiece(piece) ? square : null);
    } else if (canPickPiece(piece)) {
      setPickedSquare(square);
    }
  };

  useEffect(() => {
    if (!onDrop) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      const root = boardRootRef.current;
      if (!root?.contains(document.activeElement)) return;

      if (e.key === "ArrowLeft") {
        e.preventDefault();
        moveKeyboardSquare(orientation === "black" ? 1 : -1, 0);
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        moveKeyboardSquare(orientation === "black" ? -1 : 1, 0);
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        moveKeyboardSquare(0, orientation === "black" ? 1 : -1);
      } else if (e.key === "ArrowDown") {
        e.preventDefault();
        moveKeyboardSquare(0, orientation === "black" ? -1 : 1);
      } else if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        const boardRankIdx = ranks.indexOf(keyboardSquare[1]);
        const boardFileIdx = files.indexOf(keyboardSquare[0]);
        const piece =
          boardRankIdx >= 0 && boardFileIdx >= 0
            ? board[boardRankIdx][boardFileIdx]
            : null;
        handleSquareClick(keyboardSquare, piece);
      } else if (e.key === "Escape") {
        e.preventDefault();
        setPickedSquare(null);
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onDrop, board, keyboardSquare, moveKeyboardSquare, orientation, ranks, files]);

  // Fonction pour convertir une case en coordonnées SVG
  const squareToCoords = (square: string): { x: number; y: number } => {
    const file = square[0];
    const rank = square[1];
    const fileIdx = displayFiles.indexOf(file);
    const rankIdx = displayRanks.indexOf(rank);
    // Centre de la case (en pourcentage)
    const x = (fileIdx + 0.5) * 12.5; // 100% / 8 = 12.5%
    const y = (rankIdx + 0.5) * 12.5;
    return { x, y };
  };

  const handleRightClickMouseDown = (square: string, e: React.MouseEvent) => {
    if (e.button !== 2) return;
    e.preventDefault();
    setArrowStart({
      square,
      color: getLichessArrowColorFromModifiers(e),
    });
  };

  const handleRightClickMouseUp = (square: string, e: React.MouseEvent) => {
    if (e.button !== 2 || !arrowStart) return;
    e.preventDefault();

    if (arrowStart.square === square) {
      // Clic droit sans drag = cercle coloré (toggle), style Lichess.
      setManualCircles((prev) => {
        const existingIndex = prev.findIndex(
          (c) => c.square === square && c.color === arrowStart.color
        );
        if (existingIndex >= 0) {
          return prev.filter((_, idx) => idx !== existingIndex);
        }
        return [...prev, { square, color: arrowStart.color }];
      });
      setArrowStart(null);
      return;
    }

    setManualArrows((prev) => {
      const existingIndex = prev.findIndex(
        (a) => a.from === arrowStart.square && a.to === square && a.color === arrowStart.color
      );
      if (existingIndex >= 0) {
        return prev.filter((_, idx) => idx !== existingIndex);
      }
      return [...prev, { from: arrowStart.square, to: square, color: arrowStart.color }];
    });

    setArrowStart(null);
  };

  const propArrowsProcessed = arrows.map((a) => {
    const base = a.color || LICHESS_ARROW_COLORS.defaultGreen;
    const isLastMoveArrow =
      !!lastMove && a.from === lastMove.from && a.to === lastMove.to;
    return {
      ...a,
      color: isLastMoveArrow
        ? applyArrowOpacityPercent(base, lastMoveArrowOpacityPercent)
        : base,
    };
  });
  const renderedArrows = [...propArrowsProcessed, ...manualArrows];

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setManualArrows([]);
        setManualCircles([]);
        setArrowStart(null);
        activeDragSquareRef.current = null;
        setDraggedSquare(null);
        setDragClientPos(null);
        setDragPiece(null);
        setDragGhostSize(null);
        dragMovedRef.current = false;
        dragStartClientRef.current = null;
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  const maxWidth = resolveScaledBoardMaxWidth(boardMaxWidth, {
    hasClassName: !!className,
    ignoreBoardScale,
  });

  return (
    <div
      className={`relative flex w-full max-w-full flex-col items-stretch self-center mx-auto min-h-0 shrink-0 overflow-visible${
        scaleControlVisible ? " pb-12" : ""
      }`}
      style={maxWidth ? { maxWidth } : undefined}
    >
    <div
      ref={boardRootRef}
      tabIndex={onDrop ? 0 : undefined}
      role={onDrop ? "application" : undefined}
      aria-label={onDrop ? "Chessboard, use arrow keys to move focus and Enter to select" : "Chessboard"}
      className={`group/board w-full max-w-full aspect-square h-auto shrink-0 bg-slate-800 ${
        compact ? "p-0.5" : "p-1.5 sm:p-2"
      } rounded-lg shadow-2xl relative min-h-0 outline-none focus-visible:ring-2 focus-visible:ring-cyan-500/70 ${
        onDrop && isBoardDragging ? "touch-none" : onDrop ? "touch-manipulation" : ""
      } ${isBoardDragging ? "cursor-grabbing select-none" : ""} ${className ?? ""}`}
    >
      <div className="relative w-full aspect-square min-h-0">
      <div className="grid grid-cols-8 grid-rows-8 gap-0 w-full h-full min-h-0" role="grid">
        {displayRanks.map((rank, rankIdx) =>
          displayFiles.map((file, fileIdx) => {
            const square = `${file}${rank}`;
            const boardRankIdx = ranks.indexOf(rank);
            const boardFileIdx = files.indexOf(file);
            const piece = board[boardRankIdx][boardFileIdx];
            const isLight = (boardRankIdx + boardFileIdx) % 2 === 0;
            
            const isDragging = draggedSquare === square;
            const isSelected = selectedSquare === square;
            const isHighlighted = showLegalMoves && highlightedSquares.includes(square);
            const isLastMove = highlightLastMove && lastMove && (lastMove.from === square || lastMove.to === square);
            const isCheckedKingSquare = checkedKingSquare === square;
            
            // Couleur de la case (utilise le thème)
            let bgColor = '';
            if (isSelected) {
              bgColor = boardTheme.selectedSquare;
            } else if (isLastMove) {
              bgColor = isLight ? boardTheme.lastMoveLight : boardTheme.lastMoveDark;
            } else {
              bgColor = isLight ? boardTheme.lightSquare : boardTheme.darkSquare;
            }
            
            return (
              <div
                key={square}
                data-chess-square={square}
                role="gridcell"
                aria-label={squareLabel(square, piece)}
                tabIndex={onDrop && keyboardSquare === square ? 0 : -1}
                onFocus={() => setKeyboardSquare(square)}
                style={{
                  backgroundColor: bgColor,
                  transition: isBoardDragging
                    ? "none"
                    : `background-color ${animDur} ease`,
                }}
                className={`relative flex items-center justify-center cursor-pointer ${
                  isDragging ? "opacity-50 scale-95" : ""
                }`}
                onClick={(e) => {
                  if (isSyntheticClick(pendingSyntheticClickRef.current, square, e.timeStamp)) {
                    pendingSyntheticClickRef.current = null;
                    return;
                  }
                  handleSquareClick(square, piece);
                }}
                onMouseDown={(e) => handleRightClickMouseDown(square, e)}
                onMouseUp={(e) => handleRightClickMouseUp(square, e)}
                onContextMenu={(e) => e.preventDefault()}
              >
                {squareEmojis?.[square] && (
                  <span
                    className="absolute bottom-0.5 right-0.5 z-[25] text-[clamp(10px,2.8vw,18px)] leading-none pointer-events-none select-none drop-shadow-[0_1px_2px_rgba(0,0,0,0.85)]"
                    title=""
                    aria-hidden
                  >
                    {squareEmojis[square]}
                  </span>
                )}

                {squareEffects?.[square] && (
                  <>
                    <div
                      className={`pointer-events-none absolute inset-0 z-[8] rounded-sm fantasy-sq fantasy-sq-${squareEffects[square].variant}${
                        squareEffects[square].exploded ? " fantasy-sq-exploded" : ""
                      }${squareEffects[square].blastRadius ? " fantasy-sq-blast-radius" : ""}`}
                      aria-hidden
                    />
                    {squareEffects[square].icon ? (
                      <span
                        className={`pointer-events-none absolute top-0.5 left-1 z-[26] text-[clamp(10px,2.8vw,18px)] leading-none select-none drop-shadow-[0_1px_2px_rgba(0,0,0,0.85)]${
                          squareEffects[square].exploded ? " fantasy-explosion-icon" : ""
                        }`}
                        aria-hidden
                      >
                        {squareEffects[square].icon}
                      </span>
                    ) : null}
                  </>
                )}

                {piece && (
                  <div
                    className={`relative ${
                      isBoardDragging
                        ? ""
                        : "transition-transform transition-opacity"
                    } ${
                      isDragging && onDrop ? "" : "scale-100 rotate-0"
                    } ${isSelected ? `scale-110${isBoardDragging ? "" : " drop-shadow-2xl"}` : ""} ${
                      isCheckedKingSquare && !isBoardDragging
                        ? "drop-shadow-[0_0_12px_rgba(239,68,68,0.85)]"
                        : ""
                    } ${
                      onDrop && !isBoardDragging
                        ? "cursor-grab hover:scale-105 active:cursor-grabbing"
                        : onDrop
                          ? "cursor-grab active:cursor-grabbing"
                          : ""
                    }`}
                    style={{
                      width: `${pieceSet.squareFill ?? 80}%`,
                      height: `${pieceSet.squareFill ?? 80}%`,
                      // Without this, a finger drag scrolls the page and the browser cancels the pointer.
                      touchAction: onDrop ? "none" : undefined,
                      transitionDuration: isBoardDragging ? undefined : animDur,
                    }}
                    draggable={false}
                    onPointerDown={(e) => beginPiecePointerDrag(square, piece, e)}
                    onPointerMove={(e) => movePiecePointerDrag(square, e)}
                    onPointerUp={(e) => endPiecePointerDrag(square, e)}
                    onLostPointerCapture={(e) => handlePieceLostPointerCapture(square, e)}
                  >
                    <Image
                      src={getPieceImage(piece)}
                      alt={`${piece.color}${piece.type}`}
                      fill
                      sizes="(max-width: 640px) 11vw, (max-width: 1024px) 9vw, 80px"
                      className={`object-contain pointer-events-none ${
                        isDragging && onDrop ? "opacity-0" : ""
                      } ${isBoardDragging ? "" : "drop-shadow-lg"}`}
                      unoptimized
                      draggable={false}
                    />
                  </div>
                )}

                {/* Indicateur de coup légal - Amélioré */}
                {isHighlighted && (
                  <div className="absolute inset-0 flex items-center justify-center pointer-events-none z-10">
                    {piece ? (
                      <>
                        <div
                          className="w-full h-full border-[3px] rounded-sm opacity-50 animate-pulse"
                          style={{ borderColor: boardTheme.legalMoveCapture }}
                        />
                        <div
                          className="absolute top-0 right-0 w-3 h-3 rounded-bl-lg"
                          style={{ backgroundColor: boardTheme.legalMoveCapture }}
                        />
                        <div
                          className="absolute bottom-0 left-0 w-3 h-3 rounded-tr-lg"
                          style={{ backgroundColor: boardTheme.legalMoveCapture }}
                        />
                      </>
                    ) : (
                      <div
                        className="w-[30%] h-[30%] rounded-full opacity-70 hover:opacity-100 transition-opacity"
                        style={{ backgroundColor: boardTheme.legalMoveEmpty }}
                      />
                    )}
                  </div>
                )}

                {isSelected && (
                  <div
                    className="absolute inset-0 border-4 rounded-sm pointer-events-none z-10 animate-pulse"
                    style={{ borderColor: boardTheme.selectedSquare }}
                  />
                )}

                {/* Indicateur de roi en échec */}
                {isCheckedKingSquare && (
                  <div className="absolute inset-0 border-[3px] border-red-500 rounded-sm pointer-events-none z-20 animate-pulse" />
                )}

                {/* Cercles manuels (clic droit sans drag) */}
                {manualCircles
                  .filter((circle) => circle.square === square)
                  .map((circle, idx) => (
                    <div
                      key={`circle-${square}-${idx}`}
                      className="absolute inset-[4%] rounded-full border-[3px] pointer-events-none z-20"
                      style={{ borderColor: circle.color || LICHESS_ARROW_COLORS.defaultGreen }}
                    />
                  ))}
                
                {/* Coordonnées */}
                {coordsVisible && fileIdx === 0 && (
                  <span
                    className="absolute top-0.5 left-1 text-[10px] font-semibold opacity-80"
                    style={{
                      color: isLight ? boardTheme.darkSquare : boardTheme.lightSquare,
                    }}
                  >
                    {rank}
                  </span>
                )}
                {coordsVisible && rankIdx === displayRanks.length - 1 && (
                  <span
                    className="absolute bottom-0.5 right-1 text-[10px] font-semibold opacity-80"
                    style={{
                      color: isLight ? boardTheme.darkSquare : boardTheme.lightSquare,
                    }}
                  >
                    {file}
                  </span>
                )}
              </div>
            );
          })
        )}
      </div>

      {/* Overlay SVG: same box as the 8×8 grid so arrows land on piece centers. */}
      {renderedArrows.length > 0 && (
        <svg
          className="absolute inset-0 pointer-events-none z-30 overflow-visible"
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
        >
          <defs>
            {renderedArrows.map((arrow, idx) => {
              const color = arrow.color || LICHESS_ARROW_COLORS.defaultGreen;
              return (
                <marker
                  key={`marker-${idx}`}
                  id={`arrowhead-${arrowMarkerPrefix}-${idx}`}
                  markerWidth="3.4"
                  markerHeight="3.4"
                  refX="2.2"
                  refY="1.7"
                  orient="auto"
                  markerUnits="strokeWidth"
                >
                  <polygon points="0 0, 3.4 1.7, 0 3.4" fill={color} />
                </marker>
              );
            })}
          </defs>
          {renderedArrows.map((arrow, idx) => {
            const from = squareToCoords(arrow.from);
            const to = squareToCoords(arrow.to);
            const line = shortenArrowEndpoints(from, to);
            const color = arrow.color || LICHESS_ARROW_COLORS.defaultGreen;

            return (
              <g key={idx}>
                <circle
                  cx={from.x}
                  cy={from.y}
                  r="2.2"
                  fill="none"
                  stroke={color}
                  strokeWidth="0.55"
                />
                <line
                  x1={line.x1}
                  y1={line.y1}
                  x2={line.x2}
                  y2={line.y2}
                  stroke={color}
                  strokeWidth="1.05"
                  markerEnd={`url(#arrowhead-${arrowMarkerPrefix}-${idx})`}
                  strokeLinecap="round"
                />
              </g>
            );
          })}
        </svg>
      )}
      </div>

      {dragPiece && dragClientPos && dragGhostSize && (
        <div
          aria-hidden
          className="pointer-events-none fixed z-[200]"
          style={{
            left: dragClientPos.x,
            top: dragClientPos.y,
            width: dragGhostSize.width,
            height: dragGhostSize.height,
            transform: "translate(-50%, -50%)",
          }}
        >
          <div className="relative h-full w-full">
            <Image
              src={getPieceImage(dragPiece)}
              alt=""
              fill
              sizes={`${Math.ceil(dragGhostSize.width)}px`}
              className="object-contain drop-shadow-lg"
              unoptimized
              draggable={false}
            />
          </div>
        </div>
      )}
    </div>
    {scaleControlVisible && <BoardScaleQuickControl />}
    </div>
  );
}
