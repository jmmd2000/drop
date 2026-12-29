<script module lang="ts">
  export type Task = "send" | "receive";
</script>

<script lang="ts">
  interface Props {
    task: Task;
  }

  let { task = $bindable() }: Props = $props();
</script>

<div class={["switch", task]}>
  <button type="button" aria-pressed={task === "send"} onclick={() => (task = "send")}>Send</button>
  <button type="button" aria-pressed={task === "receive"} onclick={() => (task = "receive")}>Receive</button>
</div>

<style>
  .switch {
    position: relative;
    display: grid;
    grid-template-columns: 1fr 1fr;
    padding: 3px;
    border-radius: calc(var(--radius) + 1px);
    background: var(--colour-track);

    &::before {
      content: "";
      position: absolute;
      inset: 3px 50% 3px 3px;
      border-radius: 6px;
      background: var(--colour-page);
      box-shadow: 0 1px 2px oklch(0.24 0.01 255 / 0.16);
      transition: transform 250ms var(--ease);
    }

    &.receive::before {
      transform: translateX(100%);
    }
  }

  button {
    position: relative;
    min-block-size: var(--control-height);
    border: 0;
    border-radius: 6px;
    background: none;
    color: var(--colour-text-quiet);
    font: inherit;
    font-weight: 500;
    cursor: pointer;

    &[aria-pressed="true"] {
      color: var(--colour-text);
    }
  }
</style>
