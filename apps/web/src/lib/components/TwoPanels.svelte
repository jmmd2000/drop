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
    display: flex;
    flex: 1;
    flex-direction: column;
    gap: 0.75rem;
    min-block-size: 0;

    /* The card is as high as its list, and the panel gets the rest. A list that is too long scrolls in its card. */
    & > :global(:first-child) {
      flex: 1 0 auto;
    }

    & > :global(:last-child) {
      flex: 0 1 auto;
      min-block-size: 7rem;
    }

    @media (width >= 56rem) {
      display: grid;
      grid-template-rows: minmax(0, 1fr);
      grid-template-columns: minmax(0, 1.25fr) minmax(0, 1fr);
      gap: var(--space-medium);
    }

    @media (width >= 70rem) {
      grid-template-columns: minmax(0, 1.55fr) minmax(0, 1fr);
    }
  }
</style>
