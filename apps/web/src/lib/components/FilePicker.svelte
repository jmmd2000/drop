<script lang="ts">
  import Icon from "./Icon.svelte";
  import { checkPickedFiles, readDroppedFiles, type PickedFiles } from "../transfer/pickedFiles";

  interface Props {
    /** The most that the files can hold together. */
    maxBytes?: number;
    /** Files that are dropped on the page do nothing. */
    ignoresDrops?: boolean;
    onpick: (files: File[]) => void;
  }

  const { maxBytes = Infinity, ignoresDrops = false, onpick }: Props = $props();

  let problem = $state("");
  let isDraggedOver = $state(false);

  function handle(picked: PickedFiles): void {
    if (picked.ok) {
      onpick(picked.files);
    } else {
      problem = picked.problem;
    }
  }

  function pick(event: Event & { currentTarget: HTMLInputElement }): void {
    const files = Array.from(event.currentTarget.files ?? []);
    if (files.length > 0) handle(checkPickedFiles(files, maxBytes));
    // The same files can then be picked again, after a problem with them is fixed.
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

  function drop(event: DragEvent): void {
    if (!event.dataTransfer?.types.includes("Files")) return;
    event.preventDefault();
    isDraggedOver = false;
    if (ignoresDrops) return;
    handle(readDroppedFiles(event.dataTransfer, maxBytes));
  }
</script>

<svelte:window ondragover={dragOver} ondragleave={dragLeave} ondrop={drop} />

<label class={{ isDraggedOver }}>
  {#if isDraggedOver}
    <Icon name="download" />
    <span>Drop the files</span>
  {:else}
    <span class="action">Choose files</span>
    <span class="hint">or drop them here</span>
  {/if}
  <input type="file" multiple onchange={pick} aria-describedby="file-problem" />
</label>
<p id="file-problem" class="problem" role="alert">{problem}</p>

<style>
  label {
    display: grid;
    place-content: center;
    justify-items: center;
    gap: 0.75rem;
    block-size: 15rem;
    border: 1px dashed var(--colour-border);
    border-radius: var(--radius);
    cursor: pointer;
    transition:
      background-color 200ms,
      border-color 200ms;

    &.isDraggedOver {
      border: 1px solid var(--colour-action);
      background: var(--colour-tint);
      font-weight: 500;
    }

    &:has(:focus-visible) {
      outline: 2px solid var(--colour-focus);
      outline-offset: 2px;
    }

    &:hover .action {
      background: var(--colour-action-hover);
    }
  }

  .action {
    display: grid;
    align-items: center;
    min-block-size: var(--control-height);
    padding-inline: 1.125rem;
    border-radius: var(--radius);
    background: var(--colour-action);
    color: var(--colour-on-action);
    font-weight: 500;
    transition: background-color 150ms;
  }

  .hint {
    color: var(--colour-text-quiet);

    @media (pointer: coarse) {
      display: none;
    }
  }

  input {
    position: absolute;
    inline-size: 1px;
    block-size: 1px;
    opacity: 0;
  }

  .problem {
    margin-block-start: var(--space-small);
    color: var(--colour-error);

    &:empty {
      display: none;
    }
  }
</style>
