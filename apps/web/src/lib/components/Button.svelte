<script lang="ts">
  import type { Snippet } from "svelte";
  import type { HTMLButtonAttributes } from "svelte/elements";

  interface Props extends HTMLButtonAttributes {
    type?: "button" | "submit";
    children: Snippet;
  }

  const { type = "button", children, ...attributes }: Props = $props();
</script>

<button {type} {...attributes}>{@render children()}</button>

<style>
  button {
    min-block-size: var(--control-height);
    padding-inline: var(--space-medium);
    border: 0;
    border-radius: var(--radius);
    background: var(--colour-action);
    color: var(--colour-on-action);
    font: inherit;
    font-weight: 600;
    cursor: pointer;

    &:disabled {
      opacity: 0.6;
      cursor: default;
    }
  }
</style>
