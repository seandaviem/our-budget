"use client";

import { useEffect, useRef, useState } from "react";
import { formatCents } from "@/lib/money";

export type FlowPoint = { key: string; label: string; short: string; incomeCents: number; expenseCents: number; current?: boolean };

const H = 236;
const PAD = { top: 14, right: 6, bottom: 26, left: 48 };
const BASE = H - PAD.bottom;

/** A tidy axis maximum and step: 1, 2, 2.5 or 5 times a power of ten. */
function niceScale(max: number, ticks = 4) {
  if (max <= 0) return { top: 100000, step: 25000 };
  const raw = max / ticks;
  const pow = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * pow).find((s) => s >= raw)!;
  return { top: Math.ceil(max / step) * step, step };
}

function axisLabel(cents: number) {
  const dollars = cents / 100;
  if (dollars >= 1_000_000) return `$${(dollars / 1_000_000).toFixed(dollars % 1_000_000 ? 1 : 0)}M`;
  if (dollars >= 1000) return `$${(dollars / 1000).toFixed(dollars % 1000 ? 1 : 0)}k`;
  return `$${dollars}`;
}

/** A bar with a 4px rounded top and a square foot on the baseline. */
function barPath(x: number, w: number, h: number) {
  if (h <= 0) return "";
  const r = Math.min(4, w / 2, h);
  const top = BASE - h;
  return `M${x},${BASE}V${top + r}Q${x},${top} ${x + r},${top}H${x + w - r}Q${x + w},${top} ${x + w},${top + r}V${BASE}Z`;
}

/**
 * Paired income and spending bars per month (or year), with a hover readout and a table view.
 * `spendingOnly` draws one spending bar per slot (a single category), with an optional
 * dashed line for a monthly target.
 */
export function CashFlowChart({
  title,
  points,
  spendingOnly = false,
  targetCents = null,
}: {
  title: string;
  points: FlowPoint[];
  spendingOnly?: boolean;
  targetCents?: number | null;
}) {
  const [active, setActive] = useState<number | null>(null);
  // Drawn at the container's real width, so labels stay 11px on a phone instead of shrinking.
  const wrap = useRef<HTMLDivElement>(null);
  const [W, setW] = useState(720);
  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const observer = new ResizeObserver(([e]) => setW(Math.max(280, Math.round(e.contentRect.width))));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  const max = Math.max(...points.map((p) => (spendingOnly ? p.expenseCents : Math.max(p.incomeCents, p.expenseCents))), targetCents ?? 0, 0);
  const { top, step } = niceScale(max);
  const plotW = W - PAD.left - PAD.right;
  const slot = plotW / Math.max(points.length, 1);
  const bar = spendingOnly ? Math.max(4, Math.min(28, slot - 12)) : Math.max(3, Math.min(18, (slot - 10) / 2));
  const y = (cents: number) => ((BASE - PAD.top) * cents) / top;
  const ticks = Array.from({ length: Math.round(top / step) + 1 }, (_, i) => i * step);
  const hovered = active === null ? null : points[active];

  return (
    <section className="frost-card min-w-0 flex-[999_1_560px] px-5 pb-3 pt-5" aria-labelledby="cash-flow-title">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="cash-flow-title" className="text-[17px] font-semibold">
          {title}
        </h2>
        <div className="flex gap-4 text-[13px] text-muted-foreground" aria-hidden="true">
          {spendingOnly ? null : (
            <span className="flex items-center gap-1.5">
              <span className="size-2.5 rounded-[3px] bg-chart-income" />
              Income
            </span>
          )}
          <span className="flex items-center gap-1.5">
            <span className="size-2.5 rounded-[3px] bg-chart-spending" />
            Spending
          </span>
          {targetCents ? (
            <span className="flex items-center gap-1.5">
              <span className="w-3.5 border-t-2 border-dashed border-foreground/60" />
              Target
            </span>
          ) : null}
        </div>
      </div>

      <div ref={wrap} className="relative mt-2">
        <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full overflow-visible" role="group" aria-label={spendingOnly ? `${title}: spending` : `${title}: income and spending`}>
          {ticks.map((t) => (
            <g key={t} aria-hidden="true">
              <line x1={PAD.left} x2={W - PAD.right} y1={BASE - y(t)} y2={BASE - y(t)} className={t === 0 ? "stroke-border" : "stroke-border/60"} />
              <text x={PAD.left - 8} y={BASE - y(t) + 4} textAnchor="end" className="fill-muted-foreground text-[11px]">
                {axisLabel(t)}
              </text>
            </g>
          ))}
          {points.map((p, i) => {
            const x0 = PAD.left + i * slot + (slot - (spendingOnly ? bar : bar * 2 + 2)) / 2;
            const dim = active !== null && active !== i;
            return (
              <g
                key={p.key}
                tabIndex={0}
                role="img"
                aria-label={spendingOnly ? `${p.label}: ${formatCents(p.expenseCents)}` : `${p.label}: income ${formatCents(p.incomeCents)}, spending ${formatCents(p.expenseCents)}`}
                onPointerEnter={() => setActive(i)}
                onPointerLeave={() => setActive(null)}
                onFocus={() => setActive(i)}
                onBlur={() => setActive(null)}
                className="outline-none"
              >
                {/* The whole slot is the hit target, not just the painted bars. */}
                <rect x={PAD.left + i * slot} y={PAD.top} width={slot} height={BASE - PAD.top + PAD.bottom} fill="transparent" />
                {active === i ? <rect x={PAD.left + i * slot + 2} y={PAD.top} width={slot - 4} height={BASE - PAD.top} rx={6} className="fill-muted" /> : null}
                {spendingOnly ? (
                  <path d={barPath(x0, bar, y(p.expenseCents))} className="fill-chart-spending transition-opacity" opacity={dim ? 0.45 : 1} />
                ) : (
                  <>
                    <path d={barPath(x0, bar, y(p.incomeCents))} className="fill-chart-income transition-opacity" opacity={dim ? 0.45 : 1} />
                    <path d={barPath(x0 + bar + 2, bar, y(p.expenseCents))} className="fill-chart-spending transition-opacity" opacity={dim ? 0.45 : 1} />
                  </>
                )}
                <text
                  x={PAD.left + i * slot + slot / 2}
                  y={H - 8}
                  textAnchor="middle"
                  className={p.current ? "fill-foreground text-[11px] font-semibold" : "fill-muted-foreground text-[11px]"}
                >
                  {p.short}
                </text>
              </g>
            );
          })}
          {targetCents ? (
            <line
              x1={PAD.left}
              x2={W - PAD.right}
              y1={BASE - y(targetCents)}
              y2={BASE - y(targetCents)}
              strokeDasharray="5 4"
              strokeWidth={1.5}
              className="pointer-events-none stroke-foreground/60"
              aria-hidden="true"
            />
          ) : null}
        </svg>

        {hovered && active !== null ? (
          <div
            className="glass-panel pointer-events-none absolute top-0 z-10 min-w-40 -translate-x-1/2 rounded-xl px-3 py-2 text-[13px] shadow-lg"
            style={{ left: `${Math.min(85, Math.max(15, ((PAD.left + (active + 0.5) * slot) / W) * 100))}%` }}
            aria-hidden="true"
          >
            <p className="mb-1 font-medium text-muted-foreground">{hovered.label}</p>
            {spendingOnly ? (
              <Row color="bg-chart-spending" label="Spent" value={hovered.expenseCents} />
            ) : (
              <>
                <Row color="bg-chart-income" label="Income" value={hovered.incomeCents} />
                <Row color="bg-chart-spending" label="Spending" value={hovered.expenseCents} />
                <p className="mt-1 border-t border-border pt-1 text-muted-foreground">
                  Net <strong className="font-semibold text-foreground tabular-nums">{formatCents(hovered.incomeCents - hovered.expenseCents)}</strong>
                </p>
              </>
            )}
          </div>
        ) : null}
      </div>

      <details className="mt-1 text-sm">
        <summary className="cursor-pointer py-1.5 text-[13px] font-medium text-primary-strong">Show as a table</summary>
        <div className="overflow-x-auto">
          <table className="mt-1 w-full text-[13px]">
            <thead>
              <tr className="text-left text-muted-foreground">
                <th scope="col" className="py-1.5 font-medium">
                  Period
                </th>
                {spendingOnly ? null : (
                  <th scope="col" className="py-1.5 text-right font-medium">
                    Income
                  </th>
                )}
                <th scope="col" className="py-1.5 text-right font-medium">
                  Spending
                </th>
                {spendingOnly ? null : (
                  <th scope="col" className="py-1.5 text-right font-medium">
                    Net
                  </th>
                )}
              </tr>
            </thead>
            <tbody className="tabular-nums">
              {points.map((p) => (
                <tr key={p.key} className="border-t border-border">
                  <th scope="row" className="py-1.5 text-left font-normal">
                    {p.label}
                  </th>
                  {spendingOnly ? null : <td className="py-1.5 text-right">{formatCents(p.incomeCents)}</td>}
                  <td className="py-1.5 text-right">{formatCents(p.expenseCents)}</td>
                  {spendingOnly ? null : <td className="py-1.5 text-right">{formatCents(p.incomeCents - p.expenseCents)}</td>}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </section>
  );
}

function Row({ color, label, value }: { color: string; label: string; value: number }) {
  return (
    <p className="flex items-center gap-2">
      <span className={`h-0.5 w-3 rounded-full ${color}`} aria-hidden="true" />
      <strong className="font-semibold tabular-nums">{formatCents(value)}</strong>
      <span className="text-muted-foreground">{label}</span>
    </p>
  );
}
