<script lang="ts">
  import type { Snippet } from "svelte";

  interface Props {
    /** A strip is one row when there is room, with its heading at the start. */
    isStrip?: boolean;
    children: Snippet;
  }

  const { isStrip = false, children }: Props = $props();
</script>

<div class={{ isStrip }}>{@render children()}</div>

<style>
  div {
    display: flex;
    flex-direction: column;
    min-block-size: 0;
    padding: var(--space-panel);
    border-radius: var(--radius-panel);
    background: var(--colour-card);
  }

  .isStrip {
    gap: 0.625rem;

    :global(h2) {
      @media (width < 56rem) {
        font-size: 1.5rem;
        letter-spacing: -0.02em;
      }
    }

    @media (width >= 56rem) {
      flex-direction: row;
      align-items: center;
      justify-content: space-between;
      gap: 2rem;
      padding-block: 1.75rem;
    }
  }
</style>
