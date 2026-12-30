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
    gap: 0.375rem;
  }

  label {
    font-weight: 500;
  }

  .control {
    display: flex;
    align-items: stretch;
    gap: var(--space-small);
  }

  input {
    flex: 1;
    min-inline-size: 0;
    min-block-size: 3.25rem;
    padding-inline: var(--space-medium);
    border: 1px solid var(--colour-border);
    border-radius: var(--radius);
    background: var(--colour-field);
    color: var(--colour-field-text);
    font: inherit;
    font-size: var(--text-large);
    font-weight: 500;

    &::placeholder {
      color: var(--colour-field-quiet);
      font-weight: 400;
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
