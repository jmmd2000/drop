<script lang="ts">
  import Button from "./Button.svelte";

  interface Props {
    question: string;
    /** What the button that goes ahead says. */
    action: string;
    onconfirm: () => void;
    oncancel: () => void;
  }

  const { question, action, onconfirm, oncancel }: Props = $props();

  /** The button that asked is gone, so the focus moves here. A screen reader then reads the question. */
  function takeFocus(element: HTMLElement): void {
    element.focus();
  }
</script>

<div role="group" aria-label={question} tabindex="-1" {@attach takeFocus}>
  <p>{question}</p>
  <span>
    <Button onclick={onconfirm}>{action}</Button>
    <Button variant="secondary" onclick={oncancel}>Cancel</Button>
  </span>
</div>

<style>
  div {
    display: flex;
    flex: 1;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 0.75rem var(--space-medium);
  }

  p {
    flex: 1 1 16rem;
    text-wrap: balance;
    overflow-wrap: anywhere;
  }

  span {
    display: flex;
    flex-wrap: wrap;
    gap: 0.625rem;
  }
</style>
