<script lang="ts">
  import { formatBytes, type OfferedFile } from "@drop/protocol/client";
  import type { Snippet } from "svelte";

  interface Props {
    files: Pick<OfferedFile, "name" | "size">[];
    /** Goes at the end of each file's row. */
    action?: Snippet<[index: number]>;
  }

  const { files, action }: Props = $props();
</script>

<ul>
  {#each files as file, index (index)}
    {@render row(file, index)}
  {/each}
</ul>

{#snippet row(file: Pick<OfferedFile, "name" | "size">, index: number)}
  <li>
    <span class="name">{file.name}</span>
    <span class="size">{formatBytes(file.size)}</span>
    {#if action}
      <span class="action">{@render action(index)}</span>
    {/if}
  </li>
{/snippet}

<style>
  ul {
    display: grid;
    gap: var(--space-small);
    inline-size: 100%;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  li {
    display: grid;
    grid-template-columns: 1fr auto;
    column-gap: var(--space-medium);
  }

  .name {
    overflow-wrap: anywhere;
  }

  .size {
    color: var(--colour-text-quiet);
    font-variant-numeric: tabular-nums;
  }

  .action {
    grid-column: 2;
    grid-row: 2 / span 2;
  }
</style>
