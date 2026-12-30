<script lang="ts">
  import { MARK_SHAPE } from "./Mark.svelte";

  interface Props {
    /** How much of the mark is filled from the bottom, from 0 to 1. */
    filled: number;
    isTicked: boolean;
  }

  const { filled, isTicked }: Props = $props();
</script>

<svg viewBox="0 0 16 18" aria-hidden="true">
  <path class="empty" d={MARK_SHAPE} />
  <path class="filled" d={MARK_SHAPE} style:clip-path="inset({(1 - filled) * 100}% 0 0)" />
  {#if isTicked}
    <path class="tick" d="m4.6 9.2 2.3 2.3 4.2-5" />
  {/if}
</svg>

<style>
  svg {
    block-size: 100%;
    inline-size: 100%;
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
