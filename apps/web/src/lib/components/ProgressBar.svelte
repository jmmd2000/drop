<script lang="ts">
  import { formatBytes, formatDuration, type Progress } from "@drop/protocol/client";

  interface Props {
    label: string;
    /** Null before anything has moved. */
    progress: Progress | null;
  }

  const { label, progress }: Props = $props();

  const percent = $derived(progress && progress.totalBytes > 0 ? Math.floor((progress.doneBytes / progress.totalBytes) * 100) : 0);

  function describe({ doneBytes, totalBytes, bytesPerSecond, secondsLeft }: Progress): string {
    const amount = `${formatBytes(doneBytes)} of ${formatBytes(totalBytes)}`;
    const speed = `${formatBytes(bytesPerSecond)}/s`;
    return secondsLeft ? `${amount}, ${speed}, ${formatDuration(secondsLeft)} left` : `${amount}, ${speed}`;
  }
</script>

<div class="progress">
  <progress aria-label={label} max="100" value={percent}></progress>
  <p>{progress ? describe(progress) : ""}</p>
</div>

<style>
  .progress {
    display: grid;
    inline-size: 100%;
    gap: var(--space-small);
  }

  progress {
    inline-size: 100%;
    block-size: 1rem;
    accent-color: var(--colour-action);
  }

  p {
    min-block-size: 1.5em;
    color: var(--colour-text-quiet);
    font-variant-numeric: tabular-nums;
  }
</style>
