<script lang="ts">
  import { formatBytes, totalSize } from "@drop/protocol/client";
  import { countFiles } from "../transfer/countFiles";
  import type { FileSaver } from "../transfer/fileSaver.svelte";
  import type { FileRow } from "../transfer/receivedFiles.svelte";
  import FilePicture from "./FilePicture.svelte";
  import Icon from "./Icon.svelte";
  import SaveButton from "./SaveButton.svelte";

  interface Props {
    rows: FileRow[];
    /** Saves the received files. */
    saver?: FileSaver;
  }

  const { rows, saver }: Props = $props();

  let list = $state<HTMLElement>();
  let listHeight = $state(0);
  /** A list that scrolls takes the focus, so that the arrow keys can scroll it. */
  const isScrollable = $derived(list !== undefined && rows.length > 0 && listHeight < list.scrollHeight);
</script>

{#if rows.length > 0}
  <p class="summary"><span>{countFiles(rows)}</span> <span class="total">{formatBytes(totalSize(rows))}</span></p>
  <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
  <ul bind:this={list} bind:clientHeight={listHeight} tabindex={isScrollable ? 0 : undefined}>
    {#each rows as { id, name, size, receivedFile, sentFile, isConfirmed, isMissing } (id)}
      <li class={{ isMissing }}>
        <FilePicture {name} file={receivedFile ?? sentFile} />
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
    transition: padding-inline-start 240ms var(--ease);

    /* One picture and the gap after it. */
    &.isMissing {
      padding-inline-start: 3.625rem;
    }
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
