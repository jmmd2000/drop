<script lang="ts">
  import { formatBytes, totalSize, type OfferedFile } from "@drop/protocol/client";
  import { countFiles } from "../transfer/countFiles";
  import type { FileSaver } from "../transfer/fileSaver.svelte";
  import Icon, { type IconName } from "./Icon.svelte";
  import SaveButton from "./SaveButton.svelte";

  interface Props {
    files: Pick<OfferedFile, "name" | "size">[];
    /** The files that can be saved, in the order of the list. */
    receivedFiles?: File[];
    /** Saves the received files. */
    saver?: FileSaver;
    /** How many files, from the start of the list, the other device has confirmed. */
    confirmedCount?: number;
  }

  const { files, receivedFiles = [], saver, confirmedCount = 0 }: Props = $props();

  const rows = $derived(files.map(({ name, size }, index) => ({ name, size, receivedFile: receivedFiles[index], isConfirmed: index < confirmedCount })));

  let list = $state<HTMLElement>();
  let listHeight = $state(0);
  /** A list that scrolls takes the focus, so that the arrow keys can scroll it. */
  const isScrollable = $derived(list !== undefined && files.length > 0 && listHeight < list.scrollHeight);

  function iconFor(name: string): IconName {
    if (/\.(avif|gif|heic|jpe?g|png|svg|webp)$/i.test(name)) return "image";
    if (/\.(7z|gz|rar|tar|tgz|zip)$/i.test(name)) return "archive";
    return "document";
  }
</script>

{#if files.length > 0}
  <p class="summary"><span>{countFiles(files)}</span> <span class="total">{formatBytes(totalSize(files))}</span></p>
  <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
  <ul bind:this={list} bind:clientHeight={listHeight} tabindex={isScrollable ? 0 : undefined}>
    {#each rows as { name, size, receivedFile, isConfirmed }, index (index)}
      <li>
        <span class="icon"><Icon name={iconFor(name)} /></span>
        <span class="file">
          <span class="name">{name}</span>
          <span class="size">{formatBytes(size)}</span>
        </span>
        {#if receivedFile && saver}
          <SaveButton {name} isSaved={saver.isSaved(receivedFile)} onsave={() => saver.save({ file: receivedFile, name })} />
        {:else if isConfirmed}
          <span class="tick"><Icon name="check" /></span>
        {/if}
      </li>
    {/each}
  </ul>
{/if}

<style>
  .summary {
    display: flex;
    justify-content: space-between;
    gap: 0.75rem;
    margin-block-end: 1.25rem;
    font-size: var(--text-large);
    font-weight: 600;
    line-height: 1.3;
  }

  .total {
    color: var(--colour-text-quiet);
    font-size: var(--text-medium);
    font-weight: 400;
    font-variant-numeric: tabular-nums;
  }

  ul {
    display: grid;
    align-content: start;
    gap: 0.875rem;
    min-block-size: 0;
    margin: 0;
    padding: 0;
    overflow-y: auto;
    list-style: none;
    scrollbar-width: thin;
  }

  li {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr) auto;
    align-items: center;
    column-gap: 0.875rem;
  }

  .icon {
    display: grid;
    place-content: center;
    inline-size: 2.75rem;
    block-size: 2.75rem;
    border-radius: 8px;
    background: var(--colour-surface);
    color: var(--colour-text-quiet);
  }

  .file {
    display: grid;
  }

  .name {
    font-weight: 500;
    line-height: 1.35;
    overflow-wrap: anywhere;
  }

  .size {
    color: var(--colour-text-quiet);
    font-size: var(--text-small);
    font-variant-numeric: tabular-nums;
  }

  .tick {
    display: grid;
    color: var(--colour-link);
    animation: appear 300ms var(--ease);
  }

  @keyframes appear {
    from {
      opacity: 0;
      transform: scale(0.6);
    }
  }
</style>
