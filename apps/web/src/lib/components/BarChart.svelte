<script lang="ts">
  import { formatShortBytes, topOfScale, type Bar } from "../dataByTime";

  interface Props {
    /** Read aloud. The numbers follow with the arrow keys. */
    label: string;
    bars: Bar[];
    /** One bar in this many has its label under it. */
    labelEvery: number;
    /** The same when there is little width. A multiple of the other one. */
    labelEveryWhenNarrow: number;
  }

  const { label, bars, labelEvery, labelEveryWhenNarrow }: Props = $props();

  /** With more bars than this, a date is much wider than its bar. */
  const MOST_WIDE_BARS = 13;

  const top = $derived(topOfScale(bars));
  const lastIndex = $derived(bars.length - 1);
  /** The bar whose number is shown. */
  let shown = $state<number | null>(null);

  function describe({ fullLabel, bytes }: Bar): string {
    return `${fullLabel}: ${formatShortBytes(bytes)}`;
  }

  /** Keeps the number of a bar near either end inside the chart. */
  function placeOf(index: number): "start" | "middle" | "end" {
    if (index < bars.length / 4) return "start";
    return index > (bars.length * 3) / 4 ? "end" : "middle";
  }

  function moveWithKey(event: KeyboardEvent): void {
    const current = shown ?? lastIndex;
    const targets: Record<string, number> = { ArrowLeft: current - 1, ArrowRight: current + 1, Home: 0, End: lastIndex };
    const target = targets[event.key];
    if (target === undefined) return;
    event.preventDefault();
    shown = Math.min(Math.max(target, 0), lastIndex);
  }

  const read = $derived(bars[shown ?? lastIndex]);
</script>

<div class="chart">
  <!-- A slider is the one role that lets someone step through values and has each one read aloud. -->
  <div
    class="bars"
    role="slider"
    tabindex="0"
    aria-label={label}
    aria-valuemin={0}
    aria-valuemax={lastIndex}
    aria-valuenow={shown ?? lastIndex}
    aria-valuetext={read && describe(read)}
    onkeydown={moveWithKey}
    onfocus={() => (shown ??= lastIndex)}
    onblur={() => (shown = null)}
    onpointerleave={() => (shown = null)}
  >
    {#each bars as bar, index (index)}
      <span class={["bar", { isShown: index === shown }]} onpointerenter={() => (shown = index)} role="presentation">
        <span class="fill" style:block-size="{(bar.bytes / top) * 100}%"></span>
        {#if index === shown}
          <span class={["number", placeOf(index)]} style:inset-block-end="min({(bar.bytes / top) * 100}%, 100% - 2.5rem)">{describe(bar)}</span>
        {/if}
      </span>
    {/each}
  </div>
  <div class="scale" aria-hidden="true">
    <span>{formatShortBytes(top)}</span><span>{formatShortBytes(top / 2)}</span><span>0</span>
  </div>
  <div class={["labels", { hasThinBars: bars.length > MOST_WIDE_BARS }]} aria-hidden="true">
    {#each bars as { label: time }, index (index)}
      <span>
        {#if index % labelEvery === 0}
          <span class={{ isWideOnly: index % labelEveryWhenNarrow !== 0 }}>{time}</span>
        {/if}
      </span>
    {/each}
  </div>
</div>

<style>
  .chart {
    container-type: inline-size;
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    column-gap: 0.625rem;
    color: var(--colour-text-quiet);
    font-size: var(--text-small);
    font-variant-numeric: tabular-nums;
  }

  .bars {
    display: flex;
    block-size: 10.5rem;
    border-block-end: 1px solid var(--colour-border);
    background:
      linear-gradient(var(--colour-chart-line), var(--colour-chart-line)) 0 0 / 100% 1px no-repeat,
      linear-gradient(var(--colour-chart-line), var(--colour-chart-line)) 0 50% / 100% 1px no-repeat;
  }

  .bar {
    position: relative;
    display: flex;
    flex: 1;
    justify-content: center;
    align-items: flex-end;

    &.isShown {
      background: var(--colour-surface);
    }
  }

  .fill {
    inline-size: calc(100% - 2px);
    max-inline-size: 1.5rem;
    border-radius: 3px 3px 0 0;
    background: var(--colour-chart);
    transform-origin: bottom;
    animation: grow 300ms var(--ease) backwards;

    @container (width >= 34rem) {
      inline-size: calc(100% - 4px);
    }
  }

  @keyframes grow {
    from {
      transform: scaleY(0);
    }
  }

  .number {
    position: absolute;
    z-index: 1;
    margin-block-end: 0.5rem;
    padding: 0.375rem 0.625rem;
    border-radius: 0.5rem;
    background: var(--colour-text);
    color: var(--colour-card);
    white-space: nowrap;
    pointer-events: none;

    &.start {
      inset-inline-start: 0;
    }

    &.end {
      inset-inline-end: 0;
    }
  }

  .scale {
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    margin-block: -0.65rem;
    line-height: 1.3rem;
  }

  .labels {
    display: flex;
    margin-block-start: 0.375rem;
    min-block-size: 1.5em;

    & > span {
      display: flex;
      flex: 1;
      justify-content: center;
      inline-size: 0;
      white-space: nowrap;
    }
  }

  /* A first label in the middle of a thin bar would stick out of the chart. */
  .hasThinBars > :first-child {
    justify-content: flex-start;
  }

  .labels > :first-child {
    @container (width < 34rem) {
      justify-content: flex-start;
    }
  }

  .isWideOnly {
    @container (width < 34rem) {
      display: none;
    }
  }
</style>
