<script lang="ts">
  import type { Snippet } from "svelte";

  interface Props {
    title: string;
    /** On a phone the section's link is right above and says the same, so the title is only read aloud. */
    isNamedAbove?: boolean;
    /** Goes at the other end of the row. */
    children?: Snippet;
  }

  const { title, isNamedAbove = false, children }: Props = $props();
</script>

<div>
  <h2 class={{ isNamedAbove }}>{title}</h2>
  {@render children?.()}
</div>

<style>
  div {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-small) var(--space-medium);
    min-block-size: 2.25rem;

    @media (width >= 56rem) {
      min-block-size: var(--control-height);
    }
  }

  h2 {
    font-size: 1.5rem;
    line-height: 1.25;
    letter-spacing: -0.02em;

    &.isNamedAbove {
      @media (width < 56rem) {
        position: absolute;
        inline-size: 1px;
        block-size: 1px;
        overflow: hidden;
        clip-path: inset(50%);
      }
    }
  }
</style>
