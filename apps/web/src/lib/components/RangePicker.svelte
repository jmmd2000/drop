<script lang="ts">
  import { STATS_RANGES, type StatsRange } from "@drop/protocol/client";

  interface Props {
    range: StatsRange;
    onpick: (range: StatsRange) => void;
  }

  const { range, onpick }: Props = $props();
</script>

<div role="group" aria-label="Time">
  {#each STATS_RANGES as days (days)}
    <button type="button" aria-pressed={days === range} onclick={() => onpick(days)}>{days} days</button>
  {/each}
</div>

<style>
  div {
    display: flex;
    gap: 0.25rem;
    padding: 0.25rem;
    border-radius: 0.75rem;
    background: var(--colour-surface);
  }

  button {
    min-block-size: 2.75rem;
    padding-inline: 0.625rem;

    @media (width >= 24rem) {
      padding-inline: 0.875rem;
    }

    border: 0;
    border-radius: 0.5rem;
    background: none;
    color: var(--colour-text-quiet);
    font: inherit;
    font-weight: 500;
    white-space: nowrap;
    cursor: pointer;

    &:hover {
      color: var(--colour-text);
    }

    &[aria-pressed="true"] {
      background: var(--colour-card);
      color: var(--colour-text);
      font-weight: 600;
    }
  }
</style>
