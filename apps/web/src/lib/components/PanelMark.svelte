<script lang="ts">
  import { MARK_SHAPE } from "./Mark.svelte";

  interface Props {
    /** How much of the mark is filled from the bottom, from 0 to 1. */
    filled: number;
    isTicked: boolean;
    /** One slice for each file, from the top, with whether it has arrived. The others stand out. */
    slices?: boolean[];
  }

  const { filled, isTicked, slices = [] }: Props = $props();

  /** Leaves a thin gap between slices, in percent of the height. */
  const GAP = 0.8;

  function clipSlice(index: number): string {
    const top = (index / slices.length) * 100 + (index > 0 ? GAP : 0);
    const bottom = 100 - ((index + 1) / slices.length) * 100 + (index < slices.length - 1 ? GAP : 0);
    return `inset(${top}% 0 ${bottom}%)`;
  }
</script>

<svg viewBox="0 0 16 18" aria-hidden="true">
  {#each slices as hasArrived, index (index)}
    <path class={["slice", { hasArrived }]} d={MARK_SHAPE} style:clip-path={clipSlice(index)} />
  {:else}
    <path class="empty" d={MARK_SHAPE} />
    <path class="filled" d={MARK_SHAPE} style:clip-path="inset({(1 - filled) * 100}% 0 0)" />
  {/each}
  {#if isTicked}
    <path class="tick" d="m4.6 9.2 2.3 2.3 4.2-5" />
  {/if}
</svg>

<style>
  svg {
    block-size: 100%;
    inline-size: 100%;
    overflow: visible;
  }

  .slice {
    fill: var(--mark-slice-missing);
    transform: translateX(4px);

    &.hasArrived {
      fill: var(--mark-slice-arrived);
      transform: none;
    }
  }

  .empty {
    fill: var(--mark-empty);
  }

  .filled {
    fill: var(--mark-filled);
    transition: clip-path 300ms linear;
  }

  .tick {
    fill: none;
    stroke: var(--colour-text);
    stroke-width: 0.8;
    stroke-linecap: round;
    stroke-linejoin: round;
    stroke-dasharray: 14;
    animation: draw 500ms 150ms var(--ease) backwards;
  }

  @keyframes draw {
    from {
      stroke-dashoffset: 14;
    }
  }
</style>
