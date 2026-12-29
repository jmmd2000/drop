<script lang="ts">
  interface Props {
    /** How much of the mark is filled from the bottom, from 0 to 1. */
    filled: number;
  }

  const { filled }: Props = $props();

  const SHAPE = "M0 0h7a9 9 0 0 1 0 18H0z";
</script>

<svg viewBox="0 0 16 18" aria-hidden="true">
  <path class="empty" d={SHAPE} />
  <path class="full" d={SHAPE} style:clip-path="inset({(1 - filled) * 100}% 0 0)" />
</svg>

<style>
  svg {
    inline-size: 1rem;
    block-size: 1.125rem;
    fill: var(--colour-action);
  }

  .empty {
    opacity: 0.22;
  }

  .full {
    transition: clip-path 200ms linear;
  }
</style>
