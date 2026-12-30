<script lang="ts">
  interface Props {
    label: string;
    isOn: boolean;
    /** Resolves when `isOn` is up to date, whether or not it changed. */
    onchange: (isOn: boolean) => Promise<void>;
  }

  const { label, isOn, onchange }: Props = $props();

  async function change(event: Event & { currentTarget: HTMLInputElement }): Promise<void> {
    const input = event.currentTarget;
    await onchange(input.checked);
    // The browser has moved it already. If that wasn't saved, it goes back.
    input.checked = isOn;
  }
</script>

<label>
  <input type="checkbox" role="switch" checked={isOn} onchange={change} />
  {label}
</label>

<style>
  label {
    display: flex;
    align-items: center;
    gap: 0.75rem;
    min-block-size: var(--control-height);
    font-weight: 500;
    cursor: pointer;
  }

  input {
    flex: none;
    position: relative;
    inline-size: 3rem;
    block-size: 1.75rem;
    margin: 0;
    border-radius: 0.875rem;
    background: var(--colour-border);
    appearance: none;
    cursor: pointer;
    transition: background-color 150ms;

    &::after {
      content: "";
      position: absolute;
      inset: 3px auto auto 3px;
      inline-size: calc(1.75rem - 6px);
      block-size: calc(1.75rem - 6px);
      border-radius: 50%;
      background: oklch(0.99 0.003 262);
      transition: translate 200ms var(--ease);
    }

    &:checked {
      background: var(--colour-switch-on);

      &::after {
        translate: 1.25rem;
      }
    }
  }
</style>
