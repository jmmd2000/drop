<script lang="ts">
  import type { Snippet } from "svelte";
  import type { HTMLInputAttributes } from "svelte/elements";

  interface Props extends HTMLInputAttributes {
    label: string;
    value: string;
    /** What is wrong with the value, if something is. */
    error?: string | null;
    /** Goes beside the input. */
    children?: Snippet;
  }

  let { label, value = $bindable(), error = null, children, ...attributes }: Props = $props();

  const id = $props.id();
</script>

<div class="field">
  <label for={id}>{label}</label>
  <div class="control">
    <input {id} bind:value aria-invalid={error !== null} aria-describedby={error === null ? undefined : `${id}-error`} {...attributes} />
    {@render children?.()}
  </div>
  <p id="{id}-error" class="error" role="alert">{error ?? ""}</p>
</div>

<style>
  .field {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: var(--space-small);
  }

  label {
    font-weight: 500;
  }

  .control {
    display: flex;
    gap: var(--space-small);
  }

  input {
    flex: 1;
    min-inline-size: 0;
    min-block-size: var(--control-height);
    padding-inline: 0.875rem;
    border: 1px solid var(--colour-border);
    border-radius: var(--radius);
    background: var(--colour-page);
    color: inherit;
    font: inherit;

    &::placeholder {
      color: var(--colour-text-quiet);
      opacity: 1;
    }

    &[aria-invalid="true"] {
      border-color: var(--colour-error);
    }
  }

  .error {
    color: var(--colour-error);

    &:empty {
      display: none;
    }
  }
</style>
