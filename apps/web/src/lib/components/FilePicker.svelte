<script lang="ts">
  import { checkPickedFiles, checkPickedFolder, readDrop, type Picked, type PickedItem } from "../transfer/pickedFiles";
  import Button from "./Button.svelte";
  import MainPanel from "./MainPanel.svelte";

  interface Props {
    title: string;
    detail?: string;
    /** The most that the files can hold together. */
    maxBytes?: number;
    /** Files that are dropped on the page do nothing. */
    ignoresDrops?: boolean;
    onpick: (items: PickedItem[]) => void;
    /** Leaves without sending, where that is possible. */
    oncancel?: () => void;
  }

  const { title, detail, maxBytes = Infinity, ignoresDrops = false, onpick, oncancel }: Props = $props();

  let problem = $state("");
  let isDraggedOver = $state(false);

  function handle(picked: Picked): void {
    if (picked.ok) {
      onpick(picked.items);
    } else {
      problem = picked.problem;
    }
  }

  /** Few phones can pick a folder, and nobody needs to there. */
  const canPickFolder = "webkitdirectory" in HTMLInputElement.prototype && !matchMedia("(pointer: coarse)").matches;

  function pick(event: Event & { currentTarget: HTMLInputElement }): void {
    const files = Array.from(event.currentTarget.files ?? []);
    if (files.length > 0) handle(checkPickedFiles(files, maxBytes));
    // The same files can then be picked again, after a problem with them is fixed.
    event.currentTarget.value = "";
  }

  function pickFolder(event: Event & { currentTarget: HTMLInputElement }): void {
    handle(checkPickedFolder(Array.from(event.currentTarget.files ?? []), maxBytes));
    event.currentTarget.value = "";
  }

  function dragOver(event: DragEvent): void {
    if (!event.dataTransfer?.types.includes("Files")) return;
    // Without this, the browser would open the file.
    event.preventDefault();
    isDraggedOver = !ignoresDrops;
  }

  /** The browser also sends this between two parts of the page, and names the part that comes next. */
  function dragLeave(event: DragEvent): void {
    if (!event.relatedTarget) isDraggedOver = false;
  }

  async function drop(event: DragEvent): Promise<void> {
    if (!event.dataTransfer?.types.includes("Files")) return;
    event.preventDefault();
    isDraggedOver = false;
    if (ignoresDrops) return;
    handle(await readDrop(event.dataTransfer, maxBytes));
  }
</script>

<svelte:window ondragover={dragOver} ondragleave={dragLeave} ondrop={drop} />

<MainPanel
  headingLevel={2}
  markPlace={canPickFolder || oncancel ? "aboveButtons" : "bottom"}
  title={isDraggedOver ? "Drop to send" : title}
  detail={isDraggedOver ? undefined : detail}
  markFilled={isDraggedOver ? 1 : 0}
>
  <p id="file-problem" class="problem" role="alert">{problem}</p>
  <div class={{ isDraggedOver }}>
    <label class="files">
      Choose files
      <input type="file" multiple onchange={pick} aria-describedby="file-problem" />
    </label>
    {#if canPickFolder}
      <label class="folder">
        Choose a folder
        <input type="file" webkitdirectory onchange={pickFolder} aria-describedby="file-problem" />
      </label>
    {/if}
    {#if oncancel}
      <Button variant="secondary" onclick={oncancel}>Cancel</Button>
    {/if}
  </div>
</MainPanel>

<style>
  div {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-small);
    margin-block-start: auto;
  }

  .isDraggedOver {
    visibility: hidden;
  }

  label {
    display: grid;
    align-items: center;
    min-block-size: var(--control-height);
    padding-inline: 1.375rem;
    border: 1px solid transparent;
    border-radius: var(--radius);
    font-weight: 600;
    cursor: pointer;
    transition: background-color 150ms;

    &:has(:focus-visible) {
      outline: 2px solid var(--colour-focus);
      outline-offset: 3px;
    }
  }

  .files {
    background: var(--colour-action);
    color: var(--colour-on-action);
  }

  .folder {
    border-color: var(--colour-border);
  }

  @media (hover: hover) {
    .files:hover {
      background: var(--colour-action-hover);
    }

    .folder:hover {
      background: var(--colour-surface);
    }
  }

  input {
    position: absolute;
    inline-size: 1px;
    block-size: 1px;
    opacity: 0;
  }

  .problem {
    max-inline-size: 17em;
    margin-block: 0.875rem;
    font-weight: 500;
    text-wrap: balance;

    &:empty {
      display: none;
    }
  }
</style>
