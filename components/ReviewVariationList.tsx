"use client";

import { NAG_GLYPH, type ReviewVariationNode } from "@/lib/review-variation-tree";
import { localizeSan } from "@/lib/localized-san";
import { useLanguage } from "@/lib/language-context";

function movePrefix(ply: number): string {
  const moveNumber = Math.floor(ply / 2) + 1;
  return ply % 2 === 0 ? `${moveNumber}.` : `${moveNumber}...`;
}

function VariationNodes({
  nodes,
  ply,
  path,
  activeSteps,
  onSelect,
}: {
  nodes: ReviewVariationNode[];
  ply: number;
  path: number[];
  activeSteps: number[] | null;
  onSelect: (steps: number[]) => void;
}) {
  const { lang } = useLanguage();
  return (
    <div className="space-y-0.5">
      {nodes.map((node, index) => {
        const steps = [...path, index];
        const exact =
          activeSteps !== null &&
          activeSteps.length === steps.length &&
          activeSteps.every((step, i) => step === steps[i]);
        const prefix =
          !exact &&
          activeSteps !== null &&
          activeSteps.length > steps.length &&
          steps.every((step, i) => step === activeSteps[i]);
        return (
          <div key={node.id} className="border-l border-purple-500/30 pl-2">
            <button
              type="button"
              onClick={() => onSelect(steps)}
              className={`block w-full rounded px-1 py-0.5 text-left text-[11px] font-mono ${
                exact
                  ? "bg-purple-500/25 text-purple-50 ring-1 ring-purple-400/50"
                  : prefix
                    ? "text-purple-200"
                    : "text-slate-300 hover:bg-slate-800/70"
              }`}
            >
              <span className="mr-1 text-slate-500">{movePrefix(ply)}</span>
              {localizeSan(node.san, lang)}
              {node.nag ? NAG_GLYPH[node.nag] : ""}
              {node.comment ? (
                <span className="ml-1 text-slate-500">
                  {node.comment.length > 42
                    ? `${node.comment.slice(0, 42)}…`
                    : node.comment}
                </span>
              ) : null}
            </button>
            {node.children.length > 0 ? (
              <VariationNodes
                nodes={node.children}
                ply={ply + 1}
                path={steps}
                activeSteps={activeSteps}
                onSelect={onSelect}
              />
            ) : null}
          </div>
        );
      })}
    </div>
  );
}

export function ReviewVariationBlock({
  nodes,
  ply,
  activeSteps,
  onSelect,
}: {
  nodes: ReviewVariationNode[];
  ply: number;
  activeSteps: number[] | null;
  onSelect: (steps: number[]) => void;
}) {
  if (nodes.length === 0) return null;
  return (
    <div className="col-span-3 py-0.5">
      <VariationNodes
        nodes={nodes}
        ply={ply}
        path={[]}
        activeSteps={activeSteps}
        onSelect={onSelect}
      />
    </div>
  );
}
