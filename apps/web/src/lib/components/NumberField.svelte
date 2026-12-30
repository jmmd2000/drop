<script lang="ts">
  interface Props {
    label: string;
    value: number;
    min: number;
    max: number;
    /** What the number counts, such as "days", when the label doesn't say it. */
    unit?: string;
    /** What is wrong with the number, if something is. */
    error?: string;
    /** Puts the label and the number in one row. */
    isRow?: boolean;
  }

  let { label, value = $bindable(), min, max, unit, error, isRow = false }: Props = $props();

  const id = $props.id();
</script>

<div class={["field", { isRow }]}>
  <label for={id}>{label}</label>
  <div class={["control", { hasError: error !== undefined }]}>
    <input {id} type="number" inputmode="numeric" required {min} {max} step="1" bind:value aria-invalid={error !== undefined} aria-describedby="{id}-unit {id}-error" />
    {#if unit}
      <span id="{id}-unit">{unit}</span>
    {/if}
  </div>
  <p id="{id}-error" role="alert">{error ?? ""}</p>
</div>

<style>
  .field {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: var(--space-small);
  }

  .isRow {
    grid-template-columns: minmax(0, 1fr) 8.5rem;
    gap: 0 var(--space-medium);
    align-items: center;

    @media (width >= 40rem) {
      grid-template-columns: minmax(0, 1fr) 13.75rem;
    }
  }

  p {
    color: var(--colour-error);
    font-size: 0.9375rem;

    &:empty {
      display: none;
    }

    .isRow & {
      grid-column: 1 / -1;
      justify-self: end;
      margin-block-start: 0.375rem;
    }
  }

  .control.hasError {
    border-color: var(--colour-error);
  }

  label {
    font-weight: 500;
  }

  .control {
    display: flex;
    align-items: center;
    min-block-size: var(--control-height);
    padding-inline: 0.875rem;
    border: 1px solid var(--colour-border);
    border-radius: var(--radius);
    background: var(--colour-field);
    color: var(--colour-field-text);

    &:focus-within {
      outline: 2px solid var(--colour-focus);
      outline-offset: 3px;
    }
  }

  input {
    flex: 1;
    min-inline-size: 0;
    border: 0;
    background: none;
    color: inherit;
    font: inherit;
    outline: none;
  }

  span {
    white-space: nowrap;
    color: var(--colour-field-quiet);
  }
</style>
