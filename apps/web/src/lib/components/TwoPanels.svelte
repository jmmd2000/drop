<script lang="ts">
  import type { Snippet } from "svelte";

  interface Props {
    /** A MainPanel. */
    main: Snippet;
    /** A Card. */
    side: Snippet;
  }

  const { main, side }: Props = $props();
</script>

<div>
  {@render main()}
  {@render side()}
</div>

<style>
  div {
    display: grid;
    flex: 1;
    grid-template-rows: auto 1fr;
    gap: 0.75rem;
    min-block-size: 0;

    @media (width >= 56rem) {
      grid-template-rows: minmax(0, 1fr);
      grid-template-columns: minmax(0, 1.25fr) minmax(0, 1fr);
      gap: var(--space-medium);
    }

    @media (width >= 70rem) {
      grid-template-columns: minmax(0, 1.55fr) minmax(0, 1fr);
    }
  }
</style>
