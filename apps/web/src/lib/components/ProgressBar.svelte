<script lang="ts">
  import { formatBytes, formatDuration, type Progress } from "@drop/protocol/client";
  import { progressShare } from "../transfer/progressShare";

  interface Props {
    label: string;
    /** Null before anything has moved. */
    progress: Progress | null;
  }

  const { label, progress }: Props = $props();
</script>

<div class="progress">
  <progress aria-label={label} max="100" value={Math.floor(progressShare(progress) * 100)}></progress>
  <p>
    {#if progress}
      <span>{formatBytes(progress.doneBytes)} of {formatBytes(progress.totalBytes)}</span>
      {#if progress.secondsLeft}
        <span>{formatDuration(progress.secondsLeft)} left</span>
      {/if}
    {/if}
  </p>
</div>

<style>
  .progress {
    display: grid;
    gap: var(--space-small);
  }

  progress {
    appearance: none;
    overflow: hidden;
    inline-size: 100%;
    block-size: 0.5rem;
    border: 0;
    border-radius: 4px;
    background: var(--colour-line);

    &::-webkit-progress-bar {
      background: var(--colour-line);
    }

    &::-webkit-progress-value {
      border-radius: 4px;
      background: var(--colour-action);
      transition: inline-size 200ms linear;
    }

    &::-moz-progress-bar {
      border-radius: 4px;
      background: var(--colour-action);
    }
  }

  p {
    display: flex;
    justify-content: space-between;
    gap: var(--space-medium);
    min-block-size: 1.5em;
    color: var(--colour-text-quiet);
    font-variant-numeric: tabular-nums;
  }
</style>
