<script lang="ts">
  import { checkPickedFiles, readDroppedFiles, type PickedFiles } from "../transfer/pickedFiles";

  interface Props {
    /** The most that the files can hold together. */
    maxBytes?: number;
    onpick: (files: File[]) => void;
  }

  const { maxBytes = Infinity, onpick }: Props = $props();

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
    isDraggedOver = true;
  }

  function drop(event: DragEvent): void {
    if (!event.dataTransfer?.types.includes("Files")) return;
    event.preventDefault();
    isDraggedOver = false;
    handle(readDroppedFiles(event.dataTransfer, maxBytes));
  }
</script>

<svelte:window ondragover={dragOver} ondragleave={() => (isDraggedOver = false)} ondrop={drop} />

<label class={{ isDraggedOver }}>
  <span class="action">Choose files</span>
  <span class="hint">or drop them here</span>
  <input type="file" multiple onchange={pick} aria-describedby="file-problem" />
</label>
<p id="file-problem" class="problem" role="alert">{problem}</p>

<style>
  label {
    display: grid;
    place-content: center;
    justify-items: center;
    gap: var(--space-small);
    inline-size: 100%;
    min-block-size: 12rem;
    padding: var(--space-medium);
    border: 2px dashed var(--colour-border);
    border-radius: var(--radius);
    background: var(--colour-surface);
    cursor: pointer;

    &.isDraggedOver {
      border-color: var(--colour-focus);
    }

    &:focus-within {
      outline: 3px solid var(--colour-focus);
      outline-offset: 2px;
    }
  }

  .action {
    font-size: var(--text-large);
    font-weight: 600;
  }

  .hint {
    color: var(--colour-text-quiet);
  }

  input {
    position: absolute;
    inline-size: 1px;
    block-size: 1px;
    opacity: 0;
  }

  .problem {
    color: var(--colour-error);

    &:empty {
      display: none;
    }
  }
</style>
