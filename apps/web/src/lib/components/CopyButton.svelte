<script lang="ts">
  import Button from "./Button.svelte";
  import Icon from "./Icon.svelte";

  interface Props {
    text: string;
    label?: string;
  }

  const { text, label = "Copy" }: Props = $props();

  const COPIED_SHOWN_FOR_MS = 1600;

  let isCopied = $state(false);
  let timer: ReturnType<typeof setTimeout> | undefined;

  async function copy(): Promise<void> {
    await navigator.clipboard.writeText(text);
    isCopied = true;
    clearTimeout(timer);
    timer = setTimeout(() => (isCopied = false), COPIED_SHOWN_FOR_MS);
  }

  $effect(() => () => clearTimeout(timer));
</script>

<Button onclick={copy}>
  {#if isCopied}<Icon name="check" isDrawn />{/if}<span aria-live="polite">{isCopied ? "Copied" : label}</span>
</Button>
