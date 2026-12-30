<script lang="ts">
  import { formatBytes, type TransferStatus } from "@drop/protocol/client";
  import PanelMark from "./PanelMark.svelte";

  interface Props {
    sections: { address: string; name: string }[];
    /** What the server runs. */
    build: string;
    /** Null until it has loaded. */
    status: TransferStatus | null;
  }

  const { sections, build, status }: Props = $props();

  const BYTES_IN_GB = 1_000_000_000;
  const numberFormat = new Intl.NumberFormat();

  const usedShare = $derived(status ? Math.min(1, status.bytesUsedToday / (status.limits.maxGBPerDay * BYTES_IN_GB)) : 0);

  function describeToday({ isPaused, limits, bytesUsedToday }: TransferStatus): string {
    const limit = `${numberFormat.format(limits.maxGBPerDay)} GB`;
    if (isPaused) return "New transfers are paused";
    // A transfer ends just before it would go over the limit, so the last few bytes are never used.
    return usedShare > 0.999 ? `All of today's ${limit} is used` : `${formatBytes(bytesUsedToday)} of ${limit} used today`;
  }
</script>

<div class={["on-panel", { isPaused: status?.isPaused }]}>
  <h1>Settings</h1>
  <nav aria-label="Settings">
    {#each sections as { address, name } (address)}
      <a href={address} aria-current={address === location.pathname ? "page" : undefined}>{name}</a>
    {/each}
  </nav>
  <span class="mark"><PanelMark filled={usedShare} isTicked={false} /></span>
  <p class="today">{status ? describeToday(status) : ""}</p>
  <p class="build">{build}</p>
</div>

<style>
  div {
    --mark-empty: var(--colour-panel-mark);
    --mark-filled: var(--colour-panel-mark-filled);

    display: grid;
    grid-template-columns: auto minmax(0, 1fr) auto;
    column-gap: 0.75rem;
    align-items: center;
    padding: 0.875rem var(--space-panel);
    border-radius: var(--radius-panel);
    background: var(--colour-panel);
    transition: background-color 300ms;

    @media (width >= 56rem) {
      display: flex;
      flex-direction: column;
      align-items: start;
      padding: var(--space-panel);
      overflow-y: auto;
    }
  }

  .isPaused {
    --mark-empty: var(--colour-panel-stopped-mark);
    --mark-filled: var(--colour-panel-stopped-mark-filled);
    --colour-on-action: oklch(0.25 0.02 262);

    background: var(--colour-panel-stopped);
  }

  h1 {
    @media (width < 56rem) {
      font-size: 1.5rem;
    }
  }

  .today {
    grid-row: 1;
    grid-column: 2;
    min-block-size: 1lh;
    font-size: var(--text-small);
    font-weight: 500;
    line-height: 1.3;
    text-align: end;
    text-wrap: balance;

    @media (width >= 56rem) {
      font-size: inherit;
      line-height: inherit;
      text-align: start;
    }

    @media (width >= 56rem) and (height < 42rem) {
      margin-block-start: auto;
    }
  }

  .mark {
    grid-row: 1;
    grid-column: 3;
    block-size: 2.25rem;
    aspect-ratio: 16 / 18;

    @media (width >= 56rem) {
      flex: none;
      block-size: 11.5rem;
      margin-block: auto 0.875rem;
    }

    @media (width >= 56rem) and (height < 42rem) {
      display: none;
    }
  }

  nav {
    grid-column: 1 / -1;
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    gap: 0.25rem;
    margin: 0.625rem -0.625rem -0.25rem;

    @media (width >= 56rem) {
      flex-direction: column;
      align-self: stretch;
      margin: 1.75rem -0.875rem var(--space-large);
    }
  }

  a {
    display: flex;
    align-items: center;
    min-block-size: var(--control-height);
    padding-inline: 0.875rem;
    border-radius: var(--radius);
    color: var(--colour-text-quiet);
    font-weight: 500;
    text-decoration: none;
    transition: background-color 150ms;

    @media (hover: hover) {
      &:hover {
        background: var(--colour-surface);
      }
    }

    &[aria-current] {
      background: var(--colour-action);
      color: var(--colour-on-action);
      font-weight: 600;
    }

    @media (width >= 56rem) {
      font-size: var(--text-large);
    }
  }

  .build {
    display: none;
    color: var(--colour-text-quiet);
    font-size: 0.9375rem;

    @media (width >= 56rem) {
      display: block;
    }
  }
</style>
