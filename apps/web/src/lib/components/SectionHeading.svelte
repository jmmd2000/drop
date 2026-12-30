<script lang="ts">
  import type { Snippet } from "svelte";

  interface Props {
    title: string;
    /** Goes at the other end of the row. */
    children?: Snippet;
  }

  const { title, children }: Props = $props();
</script>

<div>
  <h2>{title}</h2>
  {@render children?.()}
</div>

<style>
  div {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-small) var(--space-medium);
    min-block-size: var(--control-height);
  }

  h2 {
    font-size: 1.5rem;
    line-height: 1.25;
    letter-spacing: -0.02em;
  }
</style>
