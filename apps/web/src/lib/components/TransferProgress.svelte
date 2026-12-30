<script lang="ts">
  import { formatBytes, formatDuration, type Progress } from "@drop/protocol/client";
  import { progressShare } from "../transfer/progressShare";

  interface Props {
    label: string;
    /** Null before anything has moved. */
    progress: Progress | null;
    /** The percentage and the time left show only while files move. */
    isMoving: boolean;
  }

  const { label, progress, isMoving }: Props = $props();

  const percent = $derived(Math.floor(progressShare(progress) * 100));
</script>

<div>
  <progress class="visually-hidden" aria-label={label} max="100" value={percent}></progress>
  {#if isMoving}
    <p class="percent" aria-hidden="true">{percent}<span>%</span></p>
  {/if}
  <p class="amount">
    {#if progress}
      {formatBytes(progress.doneBytes)} of {formatBytes(progress.totalBytes)}{#if isMoving && progress.secondsLeft}, {formatDuration(progress.secondsLeft)} left{/if}
    {/if}
  </p>
</div>

<style>
  div {
    margin-block-start: auto;
    font-variant-numeric: tabular-nums;
  }

  .percent {
    margin-inline-start: -0.04em;
    font-size: var(--text-percent);
    font-weight: 600;
    line-height: 0.9;
    letter-spacing: -0.055em;
  }

  span {
    margin-inline-start: 0.06em;
    font-size: 0.5em;
    letter-spacing: -0.02em;
  }

  .amount {
    min-block-size: 1.5em;
    margin-block-start: 1.25rem;
    color: var(--colour-text-quiet);

    @media (width >= 56rem) {
      font-size: var(--text-large);
    }
  }
</style>
