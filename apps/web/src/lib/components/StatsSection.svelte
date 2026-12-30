<script lang="ts">
  import type { Stats, StatsRange } from "@drop/protocol/client";
  import { getStats } from "../api";
  import { barsByDay, barsByMonth, formatShortBytes } from "../dataByTime";
  import BarChart from "./BarChart.svelte";
  import LoadFailure from "./LoadFailure.svelte";
  import RangePicker from "./RangePicker.svelte";
  import SectionHeading from "./SectionHeading.svelte";

  const TRANSFERS: { name: keyof Stats["counts"]; label: string }[] = [
    { name: "finished", label: "Finished" },
    { name: "cancelled", label: "Cancelled" },
    { name: "declined", label: "Declined" },
    { name: "connectionLost", label: "Connection lost" },
    { name: "failed", label: "Failed" },
  ];
  const NEVER_STARTED: typeof TRANSFERS = [
    { name: "nobodyJoined", label: "Nobody joined" },
    { name: "wrongCode", label: "Wrong codes" },
    { name: "tooManyTries", label: "Too many tries" },
    { name: "overLimit", label: "Over the daily limit" },
  ];

  const numberFormat = new Intl.NumberFormat();

  let range = $state<StatsRange>(30);
  /** With the range they are for, because the page keeps them while others load. */
  let shown = $state.raw<{ range: StatsRange; stats: Stats } | null>(null);
  let hasFailed = $state(false);

  async function load(): Promise<void> {
    const loading = range;
    const result = await getStats(loading);
    // Someone can pick another range before this one is here.
    if (loading !== range) return;
    hasFailed = !result.ok;
    shown = result.ok ? { range: loading, stats: result.data } : null;
  }

  function pick(picked: StatsRange): void {
    range = picked;
    void load();
  }

  const totalBytes = $derived(shown?.stats.days.reduce((total, { bytes }) => total + bytes, 0) ?? 0);
  const isEmpty = $derived(totalBytes === 0 && Object.values(shown?.stats.counts ?? {}).every(count => count === 0));

  void load();
</script>

{#snippet counts(title: string, rows: typeof TRANSFERS, stats: Stats)}
  <section aria-label={title}>
    <h3>{title}</h3>
    <dl>
      {#each rows as { name, label } (name)}
        <div>
          <dt>{label}</dt>
          <dd>{numberFormat.format(stats.counts[name])}</dd>
        </div>
      {/each}
    </dl>
  </section>
{/snippet}

<SectionHeading title="Stats" isNamedAbove><RangePicker {range} onpick={pick} /></SectionHeading>
<div class="content">
  {#if hasFailed}
    <LoadFailure message="The stats can't be loaded." onretry={load} />
  {:else if shown && isEmpty}
    <p>No transfers yet.</p>
  {:else if shown}
    <p>
      <strong>{formatShortBytes(totalBytes)}</strong>
      sent{shown.stats.averageBytesPerSecond === null ? "" : `, at ${formatShortBytes(shown.stats.averageBytesPerSecond)}/s on average`}
    </p>
    {#if totalBytes > 0}
      {#key shown.range}
        {#if shown.range === 365}
          <BarChart label="Data sent each month" bars={barsByMonth(shown.stats.days)} labelEvery={1} labelEveryWhenNarrow={3} />
        {:else if shown.range === 30}
          <BarChart label="Data sent each day" bars={barsByDay(shown.stats.days)} labelEvery={5} labelEveryWhenNarrow={10} />
        {:else}
          <BarChart label="Data sent each day" bars={barsByDay(shown.stats.days)} labelEvery={1} labelEveryWhenNarrow={2} />
        {/if}
      {/key}
    {/if}
    <div class="counts">
      {@render counts("Transfers", TRANSFERS, shown.stats)}
      {@render counts("Never started", NEVER_STARTED, shown.stats)}
    </div>
  {/if}
</div>

<style>
  .content {
    display: grid;
    gap: 1.75rem;
    margin-block-start: 1.25rem;
  }

  p {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 0 0.625rem;
    color: var(--colour-text-quiet);
  }

  strong {
    color: var(--colour-text);
    font-size: var(--text-title);
    font-weight: 600;
    line-height: 1.1;
    letter-spacing: -0.03em;
  }

  .counts {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(15rem, 1fr));
    gap: var(--space-large) 3rem;
  }

  h3 {
    margin: 0;
    font-size: var(--text-large);
    font-weight: 600;
    line-height: 1.3;
    letter-spacing: -0.01em;
  }

  dl {
    margin: 0.5rem 0 0;
  }

  dl > div {
    display: flex;
    justify-content: space-between;
    gap: var(--space-medium);
    padding-block: 0.1875rem;
  }

  dd {
    margin: 0;
    font-weight: 600;
    font-variant-numeric: tabular-nums;
  }
</style>
