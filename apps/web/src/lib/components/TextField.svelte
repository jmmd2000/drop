<script lang="ts">
  import type { HTMLInputAttributes } from "svelte/elements";

  interface Props extends HTMLInputAttributes {
    label: string;
    value: string;
    /** What is wrong with the value, if something is. */
    error?: string | null;
  }

  let { label, value = $bindable(), error = null, ...attributes }: Props = $props();

  const id = $props.id();
</script>

<div class="field">
  <label for={id}>{label}</label>
  <input {id} bind:value aria-invalid={error !== null} aria-describedby={error === null ? undefined : `${id}-error`} {...attributes} />
  <p id="{id}-error" class="error" role="alert">{error ?? ""}</p>
</div>

<style>
  .field {
    display: grid;
    gap: var(--space-small);
  }

  label {
    font-weight: 600;
  }

  input {
    min-block-size: var(--control-height);
    padding-inline: var(--space-medium);
    border: 1px solid var(--colour-border);
    border-radius: var(--radius);
    background: var(--colour-page);
    color: inherit;
    font: inherit;
  }

  .error {
    color: var(--colour-error);

    &:empty {
      display: none;
    }
  }
</style>
