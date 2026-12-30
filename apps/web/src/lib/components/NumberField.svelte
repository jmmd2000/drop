<script lang="ts">
  interface Props {
    label: string;
    value: number;
    min: number;
    max: number;
    /** What the number counts, such as "days", when the label doesn't say it. */
    unit?: string;
  }

  let { label, value = $bindable(), min, max, unit }: Props = $props();

  const id = $props.id();
</script>

<div class="field">
  <label for={id}>{label}</label>
  <div class="control">
    <input {id} type="number" inputmode="numeric" required {min} {max} step="1" bind:value aria-describedby={unit && `${id}-unit`} />
    {#if unit}
      <span id="{id}-unit">{unit}</span>
    {/if}
  </div>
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
