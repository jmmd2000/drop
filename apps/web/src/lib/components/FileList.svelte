<script lang="ts">
  import { formatBytes, type OfferedFile } from "@drop/protocol/client";
  import type { Snippet } from "svelte";

  interface Props {
    files: Pick<OfferedFile, "name" | "size">[];
    /** The SHA-256 of each file that both sides have, by its place in the list. */
    hashes?: string[];
    /** Goes at the end of each file's row. */
    action?: Snippet<[index: number]>;
  }

  const { files, hashes = [], action }: Props = $props();

  /** Enough to compare by eye. Both devices have already compared the whole hash. */
  function fingerprintOf(hash: string): string {
    return `${hash.slice(0, 4)} ${hash.slice(4, 8)}`;
  }
</script>

<ul>
  {#each files as file, index (index)}
    {@render row(file, hashes[index], index)}
  {/each}
</ul>

{#snippet row(file: Pick<OfferedFile, "name" | "size">, hash: string | undefined, index: number)}
  <li>
    <span class="name">{file.name}</span>
    <span class="size">{formatBytes(file.size)}</span>
    {#if hash}
      <span class="fingerprint"><span class="label">Fingerprint</span> {fingerprintOf(hash)}</span>
    {/if}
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

  .size,
  .fingerprint {
    color: var(--colour-text-quiet);
    font-variant-numeric: tabular-nums;
  }

  .fingerprint {
    grid-column: 1;
    font-size: var(--text-small);
  }

  .action {
    grid-column: 2;
    grid-row: 2 / span 2;
  }
</style>
