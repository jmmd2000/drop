<script lang="ts">
  import { formatBytes, type OfferedFile } from "@drop/protocol/client";
  import Icon, { type IconName } from "./Icon.svelte";
  import SaveButton from "./SaveButton.svelte";

  interface Props {
    files: Pick<OfferedFile, "name" | "size">[];
    /** The files that can be saved, in the order of the list. */
    receivedFiles?: File[];
  }

  const { files, receivedFiles = [] }: Props = $props();

  const rows = $derived(files.map(({ name, size }, index) => ({ name, size, receivedFile: receivedFiles[index] })));

  function iconFor(name: string): IconName {
    if (/\.(avif|gif|heic|jpe?g|png|svg|webp)$/i.test(name)) return "image";
    if (/\.(7z|gz|rar|tar|tgz|zip)$/i.test(name)) return "archive";
    return "document";
  }
</script>

<ul>
  {#each rows as { name, size, receivedFile }, index (index)}
    <li class={{ canSave: receivedFile }}>
      <span class="icon"><Icon name={iconFor(name)} /></span>
      <span class="name">{name}</span>
      <span class="size">{formatBytes(size)}</span>
      {#if receivedFile}
        <span class="save"><SaveButton file={receivedFile} {name} /></span>
      {/if}
    </li>
  {/each}
</ul>

<style>
  ul {
    display: grid;
    gap: var(--space-medium);
    margin: 0;
    padding: 0;
    list-style: none;
  }

  li {
    display: grid;
    grid-template-columns: auto 1fr auto;
    column-gap: 0.75rem;
  }

  .icon {
    padding-block-start: 0.125rem;
    color: var(--colour-text-quiet);
  }

  .name {
    overflow-wrap: anywhere;
  }

  .size {
    color: var(--colour-text-quiet);
    font-variant-numeric: tabular-nums;
  }

  .canSave {
    align-items: center;

    .icon {
      grid-row: 1 / span 2;
    }

    .size {
      grid-row: 2;
      grid-column: 2;
      font-size: var(--text-small);
    }

    .save {
      grid-row: 1 / span 2;
      grid-column: 3;
    }
  }
</style>
