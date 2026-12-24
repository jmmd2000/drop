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
    gap: var(--space-small);
  }

  label {
    font-weight: 600;
  }

  .control {
    display: flex;
    align-items: center;
    min-block-size: var(--control-height);
    padding-inline: var(--space-medium);
    border: 1px solid var(--colour-border);
    border-radius: var(--radius);

    &:focus-within {
      outline: 3px solid var(--colour-focus);
      outline-offset: 2px;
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
    color: var(--colour-text-quiet);
  }
</style>
