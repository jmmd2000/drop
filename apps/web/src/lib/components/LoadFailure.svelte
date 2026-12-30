<script lang="ts">
  import Button from "./Button.svelte";

  interface Props {
    message: string;
    onretry: () => void;
  }

  const { message, onretry }: Props = $props();
</script>

<div>
  <p role="alert">{message}</p>
  <Button variant="secondary" onclick={onretry}>Try again</Button>
</div>

<style>
  div {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-medium);
  }
</style>
