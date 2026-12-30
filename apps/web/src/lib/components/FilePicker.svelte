<script lang="ts">
  import { checkPickedFiles, readDroppedFiles, type PickedFiles } from "../transfer/pickedFiles";
  import MainPanel from "./MainPanel.svelte";

  interface Props {
    detail?: string;
    /** The most that the files can hold together. */
    maxBytes?: number;
    /** Files that are dropped on the page do nothing. */
    ignoresDrops?: boolean;
    onpick: (files: File[]) => void;
  }

  const { detail, maxBytes = Infinity, ignoresDrops = false, onpick }: Props = $props();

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

<MainPanel headingLevel={2} title={isDraggedOver ? "Drop to send" : "Send"} detail={isDraggedOver ? undefined : detail} markFilled={isDraggedOver ? 1 : 0}>
  <p id="file-problem" class="problem" role="alert">{problem}</p>
  <label class={{ isDraggedOver }}>
    Choose files
    <input type="file" multiple onchange={pick} aria-describedby="file-problem" />
  </label>
</MainPanel>

<style>
  label {
    display: grid;
    align-items: center;
    align-self: start;
    min-block-size: var(--control-height);
    margin-block-start: auto;
    padding-inline: 1.375rem;
    border-radius: var(--radius);
    background: var(--colour-action);
    color: var(--colour-on-action);
    font-weight: 600;
    cursor: pointer;
    transition: background-color 150ms;

    &.isDraggedOver {
      visibility: hidden;
    }

    &:has(:focus-visible) {
      outline: 2px solid var(--colour-focus);
      outline-offset: 3px;
    }

    @media (hover: hover) {
      &:hover {
        background: var(--colour-action-hover);
      }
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
