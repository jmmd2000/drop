<script lang="ts">
  import Button from "./Button.svelte";

  interface Props {
    text: string;
  }

  const { text }: Props = $props();

  let isCopied = $state(false);

  async function copy(): Promise<void> {
    await navigator.clipboard.writeText(text);
    isCopied = true;
  }
</script>

<Button onclick={copy}><span aria-live="polite">{isCopied ? "Copied" : "Copy"}</span></Button>
